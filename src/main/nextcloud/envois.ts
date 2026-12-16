/**
 * Envoi de fichiers et de dossiers du PC vers le Nextcloud (testé contre un faux serveur).
 *
 * Règles de Louis (12/12/2026) : rien n'est repris ni réessayé tout seul. Un échec s'affiche avec « Réessayer ». Un nom déjà
 * pris pose toujours la question ; « faire pareil pour les suivants » ne vaut que pour l'envoi en cours. Le seul
 * nettoyage est celui du dossier d'envoi TEMPORAIRE créé par Cartable, quand Louis annule, ferme ou réessaie un envoi.
 * Un envoi reste lié au compte pour lequel Louis l'a demandé. Quand une requête est coupée, l'état réel est relu (lecture seule) :
 * Cartable ne dit jamais « envoyé » ni « pas envoyé » sans le savoir.
 * Les liens et raccourcis système (jonctions comprises) ne sont pas suivis.
 */
import { randomUUID } from 'node:crypto'
import type { Stats } from 'node:fs'
import { lstat, open, readdir, type FileHandle } from 'node:fs/promises'
import { basename, isAbsolute, join } from 'node:path'
import { SANS_FILETS, type ChoixConflit, type EtatEnvoi, type Filets, type QuestionConflit } from '../../shared/nextcloud'
import { cleChemin, nomLibre, segmentValide, type Chemin } from './chemins'
import { cleCompte, dateAcceptee, type ClientNextcloud, type Infos, type ModeEcriture } from './client'
import type { Journal } from './connexion'
import { estGenerale } from './copies'
import { ErreurNextcloud, incertaine, versErreur } from './erreurs'
import { miseDeCotePossible, remplacerEnMettantDeCote } from './remplacement'

const MO = 1024 * 1024
/** Au-delà, envoi par morceaux. */
export const SEUIL_MORCEAUX = 20 * MO
export const TAILLE_MORCEAU_ENVOI = 10 * MO
/** Nextcloud accepte 10 000 morceaux au plus : ils grossissent pour les très gros fichiers. */
const MORCEAUX_MAX = 9000
const ELEMENTS_MAX = 20_000
const ENTRE_EMISSIONS_MS = 200
/** Raisons montrées à Louis, au plus. */
const ECHECS_MAX = 200
const RELECTURE_MAX_MS = 15_000
/** À la déconnexion, temps laissé à une réunion de morceaux pour répondre. */
const PATIENCE_DECONNEXION_MS = 10_000

const ANNULE = new ErreurNextcloud('annule').titre

/** Erreurs qui ne concernent que le fichier en cours : on continue avec les suivants. */
const PAR_FICHIER: ReadonlySet<string> = new Set(['interdit', 'introuvable', 'verrouille', 'nom', 'disque', 'modifie', 'trop_gros', 'conflit'])
const neConcerneQueLui = (e: ErreurNextcloud): boolean => PAR_FICHIER.has(e.code) || (e.code === 'http' && e.statut !== undefined && e.statut < 500)

/** Le fichier du Nextcloud est bien celui qui vient d'être envoyé (taille, et date d'origine quand elle a été transmise). */
function memeContenu(i: Infos, fichier: Stats): boolean {
  const s = Math.floor(fichier.mtimeMs / 1000)
  return !i.dossier && i.taille === fichier.size && (!dateAcceptee(s) || Date.parse(i.modifie ?? '') === s * 1000)
}

interface Element {
  /** Noms depuis le dossier de destination. */
  noms: string[]
  dossier: boolean
  chemin: string
  taille: number
  modifie: string
  etat: 'a-faire' | 'fait' | 'ignore' | 'echec'
  titre: string
  /** A pris la place d'un fichier du Nextcloud. */
  remplace: boolean
  /** Interrompu, et le serveur n'a pas pu être relu. */
  incertain: boolean
}

interface Envoi {
  public: EtatEnvoi
  client: () => ClientNextcloud
  /** Serveur et compte choisis par Louis (`cleCompte`). */
  compte: string
  vers: string[]
  sources: string[]
  elements: Element[] | null
  /** Dossier du PC (noms joints) → son chemin sur le Nextcloud ; null : ignoré. */
  dossiers: Map<string, string[] | null>
  /** Contenu connu des dossiers du Nextcloud. */
  contenus: Map<string, Map<string, Infos>>
  /** Choix « pour les suivants », valable seulement pour des questions identiques (même façon de remplacer). */
  pareil: { dossier?: { choix: ChoixConflit; miseDeCote: boolean }; fichier?: { choix: ChoixConflit; miseDeCote: boolean } }
  /** Corbeille et versions du serveur, lues au début de l'envoi. */
  filets: Filets
  controle: AbortController
  /** Coupe même une réunion de morceaux (déconnexion seulement). */
  force: AbortController
  repondre: ((choix: ChoixConflit | null, pourTous: boolean) => void) | null
  /**
   * Dossiers d'envoi temporaires encore sur le Nextcloud. `reunion` : le serveur les assemble peut-être encore, Cartable n'y touche
   * plus (Nextcloud les efface de lui-même).
   */
  transferts: Map<string, 'morceaux' | 'reunion'>
  /** Octets du fichier en cours déjà envoyés (gros fichiers). */
  octetsEnCours: number
}

export interface DependancesEnvois {
  journal: Journal
  surChangement(envois: EtatEnvoi[]): void
  seuilMorceaux?: number
  tailleMorceau?: number
}

export class Envois {
  private readonly d: DependancesEnvois
  private readonly envois = new Map<string, Envoi>()
  private file: Promise<void> = Promise.resolve()
  private minuterie: NodeJS.Timeout | undefined
  private derniereEmission = 0

  constructor(d: DependancesEnvois) {
    this.d = d
  }

  liste(): EtatEnvoi[] {
    return [...this.envois.values()].map((e) => {
      this.recalculer(e)
      return structuredClone(e.public)
    })
  }

  private emettre(): void {
    if (this.minuterie) return
    this.minuterie = setTimeout(() => {
      this.minuterie = undefined
      this.derniereEmission = Date.now()
      this.d.surChangement(this.liste())
    }, Math.max(0, this.derniereEmission + ENTRE_EMISSIONS_MS - Date.now()))
  }

  // ---------- Actions de Louis ----------

  /** Nouvel envoi, mis à la suite des autres. `sources` : chemins absolus du PC (boîte de dialogue ou dépôt). */
  lancer(client: () => ClientNextcloud, compte: string, vers: Chemin, sources: readonly string[]): string {
    const valides = sources.filter((s) => isAbsolute(s) && basename(s) !== '')
    if (valides.length === 0) throw new ErreurNextcloud('disque', { titre: 'Rien à envoyer' })
    const envoi: Envoi = {
      public: {
        id: randomUUID(), destination: vers[vers.length - 1] ?? 'Nextcloud', phase: 'attente',
        fichiers: { faits: 0, total: 0, ignores: 0, remplaces: 0 }, octets: { faits: 0, total: 0 }, enCours: null, question: null,
        finalisation: false, incertains: 0, remarques: [], erreur: null, echecs: [], nbEchecs: 0, liensIgnores: 0, nettoyageImpossible: false
      },
      client, compte, vers: [...vers], sources: valides, elements: null, dossiers: new Map(), contenus: new Map(), pareil: {}, filets: SANS_FILETS,
      controle: new AbortController(), force: new AbortController(), repondre: null, transferts: new Map(), octetsEnCours: 0
    }
    this.envois.set(envoi.public.id, envoi)
    this.planifier(envoi)
    return envoi.public.id
  }

  private planifier(envoi: Envoi): void {
    envoi.public.phase = 'attente'
    this.emettre()
    this.file = this.file.then(() => this.executer(envoi))
  }

  repondre(id: unknown, question: unknown, choix: unknown, pourTous: unknown): void {
    const e = this.trouver(id)
    const q = e?.public.question
    if (!e || !q || q.id !== question || !q.choix.includes(choix as ChoixConflit)) return
    e.repondre?.(choix as ChoixConflit, pourTous === true)
  }

  annuler(id: unknown): void {
    const e = this.trouver(id)
    if (!e) return
    e.controle.abort()
    e.repondre?.(null, false)
    // Encore dans la file : rien n'est parti, autant le dire tout de suite.
    if (e.public.phase === 'attente') e.public.phase = 'annule'
    this.emettre()
  }

  /** Renvoie seulement ce qui n'est pas passé. */
  reessayer(id: unknown): void {
    const e = this.trouver(id)
    if (!e || e.public.phase !== 'echec') return
    for (const x of e.elements ?? []) if (x.etat === 'echec') Object.assign(x, { etat: 'a-faire', incertain: false })
    e.contenus.clear()
    e.pareil = {}
    e.controle = new AbortController()
    e.public.erreur = null
    this.planifier(e)
  }

  /** Enlève un envoi terminé de la liste. */
  async fermer(id: unknown): Promise<void> {
    const e = this.trouver(id)
    if (!e || !['termine', 'echec', 'annule'].includes(e.public.phase)) return
    this.envois.delete(e.public.id)
    this.emettre()
    await this.nettoyer(e)
  }

  /** Déconnexion : tout est annulé. Renvoie les noms des fichiers dont le sort n'est pas connu. */
  async toutArreter(): Promise<string[]> {
    for (const id of this.envois.keys()) this.annuler(id)
    const patience = setTimeout(() => {
      for (const e of this.envois.values()) e.force.abort()
    }, PATIENCE_DECONNEXION_MS)
    await this.attendre()
    clearTimeout(patience)
    const incertains: string[] = []
    for (const e of this.envois.values()) {
      for (const x of e.elements ?? []) if (x.incertain) incertains.push(x.noms[x.noms.length - 1])
      await this.nettoyer(e)
    }
    this.envois.clear()
    this.emettre()
    return incertains
  }

  /** Un autre compte est connecté : les envois demandés pour l'ancien sont oubliés, sans contacter le nouveau serveur. */
  oublierAutres(compte: string | null): void {
    for (const [id, e] of this.envois) {
      if (e.compte === compte) continue
      this.annuler(id)
      this.envois.delete(id)
    }
    this.emettre()
  }

  /** Client du compte choisi par Louis, jamais d'un autre. */
  private clientDe(e: Envoi): ClientNextcloud {
    const client = e.client()
    if (cleCompte(client.compte) !== e.compte) throw new ErreurNextcloud('interdit', { titre: 'Cet envoi était pour un autre compte Nextcloud', detail: 'Cet essai n’a rien envoyé. Recommence depuis le bon compte.' })
    return client
  }

  async attendre(): Promise<void> {
    await this.file
  }

  private trouver(id: unknown): Envoi | null {
    return typeof id === 'string' ? (this.envois.get(id) ?? null) : null
  }

  // ---------- Déroulement ----------

  private async executer(e: Envoi): Promise<void> {
    const p = e.public
    const signal = e.controle.signal
    let arret: ErreurNextcloud | null = null
    try {
      signal.throwIfAborted()
      p.phase = 'preparation'
      this.emettre()
      const client = this.clientDe(e)
      await this.nettoyer(e) // reste d'un essai précédent, que Louis vient de relancer
      await this.contenu(e, client, e.vers) // la destination existe et répond
      e.filets = await client.capacites(signal).then(
        (c) => ({ corbeille: c.corbeille, versions: c.versions }),
        () => SANS_FILETS
      )
      e.elements ??= await this.inventaire(e)
      for (const x of e.elements) {
        signal.throwIfAborted()
        if (x.etat !== 'a-faire') continue
        p.phase = 'envoi'
        p.enCours = x.noms[x.noms.length - 1]
        e.octetsEnCours = 0
        this.emettre()
        try {
          await this.envoyerElement(e, client, x)
        } catch (err) {
          const erreur = versErreur(err)
          // Annulé avant d'avoir touché au Nextcloud : simplement pas fait. Sinon, l'élément est montré avec sa raison.
          if (erreur.code !== 'annule' || erreur.titre !== ANNULE) Object.assign(x, { etat: 'echec', titre: erreur.titre })
          if (signal.aborted || estGenerale(erreur) || !neConcerneQueLui(erreur)) throw erreur
        }
      }
      // Annulé pendant le dernier fichier, finalement arrivé : compté, mais l'envoi reste annoncé comme annulé.
      signal.throwIfAborted()
    } catch (err) {
      arret = signal.aborted ? new ErreurNextcloud('annule') : versErreur(err)
    }
    if (arret?.code === 'annule') {
      p.phase = 'annule'
      await this.nettoyer(e)
    } else {
      p.erreur = arret?.affichee() ?? null
      if (arret) for (const x of e.elements ?? []) if (x.etat === 'a-faire') Object.assign(x, { etat: 'echec', titre: 'Pas encore envoyé' })
      p.phase = arret || e.elements?.some((x) => x.etat === 'echec') ? 'echec' : 'termine'
    }
    p.enCours = null
    p.finalisation = false
    e.octetsEnCours = 0
    this.recalculer(e)
    this.emettre()
    this.d.journal.info(`Nextcloud : envoi ${p.phase}, ${p.fichiers.faits} fichier(s) sur ${p.fichiers.total}${arret ? ` (${arret.message})` : ''}`)
  }

  /** Compteurs affichés, recalculés depuis les éléments (à chaque émission, pas à chaque fichier). */
  private recalculer(e: Envoi): void {
    const p = e.public
    Object.assign(p, { fichiers: { faits: 0, total: 0, ignores: 0, remplaces: 0 }, octets: { faits: e.octetsEnCours, total: 0 }, echecs: [], nbEchecs: 0, incertains: 0 })
    for (const x of e.elements ?? []) {
      if (x.incertain) p.incertains++
      if (x.etat === 'echec' && ++p.nbEchecs <= ECHECS_MAX) p.echecs.push({ nom: x.noms.join(' / '), titre: x.titre })
      if (x.dossier) continue
      p.fichiers.total++
      p.octets.total += x.taille
      if (x.etat === 'ignore') p.fichiers.ignores++
      if (x.etat !== 'fait') continue
      p.fichiers.faits++
      if (x.remplace) p.fichiers.remplaces++
      p.octets.faits += x.taille
    }
  }

  /** Liste des fichiers et dossiers du PC, dossiers avant leur contenu. */
  private async inventaire(e: Envoi): Promise<Element[]> {
    const elements: Element[] = []
    e.public.liensIgnores = 0
    const visiter = async (chemin: string, noms: string[]): Promise<void> => {
      e.controle.signal.throwIfAborted()
      const s = await lstat(chemin)
      if (s.isSymbolicLink() || (!s.isFile() && !s.isDirectory())) {
        e.public.liensIgnores++
        return
      }
      if (elements.length >= ELEMENTS_MAX) throw new ErreurNextcloud('trop_gros', { titre: 'Trop de fichiers d’un coup', detail: `Plus de ${ELEMENTS_MAX.toLocaleString('fr-FR')} éléments : envoie plutôt un sous-dossier à la fois. Rien n’a été envoyé.` })
      const dossier = s.isDirectory()
      elements.push({ noms, dossier, chemin, taille: dossier ? 0 : s.size, modifie: s.mtime.toISOString(), etat: 'a-faire', titre: '', remplace: false, incertain: false })
      if (!dossier) return
      for (const nom of (await readdir(chemin)).sort()) await visiter(join(chemin, nom), [...noms, nom.normalize('NFC')])
    }
    for (const source of e.sources) await visiter(source, [basename(source).normalize('NFC')])
    return elements
  }

  private async contenu(e: Envoi, client: ClientNextcloud, chemin: Chemin, frais = false): Promise<Map<string, Infos>> {
    const cle = cleChemin(chemin)
    const connu = e.contenus.get(cle)
    if (connu && !frais) return connu
    const { enfants } = await client.lister(chemin, e.controle.signal)
    const contenu = new Map(enfants.map((i) => [i.nom, i]))
    e.contenus.set(cle, contenu)
    return contenu
  }

  private async envoyerElement(e: Envoi, client: ClientNextcloud, x: Element): Promise<void> {
    const cleParent = cleChemin(x.noms.slice(0, -1))
    const parent = x.noms.length === 1 ? e.vers : e.dossiers.get(cleParent)
    if (parent === null) {
      // Dossier parent ignoré : tout son contenu l'est aussi, à toutes les profondeurs.
      if (x.dossier) e.dossiers.set(cleChemin(x.noms), null)
      x.etat = 'ignore'
      return
    }
    if (!parent) throw new ErreurNextcloud('introuvable', { titre: 'Son dossier n’a pas pu être créé' })
    const nom = x.noms[x.noms.length - 1]
    if (!segmentValide(nom)) throw new ErreurNextcloud('nom')
    const fait = x.dossier ? await this.creerDossier(e, client, x, parent, nom) : await this.envoyerFichier(e, client, x, parent, nom)
    x.etat = fait ? 'fait' : 'ignore'
  }

  /**
   * Écrit sous `nom`, en posant la question tant que la place est prise. `ecrire` échoue avec `conflit` ou `modifie` (412) si
   * quelque chose est apparu ou a changé entre-temps : la question est alors posée de nouveau, sans réutiliser un choix
   * « pour les suivants » (Louis n'a pas vu cette version). Renvoie faux si Louis choisit d'ignorer.
   */
  private async placer(
    e: Envoi,
    client: ClientNextcloud,
    x: Element,
    parent: Chemin,
    nomVoulu: string,
    ecrire: (chemin: string[], mode: ModeEcriture, existant: Infos | null) => Promise<void>,
    fusionner?: (chemin: string[]) => void
  ): Promise<boolean> {
    let nom = nomVoulu
    let contenu = await this.contenu(e, client, parent)
    let surprise = false
    for (;;) {
      const existant = contenu.get(nom)
      let mode: ModeEcriture = { type: 'nouveau' }
      if (existant) {
        const choix = await this.demander(e, x, nom, existant, [...contenu.keys()], surprise)
        if (choix === 'ignorer') return false
        if (choix === 'fusionner') {
          fusionner?.([...parent, nom])
          return true
        }
        if (choix === 'garder') nom = nomLibre(nom, contenu.keys(), x.dossier)
        else mode = { type: 'remplacer', etag: existant.etag as string }
      }
      try {
        await ecrire([...parent, nom], mode, existant ?? null)
        return true
      } catch (err) {
        if (!(err instanceof ErreurNextcloud) || (err.statut !== 412 && err.code !== 'conflit')) throw err
        contenu = await this.contenu(e, client, parent, true)
        // Rien à ce nom alors que le serveur refuse : on ne comprend pas, on n'insiste pas.
        if (!contenu.has(nom)) throw err
        surprise = true
      }
    }
  }

  private demander(e: Envoi, x: Element, nom: string, existant: Infos, pris: string[], surprise: boolean): Promise<ChoixConflit> {
    // Un gros fichier ne peut remplacer qu'en mettant l'ancien de côté (voir client.assembler).
    const gros = x.taille > (this.d.seuilMorceaux ?? SEUIL_MORCEAUX)
    const remplacable = !existant.dossier && existant.etag !== null && (!gros || miseDeCotePossible(existant))
    const choix: ChoixConflit[] = x.dossier
      ? existant.dossier ? ['fusionner', 'garder', 'ignorer'] : ['garder', 'ignorer']
      : remplacable ? ['garder', 'remplacer', 'ignorer'] : ['garder', 'ignorer']
    const genre = x.dossier ? 'dossier' : 'fichier'
    const miseDeCote = choix.includes('remplacer') && miseDeCotePossible(existant)
    const memorise = e.pareil[genre]
    if (memorise && !surprise && choix.includes(memorise.choix) && memorise.miseDeCote === miseDeCote) return Promise.resolve(memorise.choix)
    const question: QuestionConflit = {
      id: randomUUID(), nom, dossier: x.dossier, choix,
      local: { taille: x.dossier ? null : x.taille, modifie: x.modifie },
      existant: { dossier: existant.dossier, taille: existant.taille, modifie: existant.modifie },
      nomLibre: nomLibre(nom, pris, x.dossier),
      filets: e.filets,
      miseDeCote
    }
    e.public.question = question
    e.public.phase = 'conflit'
    this.emettre()
    return new Promise((suite, rejeter) => {
      const fin = (c: ChoixConflit | null, pourTous: boolean): void => {
        e.repondre = null
        e.public.question = null
        e.public.phase = 'envoi'
        this.emettre()
        if (!c) {
          rejeter(new ErreurNextcloud('annule'))
          return
        }
        if (pourTous) e.pareil[genre] = { choix: c, miseDeCote }
        suite(c)
      }
      e.repondre = fin
      if (e.controle.signal.aborted) fin(null, false)
    })
  }

  private async creerDossier(e: Envoi, client: ClientNextcloud, x: Element, parent: Chemin, nom: string): Promise<boolean> {
    const cle = cleChemin(x.noms)
    const cree = async (chemin: string[]): Promise<void> => {
      await this.constater(client, x, chemin, null, null, () => client.creerDossier(chemin, e.controle.signal))
      e.dossiers.set(cle, chemin)
      e.contenus.set(cleChemin(chemin), new Map())
    }
    const fait = await this.placer(e, client, x, parent, nom, cree, (chemin) => e.dossiers.set(cle, chemin))
    if (!fait) e.dossiers.set(cle, null)
    return fait
  }

  private async envoyerFichier(e: Envoi, client: ClientNextcloud, x: Element, parent: Chemin, nom: string): Promise<boolean> {
    // Relu juste avant l'ouverture : toujours un vrai fichier, jamais un lien.
    if (!(await lstat(x.chemin)).isFile()) throw new ErreurNextcloud('disque', { titre: 'Ce n’est plus un fichier' })
    const fichier = await open(x.chemin, 'r')
    try {
      const avant = await fichier.stat()
      x.taille = avant.size
      const modifieS = Math.floor(avant.mtimeMs / 1000)
      const gros = avant.size > (this.d.seuilMorceaux ?? SEUIL_MORCEAUX)
      // Les morceaux ne sont envoyés qu'une fois, même si la question du nom revient au moment de les réunir.
      let transfert: string | null = null
      /** Pose le nouveau contenu à `chemin` ; `verifier` : relecture après un échec douteux (pas pendant une mise de côté, qui relit elle-même). */
      const poser = async (chemin: string[], mode: ModeEcriture, verifier: boolean): Promise<void> => {
        const faire = async (action: () => Promise<void>): Promise<void> => (verifier ? this.constater(client, x, chemin, mode, avant, action) : action())
        if (!gros) {
          const octets = await this.lire(fichier, 0, avant.size)
          await this.exigerStable(fichier, avant)
          await faire(() => client.envoyer(chemin, octets, mode, modifieS, e.controle.signal))
          return
        }
        // Un gros fichier ne remplace jamais rien directement : la réunion se fait toujours sur une place libre.
        if (mode.type !== 'nouveau') throw new ErreurNextcloud('interdit')
        const morceaux = (transfert ??= await this.envoyerMorceaux(e, client, fichier, avant, chemin))
        if (e.controle.signal.aborted) throw new ErreurNextcloud('annule')
        // Point de non-retour : le serveur finit ce travail même si la connexion se coupe. « Annuler » attend donc sa réponse.
        e.public.finalisation = true
        e.transferts.set(morceaux, 'reunion')
        this.emettre()
        try {
          await faire(() => client.assembler(morceaux, chemin, avant.size, modifieS, e.force.signal))
          e.transferts.delete(morceaux)
        } catch (err) {
          // Refus ou échec (après relecture) : Nextcloud garde le dossier d'envoi, Cartable l'efface tout de suite. Un nouvel
          // essai (question du nom reposée, « Réessayer ») renverra les morceaux.
          e.transferts.set(morceaux, 'morceaux')
          transfert = null
          await this.nettoyer(e)
          throw err
        } finally {
          e.public.finalisation = false
        }
      }
      const fait = await this.placer(e, client, x, parent, nom, async (chemin, mode, existant) => {
        if (mode.type !== 'remplacer' || !existant || !miseDeCotePossible(existant)) {
          await poser(chemin, mode, true)
          return
        }
        // « Remplacer » : l'ancien est mis de côté puis supprimé (corbeille), jamais écrasé. Les morceaux partent AVANT :
        // la place ne reste vide que le temps de la réunion.
        if (gros) transfert ??= await this.envoyerMorceaux(e, client, fichier, avant, chemin)
        try {
          const note = await remplacerEnMettantDeCote(client, existant, chemin, {
            nom,
            poser: () => poser(chemin, { type: 'nouveau' }, false),
            estIci: (i) => i !== null && memeContenu(i, avant)
          })
          x.remplace = true
          if (note && e.public.remarques.length < ECHECS_MAX) e.public.remarques.push(`${nom} : ${note}`)
        } catch (err) {
          const erreur = versErreur(err)
          // Échec après la mise de côté : la raison doit dire où est chaque fichier (le statut est retiré, la question ne revient pas).
          if (erreur.statut === undefined && erreur.detail) throw new ErreurNextcloud(erreur.code, { titre: `${erreur.titre}. ${erreur.detail}` })
          throw erreur
        }
      })
      // « Ignorer » choisi après l'envoi des morceaux : ils ne serviront pas.
      if (!fait) await this.nettoyer(e)
      return fait
    } finally {
      await fichier.close()
    }
  }

  /**
   * Fait une écriture, et dit la vérité si elle tourne mal. Réponse perdue, coupure, erreur du serveur, ou échec d'un
   * « Remplacer » : la destination est relue. Si l'élément est bien arrivé, c'est une réussite ; sinon la raison précise ce qui
   * est en place. `fichier` null : création d'un dossier.
   */
  private async constater(client: ClientNextcloud, x: Element, chemin: Chemin, mode: ModeEcriture | null, fichier: Stats | null, ecrire: () => Promise<void>): Promise<void> {
    const ancien = mode?.type === 'remplacer' ? mode.etag : null
    try {
      await ecrire()
    } catch (err) {
      const e = versErreur(err)
      // 412 : le serveur a refusé avant d'agir, la question sera reposée. 401 : il n'a rien regardé.
      if (!incertaine(e) && (!ancien || e.statut === 412 || e.statut === 401)) throw e
      await client.laisserFinir(e)
      const echec = (titre: string): ErreurNextcloud => new ErreurNextcloud(e.code, { titre, statut: e.statut, detail: e.detail })
      const i = await client.infosOuNull(chemin, AbortSignal.timeout(RELECTURE_MAX_MS)).catch(() => undefined)
      if (i === undefined) {
        x.incertain = true
        throw echec('Était en cours : vérifie-le sur le Nextcloud')
      }
      const enPlace = ancien !== null && i?.etag === ancien
      const arrive = !enPlace && i !== null && (fichier ? memeContenu(i, fichier) : i.dossier)
      if (enPlace) throw echec(incertaine(e) ? 'Interrompu : l’ancienne version est toujours en place sur le Nextcloud' : e.titre)
      if (!arrive && i) throw echec('Interrompu, et une autre version est en place : vérifie-le sur le Nextcloud')
      if (!arrive && ancien) throw echec('L’ancienne version n’est plus là et la nouvelle n’est pas arrivée : regarde la corbeille de ton Nextcloud')
      if (!arrive) throw echec(e.code === 'annule' ? 'Interrompu : il n’était pas sur le Nextcloud juste après l’arrêt' : `${e.titre} : il n’est pas arrivé pour l’instant`)
    }
    x.remplace = ancien !== null
  }

  private async envoyerMorceaux(e: Envoi, client: ClientNextcloud, fichier: FileHandle, avant: Stats, vers: Chemin): Promise<string> {
    const signal = e.controle.signal
    const transfert = `cartable-${randomUUID()}`
    // Noté AVANT la création : si la réponse se perd, le nettoyage saura quoi effacer.
    e.transferts.set(transfert, 'morceaux')
    await client.ouvrirTransfert(transfert, vers, signal)
    const taille = Math.max(this.d.tailleMorceau ?? TAILLE_MORCEAU_ENVOI, Math.ceil(avant.size / MORCEAUX_MAX))
    for (let pos = 0, numero = 1; pos < avant.size; pos += taille, numero++) {
      const octets = await this.lire(fichier, pos, Math.min(taille, avant.size - pos))
      await client.envoyerMorceau(transfert, numero, octets, vers, avant.size, signal)
      e.octetsEnCours = pos + octets.byteLength
      this.emettre()
    }
    await this.exigerStable(fichier, avant)
    return transfert
  }

  private async lire(fichier: FileHandle, position: number, taille: number): Promise<Uint8Array> {
    const tampon = Buffer.allocUnsafe(taille)
    let lu = 0
    while (lu < taille) {
      const { bytesRead } = await fichier.read(tampon, lu, taille - lu, position + lu)
      if (bytesRead === 0) throw new ErreurNextcloud('disque', { titre: 'Le fichier a changé pendant l’envoi' })
      lu += bytesRead
    }
    return tampon
  }

  /** Fichier en cours d'écriture par un autre programme : une version à moitié écrite ne doit pas partir. */
  private async exigerStable(fichier: FileHandle, avant: Stats): Promise<void> {
    const apres = await fichier.stat()
    if (apres.size !== avant.size || apres.mtimeMs !== avant.mtimeMs) throw new ErreurNextcloud('disque', { titre: 'Le fichier a changé pendant l’envoi' })
  }

  /** Efface les dossiers d'envoi temporaires de cet envoi, s'il en reste. */
  private async nettoyer(e: Envoi): Promise<void> {
    try {
      for (const [t, etat] of e.transferts) {
        if (etat === 'reunion') continue
        await this.clientDe(e).effacerTransfert(t)
        e.transferts.delete(t)
      }
    } catch (err) {
      this.d.journal.warn(`Nextcloud : dossier d’envoi temporaire non effacé (${versErreur(err).message})`)
    }
    e.public.nettoyageImpossible = e.transferts.size > 0
    this.emettre()
  }
}
