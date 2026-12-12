/**
 * Envoi de fichiers et de dossiers du PC vers le Nextcloud (testé contre un faux serveur).
 *
 * Règles de Louis (12/12/2026) : rien n'est repris ni réessayé tout seul. Un échec s'affiche avec « Réessayer ». Un nom déjà
 * pris pose toujours la question ; « faire pareil pour les suivants » ne vaut que pour l'envoi en cours. Le seul
 * nettoyage est celui du dossier d'envoi TEMPORAIRE créé par Cartable, quand Louis annule, ferme ou réessaie un envoi.
 * Les liens et raccourcis système (jonctions comprises) ne sont pas suivis.
 */
import { randomUUID } from 'node:crypto'
import type { Stats } from 'node:fs'
import { lstat, open, readdir, type FileHandle } from 'node:fs/promises'
import { basename, isAbsolute, join } from 'node:path'
import type { ChoixConflit, EtatEnvoi, QuestionConflit } from '../../shared/nextcloud'
import { cleChemin, nomLibre, segmentValide, type Chemin } from './chemins'
import type { ClientNextcloud, Infos, ModeEcriture } from './client'
import type { Journal } from './connexion'
import { estGenerale } from './copies'
import { ErreurNextcloud, versErreur } from './erreurs'

const MO = 1024 * 1024
/** Au-delà, envoi par morceaux. */
export const SEUIL_MORCEAUX = 20 * MO
export const TAILLE_MORCEAU_ENVOI = 10 * MO
/** Nextcloud accepte 10 000 morceaux au plus : ils grossissent pour les très gros fichiers. */
const MORCEAUX_MAX = 9000
const ELEMENTS_MAX = 20_000
const ENTRE_EMISSIONS_MS = 200

/** Erreurs qui ne concernent que le fichier en cours : on continue avec les suivants. */
const PAR_FICHIER: ReadonlySet<string> = new Set(['interdit', 'introuvable', 'verrouille', 'nom', 'disque', 'modifie', 'trop_gros', 'conflit'])

interface Element {
  /** Noms depuis le dossier de destination. */
  noms: string[]
  dossier: boolean
  chemin: string
  taille: number
  modifie: string
  etat: 'a-faire' | 'fait' | 'ignore' | 'echec'
  titre: string
}

interface Envoi {
  public: EtatEnvoi
  client: () => ClientNextcloud
  vers: string[]
  sources: string[]
  elements: Element[] | null
  /** Dossier du PC (noms joints) → son chemin sur le Nextcloud ; null : ignoré. */
  dossiers: Map<string, string[] | null>
  /** Contenu connu des dossiers du Nextcloud. */
  contenus: Map<string, Map<string, Infos>>
  pareil: { dossier?: ChoixConflit; fichier?: ChoixConflit }
  controle: AbortController
  repondre: ((choix: ChoixConflit | null, pourTous: boolean) => void) | null
  /** Dossiers d'envoi temporaires encore sur le Nextcloud. */
  transferts: Set<string>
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
  lancer(client: () => ClientNextcloud, vers: Chemin, sources: readonly string[]): string {
    const valides = sources.filter((s) => isAbsolute(s) && basename(s) !== '')
    if (valides.length === 0) throw new ErreurNextcloud('disque', { titre: 'Rien à envoyer' })
    const envoi: Envoi = {
      public: {
        id: randomUUID(), destination: vers[vers.length - 1] ?? 'Nextcloud', phase: 'attente',
        fichiers: { faits: 0, total: 0, ignores: 0 }, octets: { faits: 0, total: 0 }, enCours: null, question: null,
        erreur: null, echecs: [], nbEchecs: 0, liensIgnores: 0, nettoyageImpossible: false
      },
      client, vers: [...vers], sources: valides, elements: null, dossiers: new Map(), contenus: new Map(), pareil: {},
      controle: new AbortController(), repondre: null, transferts: new Set(), octetsEnCours: 0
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
    for (const x of e.elements ?? []) if (x.etat === 'echec') x.etat = 'a-faire'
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

  /** Déconnexion : tout est annulé. */
  async toutArreter(): Promise<void> {
    for (const id of this.envois.keys()) this.annuler(id)
    await this.attendre()
    for (const e of this.envois.values()) await this.nettoyer(e)
    this.envois.clear()
    this.emettre()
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
      const client = e.client()
      await this.nettoyer(e) // reste d'un essai précédent, que Louis vient de relancer
      await this.contenu(e, client, e.vers) // la destination existe et répond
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
          // Interrompu au milieu : cet élément n'est pas passé (ou on ne sait pas), il fait partie de « Réessayer ».
          x.etat = 'echec'
          x.titre = erreur.titre
          if (signal.aborted || estGenerale(erreur) || !PAR_FICHIER.has(erreur.code)) throw erreur
        }
      }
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
    e.octetsEnCours = 0
    this.recalculer(e)
    this.emettre()
    this.d.journal.info(`Nextcloud : envoi ${p.phase}, ${p.fichiers.faits} fichier(s) sur ${p.fichiers.total}${arret ? ` (${arret.message})` : ''}`)
  }

  /** Compteurs affichés, recalculés depuis les éléments (à chaque émission, pas à chaque fichier). */
  private recalculer(e: Envoi): void {
    const p = e.public
    Object.assign(p, { fichiers: { faits: 0, total: 0, ignores: 0 }, octets: { faits: e.octetsEnCours, total: 0 }, echecs: [], nbEchecs: 0 })
    for (const x of e.elements ?? []) {
      if (x.etat === 'echec' && ++p.nbEchecs <= 10) p.echecs.push({ nom: x.noms.join(' / '), titre: x.titre })
      if (x.dossier) continue
      p.fichiers.total++
      p.octets.total += x.taille
      if (x.etat === 'ignore') p.fichiers.ignores++
      if (x.etat !== 'fait') continue
      p.fichiers.faits++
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
      elements.push({ noms, dossier, chemin, taille: dossier ? 0 : s.size, modifie: s.mtime.toISOString(), etat: 'a-faire', titre: '' })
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
    ecrire: (chemin: string[], mode: ModeEcriture) => Promise<void>,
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
        await ecrire([...parent, nom], mode)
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
    const choix: ChoixConflit[] = x.dossier
      ? existant.dossier ? ['fusionner', 'garder', 'ignorer'] : ['garder', 'ignorer']
      : existant.dossier || !existant.etag ? ['garder', 'ignorer'] : ['garder', 'remplacer', 'ignorer']
    const genre = x.dossier ? 'dossier' : 'fichier'
    const memorise = e.pareil[genre]
    if (memorise && !surprise && choix.includes(memorise)) return Promise.resolve(memorise)
    const question: QuestionConflit = {
      id: randomUUID(), nom, dossier: x.dossier, choix,
      local: { taille: x.dossier ? null : x.taille, modifie: x.modifie },
      existant: { dossier: existant.dossier, taille: existant.taille, modifie: existant.modifie },
      nomLibre: nomLibre(nom, pris, x.dossier)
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
        if (pourTous) e.pareil[genre] = c
        suite(c)
      }
      e.repondre = fin
      if (e.controle.signal.aborted) fin(null, false)
    })
  }

  private async creerDossier(e: Envoi, client: ClientNextcloud, x: Element, parent: Chemin, nom: string): Promise<boolean> {
    const cle = cleChemin(x.noms)
    const cree = async (chemin: string[]): Promise<void> => {
      await client.creerDossier(chemin, e.controle.signal)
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
      const fait = await this.placer(e, client, x, parent, nom, async (chemin, mode) => {
        if (!gros) {
          const octets = await this.lire(fichier, 0, avant.size)
          await this.exigerStable(fichier, avant)
          await client.envoyer(chemin, octets, mode, modifieS, e.controle.signal)
          return
        }
        transfert ??= await this.envoyerMorceaux(e, client, fichier, avant, chemin)
        await client.assembler(transfert, chemin, mode, avant.size, modifieS, e.controle.signal)
        e.transferts.delete(transfert)
      })
      // « Ignorer » choisi après l'envoi des morceaux : ils ne serviront pas.
      if (!fait) await this.nettoyer(e)
      return fait
    } finally {
      await fichier.close()
    }
  }

  private async envoyerMorceaux(e: Envoi, client: ClientNextcloud, fichier: FileHandle, avant: Stats, vers: Chemin): Promise<string> {
    const signal = e.controle.signal
    const transfert = `cartable-${randomUUID()}`
    // Noté AVANT la création : si la réponse se perd, le nettoyage saura quoi effacer.
    e.transferts.add(transfert)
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
      for (const t of e.transferts) {
        await e.client().effacerTransfert(t)
        e.transferts.delete(t)
      }
    } catch (err) {
      this.d.journal.warn(`Nextcloud : dossier d’envoi temporaire non effacé (${versErreur(err).message})`)
    }
    e.public.nettoyageImpossible = e.transferts.size > 0
    this.emettre()
  }
}
