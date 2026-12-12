import {
  NOM_AGENDA_EVALUATIONS,
  ajouterJours,
  aujourdhuiParis,
  debutMois,
  debutSemaine,
  estDateCivile,
  trierEvaluations,
  validerSaisie,
  type ConnexionAgenda,
  type DevoirASuivre,
  type EtatAgenda,
  type Evaluation,
  type PeriodeAgenda,
  type ResultatAgenda
} from '../../shared/agenda'
import type { ErreurAffichee, EtatGoogle } from '../../shared/connecteurs'
import { ErreurGoogle, versErreurGoogle } from '../connecteurs/google/erreurs'
import type { OptionsRequete } from '../connecteurs/google/requete'
import { donneesVides, type DonneesAgenda, type StockageCache } from './cache'
import {
  API_CALENDAR,
  API_CLASSROOM,
  corpsAgendaEvaluations,
  corpsEvaluation,
  corpsModification,
  filtrerPeriode,
  identifiantValide,
  lireEvaluation,
  lireEvaluations,
  lireEvenements,
  lireMatieres,
  urlEvenements,
  type CoursGoogle,
  type EvenementGoogle,
  type ListeEvenementsGoogle
} from './evenements'

/**
 * Service Agenda (J3b-2 C), processus principal : cache, rafraîchissement depuis Google, agenda dédié
 * « Évaluations (Cartable) » (trouvé par son identifiant gardé, sinon par son nom, sinon créé au premier ajout),
 * ajout / modification / suppression d'évaluations. Dépendances injectées : testable sans Electron ni réseau.
 */

export interface DependancesAgenda {
  requete: (url: string, options?: OptionsRequete) => Promise<Response>
  etatGoogle: () => EtatGoogle
  cache: StockageCache
  /** Devoirs Classroom lus dans le cache du module Cours (null s'il n'existe pas). */
  lireDevoirs: () => Promise<DevoirASuivre[] | null>
  maintenant?: () => Date
  journal?: { info(m: string): void; warn(m: string): void }
}

/** Le cache n'est pas rafraîchi automatiquement s'il a moins de 2 minutes. */
export const FRAICHEUR_MS = 2 * 60_000
/** Évaluations lues : de 60 jours en arrière à 1 an en avant. */
const EVALUATIONS_AVANT = 60
const EVALUATIONS_APRES = 366

/** Fenêtre d'événements gardée en cache : 5 semaines avant à ~4 mois après aujourd'hui (début de semaine/mois). */
export function fenetreCache(aujourdhui: string): { debut: string; fin: string } {
  const debut = debutSemaine(debutMois(ajouterJours(aujourdhui, -35)))
  return { debut, fin: ajouterJours(aujourdhui, 130) }
}

export function connexionDepuis(g: EtatGoogle): ConnexionAgenda {
  if (g.phase === 'connecte') return 'connecte'
  if (g.phase === 'erreur' && g.erreur?.code === 'reconnexion') return 'reconnecter'
  return 'a_connecter'
}

/** Le cache appartient-il au compte Google actuel ? Connecté : égalité stricte ; sinon l'adresse peut manquer. */
function memeCompte(g: EtatGoogle, compteCache: string | null): boolean {
  if (g.compte === compteCache) return true
  return g.phase !== 'connecte' && (!g.compte || !compteCache)
}

const introuvable = (e: unknown): boolean => e instanceof ErreurGoogle && (e.statut === 404 || e.statut === 410)
/** Écriture refusée dans un agenda existant (créé par un autre client OAuth : la portée calendar.app.created ne suffit pas). */
const ecritureRefusee = (e: unknown): boolean =>
  e instanceof ErreurGoogle && e.statut === 403 && (e.code === 'portee' || e.code === 'permission')

export const INFO_NOUVEL_AGENDA =
  'L’agenda « Évaluations (Cartable) » trouvé dans ton compte n’accepte pas Cartable (créé par une autre connexion) : ' +
  'un nouvel agenda du même nom a été créé. Les évaluations de l’ancien restent dans Google Agenda, mais ne sont plus affichées ici.'

/**
 * Cohérence des écritures (verdict v1) :
 * - `generation` change à la déconnexion (`oublier`) et au changement de compte : toute opération commencée avant
 *   (rafraîchissement, ajout, modification, suppression) n'écrit plus rien en mémoire ni sur le disque à sa fin ;
 * - `ecritures` compte les changements locaux d'évaluations : un rafraîchissement pendant lequel une évaluation a été
 *   ajoutée / modifiée / supprimée ne remplace PAS la liste (il garderait une lecture antérieure à l'opération) ; il
 *   enregistre le reste puis se relance une fois l'opération terminée, pour relire Google à jour.
 */
export class ServiceAgenda {
  private readonly d: DependancesAgenda
  private readonly maintenant: () => Date
  private readonly journal: { info(m: string): void; warn(m: string): void }
  private donnees: DonneesAgenda
  private enCours: Promise<void> | null = null
  /** Génération du rafraîchissement en cours : un rafraîchissement périmé ne bloque pas celui du nouveau compte. */
  private enCoursGeneration = -1
  private relancer = false
  private creation: Promise<string | null> | null = null
  private remplacement: Promise<string> | null = null
  private erreur: ErreurAffichee | null = null
  private generation = 0
  private ecritures = 0
  private readonly auditeurs = new Set<() => void>()

  constructor(d: DependancesAgenda) {
    this.d = d
    this.maintenant = d.maintenant ?? (() => new Date())
    this.journal = d.journal ?? { info: () => undefined, warn: () => undefined }
    this.donnees = d.cache.lire()
  }

  surChangement(rappel: () => void): () => void {
    this.auditeurs.add(rappel)
    return () => {
      this.auditeurs.delete(rappel)
    }
  }

  private emettre(): void {
    for (const a of this.auditeurs) {
      try {
        a()
      } catch {
        // Un auditeur en échec ne bloque pas les autres.
      }
    }
  }

  /** Prévient le rendu sans rien changer (ex. : le cache de Cours a changé, les devoirs de l'Accueil aussi). */
  signaler(): void {
    this.emettre()
  }

  private aujourdhui(): string {
    return aujourdhuiParis(this.maintenant())
  }

  private async json<T>(url: string, options?: OptionsRequete): Promise<T> {
    const r = await this.d.requete(url, options)
    try {
      return (await r.json()) as T
    } catch {
      throw new ErreurGoogle('http', { statut: r.status, raison: 'json_invalide', titre: 'Réponse de Google illisible' })
    }
  }

  /**
   * Déconnexion de Google (ou fichier client oublié) : plus rien de l'ancien compte en mémoire ni sur le disque
   * (`agenda-cache.chiffre` et l'identifiant de l'agenda dédié qu'il contient), opérations en vol neutralisées.
   */
  oublier(): void {
    this.nouvelleGeneration(null)
    this.d.cache.effacer()
    this.emettre()
  }

  private nouvelleGeneration(compte: string | null): void {
    this.generation++
    this.donnees = donneesVides(compte)
    this.erreur = null
    this.relancer = false
    this.creation = null
    this.remplacement = null
    this.enCours = null
  }

  /** Changement de la connexion Google : déconnexion → tout oublier ; connexion ou autre compte → rafraîchir. */
  surGoogle(avant: Pick<EtatGoogle, 'phase' | 'compte'>, g: EtatGoogle, reseau = true): void {
    if (g.phase === 'deconnecte' || g.phase === 'non_configure') {
      this.oublier()
      return
    }
    if (g.phase === 'connecte') {
      this.donneesDuCompte()
      if (reseau && (avant.phase !== 'connecte' || avant.compte !== g.compte)) void this.actualiser(true)
    }
    this.emettre()
  }

  /** Arrête une opération commencée avec un autre compte (elle partirait avec le jeton du nouveau). */
  private verifierGeneration(gen: number): void {
    if (gen !== this.generation) throw new ErreurGoogle('annule', { titre: 'Le compte Google a changé, recommence' })
  }

  /** Données du compte connecté : un autre compte repart d'un cache vide (et d'un autre agenda dédié). */
  private donneesDuCompte(): DonneesAgenda {
    const g = this.d.etatGoogle()
    if (!memeCompte(g, this.donnees.compte)) {
      this.nouvelleGeneration(g.compte)
      this.d.cache.ecrire(this.donnees)
    }
    return this.donnees
  }

  /** Enregistre seulement si aucune déconnexion ni aucun changement de compte n'a eu lieu depuis `gen`. */
  private enregistrer(partiel: Partial<DonneesAgenda>, gen: number): boolean {
    if (gen !== this.generation) return false
    this.donnees = { ...this.donnees, ...partiel }
    this.d.cache.ecrire(this.donnees)
    return true
  }

  async etat(): Promise<EtatAgenda> {
    const g = this.d.etatGoogle()
    const connexion = connexionDepuis(g)
    let devoirs: DevoirASuivre[] | null = null
    try {
      devoirs = await this.d.lireDevoirs()
    } catch {
      devoirs = null
    }
    // Pas connecté : rien n'est renvoyé au rendu (« Reconnecte Google » garde le cache, comme Cours).
    const d = connexion !== 'a_connecter' && memeCompte(g, this.donnees.compte) ? this.donnees : donneesVides(null)
    return {
      connexion,
      compte: g.compte,
      evaluations: d.evaluations,
      matieres: d.matieres,
      evenements: d.evenements,
      fenetre: d.fenetre,
      devoirs: connexion === 'a_connecter' ? null : devoirs,
      majLe: d.majLe,
      actualisation: this.enCours !== null,
      erreur: connexion === 'connecte' ? this.erreur : null
    }
  }

  // ---------- Lecture ----------

  private async toutesPages(agendaId: string, debut: string, fin: string): Promise<EvenementGoogle[]> {
    const items: EvenementGoogle[] = []
    let page: string | undefined
    for (let i = 0; i < 20; i++) {
      const r = await this.json<ListeEvenementsGoogle>(urlEvenements(agendaId, debut, fin, page))
      items.push(...(r.items ?? []))
      if (!r.nextPageToken) break
      page = r.nextPageToken
    }
    return items
  }

  private async lireMatieresGoogle(): Promise<string[]> {
    const cours: CoursGoogle[] = []
    let page: string | undefined
    for (let i = 0; i < 10; i++) {
      const q = new URLSearchParams({ courseStates: 'ACTIVE', studentId: 'me', pageSize: '100' })
      if (page) q.set('pageToken', page)
      const r = await this.json<{ courses?: CoursGoogle[]; nextPageToken?: string }>(`${API_CLASSROOM}/courses?${q.toString()}`)
      cours.push(...(r.courses ?? []))
      if (!r.nextPageToken) break
      page = r.nextPageToken
    }
    return lireMatieres(cours)
  }

  private async creerAgenda(gen: number): Promise<string> {
    this.verifierGeneration(gen)
    const cree = await this.json<{ id?: string }>(`${API_CALENDAR}/calendars`, {
      method: 'POST',
      json: corpsAgendaEvaluations(NOM_AGENDA_EVALUATIONS)
    })
    if (!cree.id) throw new ErreurGoogle('http', { titre: 'Google n’a pas créé l’agenda « Évaluations »' })
    this.journal.info('Agenda : agenda « Évaluations (Cartable) » créé')
    this.enregistrer({ calendrierId: cree.id }, gen)
    return cree.id
  }

  /**
   * Identifiant de l'agenda dédié : celui gardé (vérifié), sinon retrouvé par son nom parmi les agendas du compte,
   * sinon créé si `creer` (premier ajout). null : pas encore d'agenda (aucune évaluation).
   */
  async agendaEvaluations(creer: boolean): Promise<string | null> {
    const garde = this.donneesDuCompte().calendrierId
    const gen = this.generation
    if (garde) {
      try {
        await this.json(`${API_CALENDAR}/calendars/${encodeURIComponent(garde)}?fields=id`)
        return garde
      } catch (e) {
        if (!introuvable(e)) throw e
        this.journal.warn('Agenda : l’agenda « Évaluations » gardé n’existe plus, recherche par son nom')
        if (this.donnees.calendrierId === garde) this.enregistrer({ calendrierId: null }, gen)
      }
    }
    let page: string | undefined
    for (let i = 0; i < 10; i++) {
      const q = new URLSearchParams({ minAccessRole: 'owner', fields: 'items(id,summary),nextPageToken' })
      if (page) q.set('pageToken', page)
      const r = await this.json<{ items?: Array<{ id?: string; summary?: string }>; nextPageToken?: string }>(
        `${API_CALENDAR}/users/me/calendarList?${q.toString()}`
      )
      const trouve = (r.items ?? []).find((c) => c.summary === NOM_AGENDA_EVALUATIONS && c.id)
      if (trouve?.id) {
        // Un ajout simultané a pu créer l'agenda entre-temps : son identifiant est gardé.
        if (gen === this.generation && this.donnees.calendrierId) return this.donnees.calendrierId
        this.enregistrer({ calendrierId: trouve.id }, gen)
        return trouve.id
      }
      if (!r.nextPageToken) break
      page = r.nextPageToken
    }
    if (!creer) return null
    return this.creerAgenda(gen)
  }

  /** Rafraîchit tout depuis Google (dédoublonné). `force` = false : rien si le cache a moins de 2 minutes. */
  actualiser(force: boolean): Promise<void> {
    if (connexionDepuis(this.d.etatGoogle()) !== 'connecte') return Promise.resolve()
    const maj = this.donneesDuCompte().majLe
    if (this.enCours && this.enCoursGeneration === this.generation) return this.enCours
    if (!force && maj && this.maintenant().getTime() - Date.parse(maj) < FRAICHEUR_MS) return Promise.resolve()
    this.relancer = false
    this.enCoursGeneration = this.generation
    const promesse = this.rafraichir().finally(() => {
      if (this.enCours !== promesse) return // remplacé ou abandonné (déconnexion, autre compte)
      this.enCours = null
      this.emettre()
      if (this.relancer) {
        this.relancer = false
        void this.actualiser(true)
      }
    })
    this.enCours = promesse
    this.emettre()
    return promesse
  }

  private async rafraichir(): Promise<void> {
    const auj = this.aujourdhui()
    const fenetre = fenetreCache(auj)
    this.donneesDuCompte()
    const gen = this.generation
    const compte = this.d.etatGoogle().compte
    const ecrituresDepart = this.ecritures
    // Toujours le même compte connecté qu'au départ, sans déconnexion entre-temps ?
    const toujoursValide = (): boolean => {
      const g = this.d.etatGoogle()
      return gen === this.generation && connexionDepuis(g) === 'connecte' && g.compte === compte
    }
    try {
      // Matières : un échec de Classroom (API coupée…) n'empêche pas l'agenda ; on garde l'ancienne liste.
      const matieres = this.lireMatieresGoogle().catch((e: unknown) => {
        this.journal.warn(`Agenda : matières Classroom indisponibles (${versErreurGoogle(e).message})`)
        return this.donnees.matieres
      })
      const lireEvals = async (): Promise<EvenementGoogle[]> => {
        const agendaId = await this.agendaEvaluations(false)
        return agendaId ? this.toutesPages(agendaId, ajouterJours(auj, -EVALUATIONS_AVANT), ajouterJours(auj, EVALUATIONS_APRES)) : []
      }
      const [evenements, evals] = await Promise.all([this.toutesPages('primary', fenetre.debut, fenetre.fin), lireEvals()])
      const listeMatieres = await matieres
      if (!toujoursValide()) {
        this.journal.info('Agenda : rafraîchissement abandonné (compte Google changé ou déconnecté)')
        return
      }
      const partiel: Partial<DonneesAgenda> = {
        evenements: lireEvenements(evenements),
        fenetre,
        matieres: listeMatieres,
        majLe: this.maintenant().toISOString()
      }
      if (this.ecritures === ecrituresDepart) partiel.evaluations = lireEvaluations(evals)
      else this.relancer = true // une évaluation a changé pendant la lecture : la liste locale est gardée, on relit
      this.enregistrer(partiel, gen)
      this.erreur = null
    } catch (e) {
      if (!toujoursValide()) return
      const err = versErreurGoogle(e)
      this.journal.warn(`Agenda : rafraîchissement impossible (${err.message})`)
      this.erreur = err.affichee()
    }
  }

  /** Événements de l'agenda principal sur [debut, fin] : cache s'il couvre la période, sinon Google. */
  async periode(debut: string, fin: string): Promise<PeriodeAgenda> {
    const connecte = connexionDepuis(this.d.etatGoogle())
    const d = connecte === 'a_connecter' ? donneesVides(null) : this.donneesDuCompte()
    const f = d.fenetre
    const depuisCache = (horsLigne: boolean, erreur?: ErreurAffichee): PeriodeAgenda => ({
      debut,
      fin,
      evenements: filtrerPeriode(d.evenements, debut, fin),
      horsLigne,
      ...(erreur ? { erreur } : {})
    })
    if (f && debut >= f.debut && fin <= f.fin) return depuisCache(false)
    if (connecte !== 'connecte') return depuisCache(true)
    try {
      const evenements = lireEvenements(await this.toutesPages('primary', debut, fin))
      return { debut, fin, evenements: filtrerPeriode(evenements, debut, fin), horsLigne: false }
    } catch (e) {
      return depuisCache(true, versErreurGoogle(e).affichee())
    }
  }

  // ---------- Écriture ----------

  private echec(e: unknown): ResultatAgenda {
    const err = versErreurGoogle(e)
    this.journal.warn(`Agenda : opération refusée (${err.message})`)
    return { ok: false, erreur: err.affichee() }
  }

  private nonConnecte(): ResultatAgenda | null {
    if (connexionDepuis(this.d.etatGoogle()) === 'connecte') return null
    return { ok: false, erreur: new ErreurGoogle('non_connecte').affichee() }
  }

  /** Change la liste locale (calculée sur l'état courant) ; compté pour qu'un rafraîchissement en vol ne l'écrase pas. */
  private majEvaluations(changer: (liste: Evaluation[]) => Evaluation[], gen: number): void {
    if (gen !== this.generation) return
    this.ecritures++
    this.enregistrer({ evaluations: trierEvaluations(changer(this.donnees.evaluations)) }, gen)
    this.emettre()
  }

  private connue(id: unknown): id is string {
    return identifiantValide(id) && this.donnees.evaluations.some((e) => e.id === id)
  }

  private async inserer(agendaId: string, corps: Record<string, unknown>): Promise<EvenementGoogle> {
    return this.json<EvenementGoogle>(`${API_CALENDAR}/calendars/${encodeURIComponent(agendaId)}/events`, { method: 'POST', json: corps })
  }

  /** Nouvel agenda dédié à la place de celui qui refuse l'écriture (partagé entre deux ajouts simultanés). */
  private async remplacerAgenda(refuse: string, gen: number): Promise<string> {
    const actuel = this.donnees.calendrierId
    if (actuel && actuel !== refuse) return actuel
    if (!this.remplacement) {
      const creation = this.creerAgenda(gen).finally(() => {
        if (this.remplacement === creation) this.remplacement = null
      })
      this.remplacement = creation
    }
    return this.remplacement
  }

  async ajouter(brute: unknown): Promise<ResultatAgenda> {
    const v = validerSaisie(brute, this.aujourdhui())
    if (!v.ok) return { ok: false, champs: v.erreurs }
    const refus = this.nonConnecte()
    if (refus) return refus
    this.donneesDuCompte()
    const gen = this.generation
    try {
      // Deux ajouts rapprochés ne créent pas deux agendas « Évaluations » : la recherche/création est partagée.
      if (!this.creation) {
        const creation = this.agendaEvaluations(true).finally(() => {
          if (this.creation === creation) this.creation = null
        })
        this.creation = creation
      }
      let agendaId = await this.creation
      if (!agendaId) throw new ErreurGoogle('http')
      this.verifierGeneration(gen)
      const corps = corpsEvaluation(v.saisie)
      let info: string | undefined
      let ev: EvenementGoogle
      try {
        ev = await this.inserer(agendaId, corps)
      } catch (e) {
        if (!ecritureRefusee(e) || gen !== this.generation) throw e
        // Agenda du même nom créé par une autre connexion : on en crée un nouveau (un seul essai).
        this.journal.warn('Agenda : écriture refusée dans l’agenda « Évaluations » existant, création d’un nouvel agenda')
        agendaId = await this.remplacerAgenda(agendaId, gen)
        this.verifierGeneration(gen)
        ev = await this.inserer(agendaId, corps)
        info = INFO_NOUVEL_AGENDA
      }
      const lue = lireEvaluation(ev) ?? (ev.id ? { id: ev.id, ...v.saisie } : null)
      if (lue) this.majEvaluations((l) => [...l.filter((e) => e.id !== lue.id), lue], gen)
      // Nouvel agenda : la liste est relue, celles de l'ancien agenda n'en font plus partie.
      if (info) void this.actualiser(true)
      this.journal.info('Agenda : évaluation ajoutée')
      return info ? { ok: true, info } : { ok: true }
    } catch (e) {
      return this.echec(e)
    }
  }

  async modifier(id: unknown, brute: unknown): Promise<ResultatAgenda> {
    if (!this.connue(id)) return { ok: false, erreur: { code: 'inconnue', titre: 'Évaluation inconnue' } }
    const v = validerSaisie(brute, this.aujourdhui())
    if (!v.ok) return { ok: false, champs: v.erreurs }
    const refus = this.nonConnecte()
    if (refus) return refus
    const gen = this.generation
    try {
      const agendaId = await this.agendaEvaluations(false)
      if (!agendaId) throw new ErreurGoogle('http', { statut: 404, titre: 'Agenda « Évaluations » introuvable' })
      this.verifierGeneration(gen)
      const ev = await this.json<EvenementGoogle>(
        `${API_CALENDAR}/calendars/${encodeURIComponent(agendaId)}/events/${encodeURIComponent(id)}`,
        { method: 'PATCH', json: corpsModification(v.saisie) }
      )
      const lue = lireEvaluation(ev) ?? { id, ...v.saisie }
      this.majEvaluations((l) => [...l.filter((e) => e.id !== id), lue], gen)
      return { ok: true }
    } catch (e) {
      if (introuvable(e)) {
        this.majEvaluations((l) => l.filter((x) => x.id !== id), gen)
        return { ok: false, erreur: { code: 'http', titre: 'Cette évaluation n’existe plus dans Google Agenda' } }
      }
      return this.echec(e)
    }
  }

  async supprimer(id: unknown): Promise<ResultatAgenda> {
    if (!this.connue(id)) return { ok: false, erreur: { code: 'inconnue', titre: 'Évaluation inconnue' } }
    const refus = this.nonConnecte()
    if (refus) return refus
    const gen = this.generation
    try {
      const agendaId = await this.agendaEvaluations(false)
      this.verifierGeneration(gen)
      if (agendaId) {
        const r = await this.d
          .requete(`${API_CALENDAR}/calendars/${encodeURIComponent(agendaId)}/events/${encodeURIComponent(id)}`, { method: 'DELETE' })
          .catch((e: unknown) => {
            if (introuvable(e)) return null // déjà supprimée dans Google : on la retire ici aussi
            throw e
          })
        await r?.body?.cancel().catch(() => undefined)
      }
      this.majEvaluations((l) => l.filter((e) => e.id !== id), gen)
      this.journal.info('Agenda : évaluation supprimée')
      return { ok: true }
    } catch (e) {
      return this.echec(e)
    }
  }
}

/** Période demandée par le rendu : deux dates valides, dans l'ordre, sur 16 semaines au plus. */
export function periodeValide(debut: unknown, fin: unknown): boolean {
  return estDateCivile(debut) && estDateCivile(fin) && debut <= fin && ajouterJours(debut, 112) >= fin
}
