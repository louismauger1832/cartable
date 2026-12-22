/**
 * École Directe (J6), service du processus principal sans Electron (testé avec un faux client dans service.test.ts).
 * - identifiant, mot de passe, uuid d'appareil et clés de double authentification (cn/cv) chiffrés par `sceller` dans
 *   `ecoledirecte-compte.chiffre` ; jamais renvoyés au rendu, jamais journalisés ;
 * - dernières données chiffrées dans `ecoledirecte-cache.chiffre` (lisibles sans réseau) ;
 * - une opération réseau à la fois (file) ; une actualisation demandée pendant une autre attend la même ;
 * - reconnexion automatique : quand la session manque ou a expiré (réponse vide d'École Directe), nouvelle connexion avec
 *   les identifiants chiffrés et les clés cn/cv, puis un seul nouvel essai ;
 * - actualisation seulement à la demande (aucun minuteur) ; à chaque actualisation réussie, comparaison avec le cache
 *   précédent → `ajouterActualites` (rien au tout premier chargement).
 */
import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { CoursED, DonneesED, ErreurED, EtatED, PhaseED, QuestionDoubleAuth, ResultatED } from '../../shared/ecoledirecte'
import { chiffrementDisponible, ouvrir, sceller } from '../chiffrement'
import { classerErreur, ErreurClientED, type ClesDoubleAuth, type ClientED, type CompteConnecte, type TypeErreurClient } from './client'
import { differences, type NouvelleActualite } from './differences'
import { deuxSemaines, jourLocal, lireEdt, lireJour, lireNotes, lireVieScolaire } from './normaliser'

export interface DependancesED {
  /** Dossier userData. */
  dossier: string
  /** Client unique de l'appli (créé à la première demande). */
  client: () => ClientED
  /** Ligne de journal avec son code (signalerCode), sans secret. */
  journal(code: string, message: string): void
  surEtat(etat: EtatED): void
  ajouterActualites(nouvelles: NouvelleActualite[]): void
  /** Retire les actualités École Directe (à la déconnexion : rien de l'ancien compte ne reste). */
  retirerActualites(): void
  /** Réservé aux tests. */
  maintenant?: () => Date
}

interface Identifiants {
  identifiant: string
  motDePasse: string
  uuid: string
  cn?: string
  cv?: string
  compte?: CompteConnecte
  /**
   * Code du dernier refus d'École Directe (605, 607, 612, 618) avec ces identifiants : plus aucune requête automatique
   * tant que l'utilisateur n'a pas cliqué « Se connecter » (sinon chaque actualisation retenterait un mot de passe
   * refusé, au risque de faire bloquer le compte).
   */
  refus?: string
}

interface Cache {
  compte: CompteConnecte | null
  donnees: DonneesED
  /** Période couverte par `donnees.edt` (AAAA-MM-JJ, inclus). */
  edtDebut: string
  edtFin: string
}

interface Attente {
  ident: Identifiants
  jeton: string
  auto: boolean
}

/** Données en cache plus récentes que ce délai : l'Agenda les prend telles quelles, sinon il fait actualiser. */
export const FRAICHEUR_AGENDA_MS = 30 * 60 * 1000
/** Plus longue période demandée par l'Agenda (jours). */
export const PERIODE_MAX_JOURS = 93
const LONGUEUR_MAX = 200

/** Fiches d'erreur affichables (code CAR-6xx de src/shared/codes.ts). */
export const ERREURS = {
  nonConfigure: { code: 'CAR-601', titre: 'École Directe n’est pas configuré', detail: 'Saisis ton identifiant et ton mot de passe dans Paramètres → Connecteurs.' },
  doubleAuth: { code: 'CAR-604', titre: 'Question de sécurité à répondre', detail: 'Réponds à la question d’École Directe dans Paramètres → Connecteurs.' },
  identifiants: { code: 'CAR-605', titre: 'Identifiant ou mot de passe refusé', detail: 'Vérifie-les sur le site d’École Directe, puis saisis-les de nouveau.' },
  reponse: { code: 'CAR-606', titre: 'Mauvaise réponse à la question de sécurité', detail: 'École Directe pose une nouvelle question : choisis la bonne réponse.' },
  jeton2fa: { code: 'CAR-607', titre: 'Double authentification expirée', detail: 'Clique sur « Se connecter » pour recommencer.' },
  delai: { code: 'CAR-608', titre: 'École Directe ne répond pas', detail: 'Pas de réponse dans les 20 secondes. Réessaie dans un moment.' },
  reseau: { code: 'CAR-609', titre: 'École Directe injoignable', detail: 'Vérifie ta connexion. Au lycée, le réseau peut bloquer École Directe.' },
  illisible: { code: 'CAR-610', titre: 'Réponse illisible d’École Directe', detail: 'Réessaie plus tard.' },
  chiffrement: { code: 'CAR-611', titre: 'Chiffrement Windows indisponible', detail: 'Les identifiants ne peuvent pas être gardés sur ce PC.' },
  compte: { code: 'CAR-612', titre: 'Compte non pris en charge', detail: 'Cartable ne lit que les comptes élève : connecte-toi avec ton identifiant élève.' },
  illisibles: { code: 'CAR-613', titre: 'Identifiants enregistrés illisibles', detail: 'Saisis de nouveau ton identifiant et ton mot de passe.' },
  redemande: { code: 'CAR-615', titre: 'École Directe redemande la question de sécurité', detail: 'Réponds-y dans Paramètres → Connecteurs → École Directe.' },
  saisie: { code: 'CAR-616', titre: 'Saisie invalide', detail: 'L’identifiant, le mot de passe ou la réponse est vide, trop long ou inattendu.' },
  refus: { code: 'CAR-618', titre: 'École Directe refuse la connexion', detail: 'Connecte-toi une fois sur le site d’École Directe pour voir son message.' }
} as const satisfies Record<string, ErreurED>

const PAR_TYPE: Record<TypeErreurClient, ErreurED> = {
  double_auth: ERREURS.doubleAuth,
  identifiants: ERREURS.identifiants,
  reponse: ERREURS.reponse,
  jeton2fa: ERREURS.jeton2fa,
  session: ERREURS.illisible,
  module: ERREURS.illisible,
  compte: ERREURS.compte,
  refus: ERREURS.refus,
  delai: ERREURS.delai,
  reseau: ERREURS.reseau,
  illisible: ERREURS.illisible
}

/** Erreurs passagères : la reconnexion automatique reste possible, la phase reste `connecte`. */
const PASSAGERES: ReadonlySet<TypeErreurClient> = new Set(['delai', 'reseau', 'illisible', 'session', 'module'])

/** Refus qui demandent une action de l'utilisateur : mémorisés, plus de reconnexion automatique. */
const REFUS: ReadonlySet<TypeErreurClient> = new Set(['identifiants', 'jeton2fa', 'compte', 'refus'])

/** Fiche d'un refus mémorisé (par son code). */
function ficheRefus(code: string): ErreurED {
  return Object.values(ERREURS).find((e) => e.code === code) ?? ERREURS.identifiants
}

/** Emploi du temps hors des deux semaines gardé en mémoire (Agenda) : 30 min, 24 périodes au plus. */
const EDT_MEMOIRE_MAX = 24

/** Arrêt d'une actualisation : l'état (erreur, question) a déjà été mis à jour. */
class Arret extends Error {}

function lireIdentifiantsBruts(texte: string): Identifiants | null {
  const o = JSON.parse(texte) as Partial<Identifiants> | null
  if (!o || typeof o.identifiant !== 'string' || typeof o.motDePasse !== 'string' || typeof o.uuid !== 'string') return null
  if (!o.identifiant || !o.motDePasse) return null
  const ident: Identifiants = { identifiant: o.identifiant, motDePasse: o.motDePasse, uuid: o.uuid }
  if (typeof o.cn === 'string' && typeof o.cv === 'string' && o.cn && o.cv) {
    ident.cn = o.cn
    ident.cv = o.cv
  }
  if (o.compte && typeof o.compte.nom === 'string') ident.compte = o.compte
  if (typeof o.refus === 'string' && o.refus) ident.refus = o.refus
  return ident
}

const cles = (i: Identifiants): ClesDoubleAuth | null => (i.cn && i.cv ? { cn: i.cn, cv: i.cv } : null)

/** Type et noms de champs d'une réponse (jamais les valeurs), pour le journal. */
function formeDe(v: unknown): string {
  if (v === null) return 'null'
  if (Array.isArray(v)) return `tableau de ${v.length}`
  if (typeof v !== 'object') return typeof v
  const cles = Object.keys(v as object)
  return cles.length ? `objet {${cles.slice(0, 12).join(', ')}}` : 'objet vide'
}

export class ServiceED {
  private readonly d: DependancesED
  /** undefined : pas encore lus ; null : absents ou illisibles. */
  private ident: Identifiants | null | undefined
  private cache: Cache | null | undefined
  private phase: PhaseED | undefined
  private compte: CompteConnecte | null = null
  private question: QuestionDoubleAuth | null = null
  private erreur: ErreurED | null = null
  private enCours = false
  private attente: Attente | null = null
  /** Le client a une session ouverte (jeton en mémoire). */
  private session = false
  /** Incrémenté par Annuler / Déconnecter : une opération lancée avant ne modifie plus rien. */
  private generation = 0
  private file: Promise<unknown> = Promise.resolve()
  private actualisation: Promise<ResultatED> | null = null
  private clientCree: ClientED | null = null
  /** Périodes lues hors des deux semaines (clé « début|fin »), oubliées au changement de compte et à la déconnexion. */
  private edtMemoire = new Map<string, { cours: CoursED[]; t: number }>()

  constructor(d: DependancesED) {
    this.d = d
  }

  private get fichierCompte(): string {
    return join(this.d.dossier, 'ecoledirecte-compte.chiffre')
  }
  private get fichierCache(): string {
    return join(this.d.dossier, 'ecoledirecte-cache.chiffre')
  }
  private maintenant(): Date {
    return this.d.maintenant?.() ?? new Date()
  }
  private get client(): ClientED {
    return (this.clientCree ??= this.d.client())
  }

  // ---------- Fichiers chiffrés ----------

  private ecrire(fichier: string, valeur: unknown): void {
    mkdirSync(this.d.dossier, { recursive: true })
    const provisoire = `${fichier}.tmp`
    writeFileSync(provisoire, sceller(JSON.stringify(valeur)), { mode: 0o600 })
    renameSync(provisoire, fichier)
  }

  private lireIdentifiants(): Identifiants | null {
    if (this.ident !== undefined) return this.ident
    let octets: Buffer
    try {
      octets = readFileSync(this.fichierCompte)
    } catch {
      return (this.ident = null)
    }
    try {
      this.ident = lireIdentifiantsBruts(ouvrir(octets))
    } catch {
      this.ident = null
    }
    if (this.ident?.refus) {
      this.phase = 'erreur'
      this.erreur = ficheRefus(this.ident.refus)
    }
    if (!this.ident) {
      this.d.journal(ERREURS.illisibles.code, 'École Directe : identifiants enregistrés illisibles (profil Windows changé ?) : à saisir de nouveau')
      this.phase = 'erreur'
      this.erreur = ERREURS.illisibles
    }
    return this.ident
  }

  private enregistrerIdentifiants(ident: Identifiants): boolean {
    this.ident = ident
    try {
      this.ecrire(this.fichierCompte, ident)
      return true
    } catch {
      this.d.journal(ERREURS.chiffrement.code, 'École Directe : identifiants non enregistrés (chiffrement indisponible ou dossier non inscriptible)')
      return false
    }
  }

  private lireCache(): Cache | null {
    if (this.cache !== undefined) return this.cache
    try {
      const o = JSON.parse(ouvrir(readFileSync(this.fichierCache))) as Cache | null
      this.cache = o && o.donnees && Array.isArray(o.donnees.notes) && Array.isArray(o.donnees.edt) && typeof o.edtDebut === 'string' ? o : null
    } catch {
      this.cache = null
    }
    return this.cache
  }

  private ecrireCache(cache: Cache): void {
    this.cache = cache
    try {
      this.ecrire(this.fichierCache, cache)
    } catch {
      this.d.journal('CAR-619', 'École Directe : copie locale non enregistrée')
    }
  }

  private effacerCache(): void {
    for (const f of [this.fichierCache, `${this.fichierCache}.tmp`]) {
      try {
        rmSync(f, { force: true })
      } catch {
        this.d.journal('CAR-619', 'École Directe : copie locale non effacée')
      }
    }
    this.cache = null
    this.edtMemoire.clear()
  }

  /** Refus mémorisé dans le fichier chiffré : plus de requête automatique jusqu'au prochain « Se connecter ». */
  private memoriserRefus(code: string): void {
    const ident = this.lireIdentifiants()
    if (!ident || ident.refus === code) return
    const avecRefus = { ...ident, refus: code }
    this.ident = avecRefus
    try {
      this.ecrire(this.fichierCompte, avecRefus)
    } catch {
      /* gardé en mémoire au moins pour cette session */
    }
  }

  /** Phase au repos (après Annuler, au lancement) selon les identifiants enregistrés. */
  private phaseRepos(): PhaseED {
    const ident = this.lireIdentifiants()
    if (!ident) return 'non_configure'
    return ident.refus ? 'erreur' : 'connecte'
  }

  // ---------- État ----------

  etat(): EtatED {
    const ident = this.lireIdentifiants()
    const cache = this.lireCache()
    this.phase ??= ident ? (ident.refus ? 'erreur' : 'connecte') : 'non_configure'
    const compte = this.compte ?? ident?.compte ?? cache?.compte ?? null
    return {
      phase: this.phase,
      compte: ident || this.phase === 'double_auth' || this.phase === 'connexion' ? compte : null,
      question: this.phase === 'double_auth' ? this.question : null,
      erreur: this.erreur,
      derniereMaj: cache?.donnees.majLe ?? null,
      enCours: this.enCours,
      chiffrementDisponible: chiffrementDisponible()
    }
  }

  private emettre(): EtatED {
    const etat = this.etat()
    this.d.surEtat(etat)
    return etat
  }

  private enFile<T>(tache: () => Promise<T>): Promise<T> {
    const suite = this.file.then(tache)
    this.file = suite.catch(() => undefined)
    return suite
  }

  /** Échec d'une connexion ou d'une lecture : erreur affichée et journalisée. */
  private echec(err: ErreurClientED, identifiant?: string): void {
    const fiche = PAR_TYPE[err.type]
    this.erreur = fiche
    this.question = null
    this.attente = null
    const ident = this.lireIdentifiants()
    this.phase = PASSAGERES.has(err.type) && ident && !ident.refus ? 'connecte' : 'erreur'
    // Refus mémorisé seulement pour les identifiants enregistrés qui ont servi (pas pour un autre compte essayé).
    if (REFUS.has(err.type) && ident && (identifiant === undefined || identifiant === ident.identifiant)) this.memoriserRefus(fiche.code)
    this.d.journal(fiche.code, `École Directe : ${fiche.titre} (${err.message})`)
    this.emettre()
  }

  // ---------- Connexion ----------

  /**
   * Ouvre une session. Vrai si elle est ouverte ; faux sinon (l'état dit pourquoi : erreur ou question de sécurité).
   * `auto` : reconnexion pendant une actualisation ; `apresReponse` : juste après une réponse à la question (une
   * nouvelle question à ce moment n'est pas reposée en boucle) ; `erreurQuestion` : erreur montrée avec la question.
   */
  private async ouvrirSession(
    ident: Identifiants,
    gen: number,
    options: { auto?: boolean; apresReponse?: boolean; erreurQuestion?: ErreurED } = {}
  ): Promise<boolean> {
    try {
      const compte = await this.client.connexion(ident.identifiant, ident.motDePasse, cles(ident), ident.uuid)
      if (gen !== this.generation) return false
      this.session = true
      this.compte = compte
      // Autre compte que celui enregistré (« Changer de compte ») : rien de l'ancien ne reste (copie, actualités).
      const ancien = this.lireIdentifiants()
      if (ancien?.identifiant !== ident.identifiant && (ancien || this.lireCache())) {
        this.effacerCache()
        this.d.retirerActualites()
        this.d.journal('CAR-602', 'École Directe : autre compte, copie locale et actualités de l’ancien effacées')
      }
      const enregistre = this.enregistrerIdentifiants({ ...ident, compte, refus: undefined })
      this.phase = 'connecte'
      this.question = null
      this.attente = null
      this.erreur = enregistre ? null : ERREURS.chiffrement
      if (!options.auto) this.d.journal('CAR-602', 'École Directe : connecté')
      this.emettre()
      return true
    } catch (e) {
      if (gen !== this.generation) return false
      this.session = false
      const err = classerErreur(e)
      if (err.type === 'double_auth' && err.jeton && !options.apresReponse) {
        await this.demanderQuestion({ ...ident, cn: undefined, cv: undefined }, err.jeton, gen, options.auto === true, options.erreurQuestion)
        return false
      }
      this.echec(err.type === 'double_auth' ? new ErreurClientED('jeton2fa', 'question de sécurité reposée après la réponse') : err, ident.identifiant)
      return false
    }
  }

  private async demanderQuestion(ident: Identifiants, jeton: string, gen: number, auto: boolean, erreur?: ErreurED): Promise<void> {
    try {
      const question = await this.client.question(jeton)
      if (gen !== this.generation) return
      this.attente = { ident, jeton, auto }
      this.phase = 'double_auth'
      this.question = question
      this.erreur = erreur ?? (auto ? ERREURS.redemande : null)
      this.d.journal(auto ? 'CAR-615' : 'CAR-604', 'École Directe : question de sécurité posée (double authentification)')
      this.emettre()
    } catch (e) {
      if (gen === this.generation) this.echec(classerErreur(e), ident.identifiant)
    }
  }

  /** Enregistre les identifiants (chiffrés, une fois acceptés) et se connecte ; peut aboutir en `double_auth`. */
  /** Pour la synchronisation entre PC : identifiant, mot de passe, appareil et clés de double authentification. */
  exporter(): { identifiant: string; motDePasse: string; uuid: string; cn: string | null; cv: string | null } | null {
    const i = this.lireIdentifiants()
    return i ? { identifiant: i.identifiant, motDePasse: i.motDePasse, uuid: i.uuid, cn: i.cn ?? null, cv: i.cv ?? null } : null
  }

  /**
   * Identifiants reçus de l'autre PC. Mêmes identifiant et mot de passe : seules les clés sont reprises (pas de nouvelle
   * connexion) ; sinon on se connecte avec eux, comme si Louis les avait saisis. null : effacés sur l'autre PC.
   */
  async importer(v: unknown): Promise<void> {
    if (v === null || v === undefined) {
      if (this.lireIdentifiants()) await this.deconnecter()
      return
    }
    const o = v as { identifiant?: unknown; motDePasse?: unknown; uuid?: unknown; cn?: unknown; cv?: unknown }
    if (typeof o.identifiant !== 'string' || typeof o.motDePasse !== 'string' || typeof o.uuid !== 'string') return
    const anciens = this.lireIdentifiants()
    const cles = typeof o.cn === 'string' && typeof o.cv === 'string' && o.cn && o.cv ? { cn: o.cn, cv: o.cv } : {}
    if (anciens && anciens.identifiant === o.identifiant && anciens.motDePasse === o.motDePasse) {
      this.enregistrerIdentifiants({ ...anciens, uuid: o.uuid, ...cles })
      return
    }
    this.enregistrerIdentifiants({ identifiant: o.identifiant, motDePasse: o.motDePasse, uuid: o.uuid, ...cles })
    this.session = false
    await this.connecter(o.identifiant, o.motDePasse)
  }

  connecter(identifiant: unknown, motDePasse: unknown): Promise<EtatED> {
    const id = typeof identifiant === 'string' ? identifiant.trim() : ''
    const mdp = typeof motDePasse === 'string' ? motDePasse : ''
    if (!id || !mdp || id.length > LONGUEUR_MAX || mdp.length > LONGUEUR_MAX || /[\r\n]/.test(id)) {
      this.erreur = ERREURS.saisie
      this.d.journal(ERREURS.saisie.code, 'École Directe : identifiant ou mot de passe vide ou trop long')
      return Promise.resolve(this.emettre())
    }
    if (!chiffrementDisponible()) {
      this.phase = 'erreur'
      this.erreur = ERREURS.chiffrement
      this.d.journal(ERREURS.chiffrement.code, 'École Directe : chiffrement Windows indisponible, identifiants non enregistrés')
      return Promise.resolve(this.emettre())
    }
    const gen = ++this.generation
    this.phase = 'connexion'
    this.erreur = null
    this.question = null
    this.attente = null
    this.emettre()
    return this.enFile(async () => {
      if (gen !== this.generation) return this.etat()
      const anciens = this.lireIdentifiants()
      const meme = anciens?.identifiant === id
      // Même compte : on garde l'uuid d'appareil et les clés de double authentification déjà obtenues.
      const ident: Identifiants = { identifiant: id, motDePasse: mdp, uuid: meme && anciens ? anciens.uuid : randomUUID() }
      if (meme && anciens?.cn && anciens.cv) {
        ident.cn = anciens.cn
        ident.cv = anciens.cv
      }
      if (!meme) {
        this.session = false
        this.compte = null
      }
      await this.ouvrirSession(ident, gen)
      return this.etat()
    })
  }

  /** Réponse à la question de sécurité (une des propositions). */
  repondre(reponse: unknown): Promise<EtatED> {
    const attente = this.attente
    if (this.phase !== 'double_auth' || !attente || !this.question) {
      this.erreur = ERREURS.jeton2fa
      return Promise.resolve(this.emettre())
    }
    if (typeof reponse !== 'string' || !this.question.propositions.includes(reponse)) {
      this.erreur = ERREURS.saisie
      this.d.journal(ERREURS.saisie.code, 'École Directe : réponse hors des propositions')
      return Promise.resolve(this.emettre())
    }
    const gen = this.generation
    this.phase = 'connexion'
    this.erreur = null
    this.emettre()
    return this.enFile(async () => {
      if (gen !== this.generation) return this.etat()
      let cn: ClesDoubleAuth
      try {
        cn = await this.client.repondre(reponse, attente.jeton)
      } catch (e) {
        if (gen !== this.generation) return this.etat()
        const err = classerErreur(e)
        this.d.journal(PAR_TYPE[err.type].code, `École Directe : réponse à la question de sécurité non acceptée (${err.message})`)
        if (err.type === 'reponse') {
          // Nouvelle connexion → nouvelle question, montrée avec l'erreur.
          await this.ouvrirSession(attente.ident, gen, { auto: attente.auto, erreurQuestion: ERREURS.reponse })
        } else {
          this.echec(err, attente.ident.identifiant)
        }
        return this.etat()
      }
      if (gen !== this.generation) return this.etat()
      await this.ouvrirSession({ ...attente.ident, cn: cn.cn, cv: cn.cv }, gen, { apresReponse: true })
      return this.etat()
    })
  }

  annuler(): EtatED {
    this.generation++
    this.attente = null
    this.question = null
    const ident = this.lireIdentifiants()
    this.erreur = ident?.refus ? ficheRefus(ident.refus) : null
    this.phase = this.phaseRepos()
    return this.emettre()
  }

  /** Oublie tout : identifiants, clés, jeton en mémoire et cache. */
  deconnecter(): EtatED {
    this.generation++
    for (const f of [this.fichierCompte, `${this.fichierCompte}.tmp`]) {
      try {
        rmSync(f, { force: true })
      } catch {
        this.d.journal('CAR-619', 'École Directe : fichier d’identifiants non effacé (fichier verrouillé ?)')
      }
    }
    this.effacerCache()
    this.clientCree?.oublier()
    this.ident = null
    this.cache = null
    this.session = false
    this.compte = null
    this.attente = null
    this.question = null
    this.erreur = null
    this.phase = 'non_configure'
    this.d.retirerActualites()
    this.d.journal('CAR-601', 'École Directe : identifiants, clés, copie locale et actualités effacés')
    return this.emettre()
  }

  // ---------- Lectures ----------

  /** Appel de lecture avec reconnexion automatique et un nouvel essai si la session a expiré. */
  private async lire<T>(gen: number, rubrique: string, appel: (c: ClientED) => Promise<unknown>, lecteur: (brut: unknown) => T | null): Promise<T | 'module'> {
    let forme = ''
    for (let essai = 0; essai < 2; essai++) {
      // Annuler / Déconnecter / autre compte depuis la mise en file : on s'arrête. Jamais de repli sur des identifiants
      // capturés avant : seuls ceux enregistrés maintenant, et non refusés, servent à se reconnecter.
      if (gen !== this.generation) throw new Arret()
      const ident = this.lireIdentifiants()
      if (!ident || ident.refus) throw new Arret()
      if (!this.session) {
        const ouverte = await this.ouvrirSession(ident, gen, { auto: true })
        if (!ouverte) throw new Arret()
      }
      let brut: unknown
      try {
        brut = await appel(this.client)
      } catch (e) {
        const err = classerErreur(e)
        if (err.type === 'module') return 'module'
        if (err.type === 'session' && essai === 0) {
          this.session = false
          continue
        }
        throw err
      }
      if (gen !== this.generation) throw new Arret()
      const valeur = lecteur(brut)
      if (valeur !== null) return valeur
      forme = formeDe(brut)
      // Forme non reconnue : le plus souvent un jeton expiré (École Directe répond avec un `data` vide).
      this.session = false
    }
    // Diagnostic sans donnée personnelle : seulement le type et les noms de champs de la réponse.
    this.d.journal('CAR-610', `École Directe : ${rubrique} illisible après reconnexion (forme : ${forme})`)
    throw new ErreurClientED('illisible', 'réponse sans la forme attendue, même après reconnexion')
  }

  /** Une rubrique : sa valeur, 'module' (non ouverte) ou 'illisible' (les autres rubriques continuent). */
  private async rubrique<T>(gen: number, nom: string, appel: (c: ClientED) => Promise<unknown>, lecteur: (brut: unknown) => T | null): Promise<T | 'module' | 'illisible'> {
    try {
      return await this.lire(gen, nom, appel, lecteur)
    } catch (e) {
      if (e instanceof ErreurClientED && e.type === 'illisible') {
        // Détail sûr : type d'erreur ou code HTTP, jamais le contenu de la réponse.
        if (!/après reconnexion/.test(e.message)) this.d.journal('CAR-610', `École Directe : ${nom} : ${e.message}`)
        return 'illisible'
      }
      throw e
    }
  }

  /** Va chercher notes, emploi du temps (deux semaines) et vie scolaire. */
  actualiser(): Promise<ResultatED> {
    if (this.actualisation) return this.actualisation
    const p = this.enFile(() => this.faireActualisation()).finally(() => {
      this.actualisation = null
    })
    this.actualisation = p
    return p
  }

  private async faireActualisation(): Promise<ResultatED> {
    const ident = this.lireIdentifiants()
    if (!ident) return { ok: false, erreur: this.erreur ?? ERREURS.nonConfigure }
    if (ident.refus) return { ok: false, erreur: ficheRefus(ident.refus) }
    if (this.phase === 'double_auth') return { ok: false, erreur: ERREURS.doubleAuth }
    const gen = this.generation
    const maintenant = this.maintenant()
    const { debut, fin } = deuxSemaines(maintenant)
    this.enCours = true
    this.emettre()
    try {
      const notesLues = await this.rubrique(gen, 'notes', (c) => c.notes(), lireNotes)
      const edtLu = await this.rubrique(gen, 'emploi du temps', (c) => c.edt(debut, fin), lireEdt)
      const vieLue = await this.rubrique(gen, 'vie scolaire', (c) => c.vieScolaire(), lireVieScolaire)
      if (gen !== this.generation) throw new Arret()
      const manquantes = [notesLues === 'illisible' && 'notes', edtLu === 'illisible' && 'emploi du temps', vieLue === 'illisible' && 'vie scolaire'].filter((x): x is string => Boolean(x))
      if (manquantes.length === 3) throw new ErreurClientED('illisible', 'aucune rubrique lisible')
      // Rubrique illisible : on garde ce qu'on avait (copie locale) plutôt que de tout vider.
      const avant = this.lireCache()?.donnees
      const notes = notesLues === 'illisible' ? (avant ? { notes: avant.notes, moyennes: avant.moyennes, periodes: avant.periodes } : 'module' as const) : notesLues
      const edt = edtLu === 'illisible' ? (avant ? avant.edt : 'module' as const) : edtLu
      const vie = vieLue === 'illisible' ? (avant ? avant.vieScolaire : 'module' as const) : vieLue
      const absentes = [notes === 'module' && 'notes', edt === 'module' && 'emploi du temps', vie === 'module' && 'vie scolaire'].filter(Boolean)
      if (absentes.length > 0) this.d.journal('CAR-620', `École Directe : rubrique non ouverte par l’établissement (${absentes.join(', ')})`)
      const donnees: DonneesED = {
        notes: notes === 'module' ? [] : notes.notes,
        moyennes: notes === 'module' ? [] : notes.moyennes,
        periodes: notes === 'module' ? [] : notes.periodes,
        edt: edt === 'module' ? [] : edt,
        vieScolaire: vie === 'module' ? [] : vie,
        majLe: maintenant.toISOString(),
        ...(manquantes.length > 0 ? { manquantes } : {})
      }
      const precedent = this.lireCache()
      if (precedent) {
        const nouvelles = differences(precedent.donnees, { debut: precedent.edtDebut, fin: precedent.edtFin }, donnees, maintenant)
        if (nouvelles.length > 0) {
          try {
            this.d.ajouterActualites(nouvelles)
          } catch {
            /* le bloc Actualités ne doit jamais faire échouer l'actualisation */
          }
        }
      }
      this.ecrireCache({ compte: this.compte ?? this.lireIdentifiants()?.compte ?? null, donnees, edtDebut: jourLocal(debut), edtFin: jourLocal(fin) })
      this.erreur = null
      this.d.journal('CAR-617', `École Directe : actualisé (${donnees.notes.length} notes, ${donnees.edt.length} cours, ${donnees.vieScolaire.length} événements de vie scolaire)`)
      return { ok: true, donnees }
    } catch (e) {
      if (e instanceof Arret || gen !== this.generation) {
        const courant = this.lireIdentifiants()
        return { ok: false, erreur: this.erreur ?? (courant?.refus ? ficheRefus(courant.refus) : courant ? ERREURS.illisible : ERREURS.nonConfigure) }
      }
      const err = classerErreur(e)
      this.echec(err)
      return { ok: false, erreur: PAR_TYPE[err.type] }
    } finally {
      this.enCours = false
      this.emettre()
    }
  }

  donnees(): DonneesED | null {
    return this.lireCache()?.donnees ?? null
  }

  /**
   * Emploi du temps entre deux jours (inclus), pour l'Agenda :
   * - dans les deux semaines gardées et données fraîches (moins de 30 min) : depuis le cache ;
   * - dans les deux semaines mais données anciennes : actualisation complète (l'Agenda compte comme une demande) ;
   * - ailleurs : lecture directe de cette période (sans toucher au cache) ;
   * - en échec : ce que le cache a pour cette période, ou null.
   */
  async edt(debut: unknown, fin: unknown): Promise<CoursED[] | null> {
    const d0 = lireJour(debut)
    const d1 = lireJour(fin)
    if (!d0 || !d1 || d1 < d0 || (d1.getTime() - d0.getTime()) / 86_400_000 > PERIODE_MAX_JOURS) return null
    const a = debut as string
    const b = fin as string
    const filtrer = (cours: CoursED[]): CoursED[] => cours.filter((c) => c.debut.slice(0, 10) >= a && c.debut.slice(0, 10) <= b)
    // Repli : toujours le cache du moment (jamais celui d'un compte effacé entre-temps).
    const repli = (): CoursED[] | null => {
      const c = this.lireCache()
      return c ? filtrer(c.donnees.edt) : null
    }
    const cache = this.lireCache()
    const maintenant = this.maintenant().getTime()
    const fenetre = deuxSemaines(this.maintenant())
    const dansFenetre = a >= jourLocal(fenetre.debut) && b <= jourLocal(fenetre.fin)
    if (cache && a >= cache.edtDebut && b <= cache.edtFin) {
      const age = maintenant - Date.parse(cache.donnees.majLe)
      if (age >= 0 && age < FRAICHEUR_AGENDA_MS) return filtrer(cache.donnees.edt)
    }
    const ident = this.lireIdentifiants()
    if (!ident || ident.refus) return repli()
    if (dansFenetre) {
      const r = await this.actualiser()
      if (r.ok) return filtrer(r.donnees.edt)
      return repli()
    }
    const cle = `${a}|${b}`
    const memoire = this.edtMemoire.get(cle)
    if (memoire && maintenant - memoire.t >= 0 && maintenant - memoire.t < FRAICHEUR_AGENDA_MS) return memoire.cours
    if (this.phase === 'double_auth') return memoire?.cours ?? repli()
    const gen = this.generation
    try {
      const cours = await this.enFile(() => this.lire(gen, 'emploi du temps', (c) => c.edt(d0, d1), lireEdt))
      const liste = cours === 'module' ? [] : cours
      if (gen === this.generation) {
        if (this.edtMemoire.size >= EDT_MEMOIRE_MAX) this.edtMemoire.delete(this.edtMemoire.keys().next().value as string)
        this.edtMemoire.set(cle, { cours: liste, t: maintenant })
      }
      return liste
    } catch (e) {
      if (gen !== this.generation) return repli()
      if (!(e instanceof Arret)) {
        const err = classerErreur(e)
        this.d.journal(PAR_TYPE[err.type].code, `École Directe : emploi du temps de l’Agenda non lu (${err.message})`)
      }
      return memoire?.cours ?? repli()
    }
  }
}
