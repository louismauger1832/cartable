/**
 * Wolfram|Alpha (J5a), service du processus principal sans Electron (testé avec un faux réseau dans service.test.ts).
 * - clé (AppID) chiffrée par `sceller` dans `wolfram-cle.chiffre`, gardée en mémoire du principal seulement : jamais
 *   renvoyée au rendu, jamais écrite dans le journal (les URL journalisées passent par `masquerUrl`) ;
 * - compteur du mois en clair dans `wolfram-compteur.json` (rien de secret) ;
 * - une requête à la fois (file), 15 s au plus, redirections refusées (la clé est dans l'URL) ;
 * - images des pods téléchargées ici, depuis les domaines de Wolfram seulement, taille limitée, rendues en data: URL.
 */
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  LIMITE_MOIS_WOLFRAM,
  type EtatWolfram,
  type PodWolfram,
  type ReponseWolfram,
  type ResultatTestWolfram
} from '../../shared/wolfram'
import { CODES_WOLFRAM, ligneJournal } from '../../shared/codes'
import { chiffrementDisponible, ouvrir, sceller } from '../chiffrement'
import { ajouter, compteDuMois, lireCompteur, niveau, type Compteur } from './compteur'
import {
  DELAI_MS,
  IMAGE_MAX,
  IMAGES_MAX,
  IMAGES_TOTAL_MAX,
  MESSAGES,
  REPONSE_MAX,
  classerErreurReseau,
  classerStatut,
  construireUrl,
  imageAutorisee,
  lienPage,
  lireReponse,
  masquerUrl,
  messageLecture,
  typeImage,
  validerCle,
  validerQuestion,
  type PodBrut
} from './requete'

export interface Journal {
  info(message: string): void
  warn(message: string): void
}

export type Recuperateur = (url: string, init: RequestInit) => Promise<Response>

export interface DependancesWolfram {
  /** Dossier userData. */
  dossier: string
  /** net.fetch d'Electron (pile réseau de Chromium, proxy système). */
  recuperer: Recuperateur
  journal: Journal
  /** Appelé à chaque changement d'état (clé, compteur). */
  surEtat(etat: EtatWolfram): void
  /** Réservé aux tests. */
  maintenant?: () => Date
  delaiMs?: number
}

/** Questions acceptées au plus à un instant donné (celle en cours comprise) ; au-delà : « occupé ». */
const ATTENTE_MAX = 4

type CodeEchec = 'sansCle' | 'question' | 'quotaLocal' | 'occupe' | 'cle' | 'quota' | 'delai' | 'reseau' | 'rien' | 'illisible'
type Issue = { ok: true; pods: PodBrut[] } | { ok: false; code: CodeEchec; message: string }

/** Lit un corps de réponse en s'arrêtant à `max` octets (null au-delà). */
export async function lireLimite(reponse: Response, max: number): Promise<Uint8Array | null> {
  const annoncee = Number(reponse.headers.get('content-length') ?? 0)
  if (annoncee > max) {
    await reponse.body?.cancel().catch(() => undefined)
    return null
  }
  if (!reponse.body) return new Uint8Array(0)
  const lecteur = reponse.body.getReader()
  const morceaux: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await lecteur.read()
    if (done) break
    total += value.byteLength
    if (total > max) {
      await lecteur.cancel().catch(() => undefined)
      return null
    }
    morceaux.push(value)
  }
  const sortie = new Uint8Array(total)
  let pos = 0
  for (const m of morceaux) {
    sortie.set(m, pos)
    pos += m.byteLength
  }
  return sortie
}

export class ServiceWolfram {
  private readonly d: DependancesWolfram
  /** undefined : pas encore lue ; null : absente ou illisible. */
  private cle: string | null | undefined
  private compteur: Compteur | null | undefined
  private file: Promise<unknown> = Promise.resolve()
  private enAttente = 0

  constructor(d: DependancesWolfram) {
    this.d = d
  }

  private get fichierCle(): string {
    return join(this.d.dossier, 'wolfram-cle.chiffre')
  }
  private get fichierCompteur(): string {
    return join(this.d.dossier, 'wolfram-compteur.json')
  }
  private maintenant(): Date {
    return this.d.maintenant?.() ?? new Date()
  }

  // ---------- Clé ----------

  private lireCle(): string | null {
    if (this.cle !== undefined) return this.cle
    let octets: Buffer
    try {
      octets = readFileSync(this.fichierCle)
    } catch {
      return (this.cle = null)
    }
    try {
      this.cle = validerCle(JSON.parse(ouvrir(octets))?.cle)
    } catch {
      this.cle = null
    }
    if (!this.cle) this.d.journal.warn(ligneJournal('CAR-401', 'Wolfram : clé enregistrée illisible (profil Windows changé ?) : à saisir de nouveau'))
    return this.cle
  }

  /** Clé enregistrée (synchronisation entre PC), jamais envoyée au rendu. */
  cleEnregistree(): string | null {
    return this.lireCle()
  }

  /** Enregistre la clé chiffrée. Lève une erreur au message lisible si elle est mal formée ou non chiffrable. */
  enregistrer(saisie: unknown): EtatWolfram {
    const cle = validerCle(saisie)
    if (!cle) throw new Error(MESSAGES.cleInvalide)
    if (!chiffrementDisponible()) throw new Error(MESSAGES.chiffrement)
    const provisoire = `${this.fichierCle}.tmp`
    mkdirSync(this.d.dossier, { recursive: true })
    writeFileSync(provisoire, sceller(JSON.stringify({ cle })), { mode: 0o600 })
    renameSync(provisoire, this.fichierCle)
    this.cle = cle
    this.d.journal.info('Wolfram : clé enregistrée (chiffrée)')
    return this.emettre()
  }

  oublier(): EtatWolfram {
    rmSync(this.fichierCle, { force: true })
    this.cle = null
    this.d.journal.info('Wolfram : clé effacée')
    return this.emettre()
  }

  // ---------- Compteur ----------

  private lireCompteurFichier(): Compteur | null {
    if (this.compteur !== undefined) return this.compteur
    try {
      this.compteur = lireCompteur(JSON.parse(readFileSync(this.fichierCompteur, 'utf-8')))
    } catch {
      this.compteur = null
    }
    return this.compteur
  }

  requetesCeMois(): number {
    return compteDuMois(this.lireCompteurFichier(), this.maintenant())
  }

  private compter(): void {
    const avant = this.requetesCeMois()
    const suivant = ajouter(this.lireCompteurFichier(), this.maintenant())
    this.compteur = suivant
    try {
      mkdirSync(this.d.dossier, { recursive: true })
      const provisoire = `${this.fichierCompteur}.tmp`
      writeFileSync(provisoire, JSON.stringify(suivant), 'utf-8')
      renameSync(provisoire, this.fichierCompteur)
    } catch {
      this.d.journal.warn(ligneJournal('CAR-415', 'Wolfram : compteur du mois non enregistré'))
    }
    if (niveau(avant) === 'normal' && niveau(suivant.n) === 'avertissement') {
      this.d.journal.warn(ligneJournal('CAR-403', `Wolfram : ${suivant.n} requêtes ce mois-ci, la limite gratuite (${LIMITE_MOIS_WOLFRAM}) approche`))
    }
    this.emettre()
  }

  // ---------- État ----------

  etat(): EtatWolfram {
    return {
      configure: this.lireCle() !== null,
      chiffrementDisponible: chiffrementDisponible(),
      requetesCeMois: this.requetesCeMois(),
      limiteMois: LIMITE_MOIS_WOLFRAM
    }
  }

  private emettre(): EtatWolfram {
    const etat = this.etat()
    this.d.surEtat(etat)
    return etat
  }

  // ---------- Requêtes ----------

  /** File d'une requête à la fois ; refuse au-delà de ATTENTE_MAX questions en attente. */
  private enFile(question: string): Promise<Issue> {
    if (this.enAttente >= ATTENTE_MAX) return Promise.resolve({ ok: false, code: 'occupe', message: MESSAGES.occupe })
    this.enAttente++
    const tache = this.file.then(() => this.interroger(question)).finally(() => this.enAttente--)
    this.file = tache.catch(() => undefined)
    return tache
  }

  private async interroger(question: string): Promise<Issue> {
    const cle = this.lireCle()
    if (!cle) return { ok: false, code: 'sansCle', message: MESSAGES.sansCle }
    if (niveau(this.requetesCeMois()) === 'epuise') return { ok: false, code: 'quotaLocal', message: MESSAGES.quotaLocal }

    const url = construireUrl(cle, question)
    // Comptée avant l'envoi : une requête partie puis coupée a pu être décomptée par Wolfram.
    this.compter()
    this.d.journal.info(`Wolfram : requête ${masquerUrl(url)} (${this.requetesCeMois()}/${LIMITE_MOIS_WOLFRAM} ce mois-ci)`)

    let reponse: Response
    try {
      reponse = await this.d.recuperer(url, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        redirect: 'error', // la clé est dans l'URL : jamais suivie ailleurs
        cache: 'no-store',
        credentials: 'omit',
        signal: AbortSignal.timeout(this.d.delaiMs ?? DELAI_MS)
      })
    } catch (e) {
      const code = classerErreurReseau(e)
      this.d.journal.warn(ligneJournal(CODES_WOLFRAM[code], `Wolfram : ${code === 'delai' ? 'délai dépassé' : 'réseau injoignable'}`))
      return { ok: false, code, message: MESSAGES[code] }
    }

    let corps: string
    try {
      const octets = await lireLimite(reponse, REPONSE_MAX)
      if (!octets) {
        this.d.journal.warn(ligneJournal('CAR-413', 'Wolfram : réponse trop volumineuse'))
        return { ok: false, code: 'illisible', message: MESSAGES.illisible }
      }
      corps = new TextDecoder('utf-8').decode(octets)
    } catch (e) {
      const code = classerErreurReseau(e)
      this.d.journal.warn(ligneJournal(CODES_WOLFRAM[code], `Wolfram : lecture de la réponse interrompue (${code})`))
      return { ok: false, code, message: MESSAGES[code] }
    }

    if (reponse.status !== 200) {
      const code = classerStatut(reponse.status, corps.slice(0, 2000))
      this.d.journal.warn(ligneJournal(CODES_WOLFRAM[code], `Wolfram : réponse HTTP ${reponse.status}`))
      return { ok: false, code, message: code === 'cle' ? MESSAGES.cleRefusee : code === 'quota' ? MESSAGES.quotaWolfram : MESSAGES.illisible }
    }
    const lecture = lireReponse(corps)
    if (lecture.type !== 'pods') {
      if (lecture.type !== 'rien') this.d.journal.warn(ligneJournal(CODES_WOLFRAM[lecture.type], `Wolfram : échec (${lecture.type})`))
      return { ok: false, code: lecture.type, message: messageLecture(lecture) }
    }
    return { ok: true, pods: lecture.pods }
  }

  /** Télécharge les images (domaines de Wolfram, taille limitée) ; une image en échec laisse le pod sans image. */
  private async images(pods: PodBrut[]): Promise<PodWolfram[]> {
    const signal = AbortSignal.timeout(this.d.delaiMs ?? DELAI_MS)
    let total = 0
    let restantes = IMAGES_MAX
    const charger = async (url: string): Promise<string | undefined> => {
      try {
        const r = await this.d.recuperer(url, { method: 'GET', redirect: 'error', cache: 'no-store', credentials: 'omit', signal })
        // Redirections refusées (net.fetch lève une erreur) ; l'adresse finale est revérifiée par précaution.
        if (r.status !== 200 || (r.url && !imageAutorisee(r.url))) {
          await r.body?.cancel().catch(() => undefined)
          return undefined
        }
        const type = typeImage(r.headers.get('content-type'))
        if (!type) {
          await r.body?.cancel().catch(() => undefined)
          return undefined
        }
        const octets = await lireLimite(r, IMAGE_MAX)
        if (!octets || octets.byteLength === 0 || total + octets.byteLength > IMAGES_TOTAL_MAX) return undefined
        total += octets.byteLength
        return `data:${type};base64,${Buffer.from(octets).toString('base64')}`
      } catch {
        return undefined
      }
    }
    return Promise.all(
      pods.map(async (p): Promise<PodWolfram> => {
        const pod: PodWolfram = { titre: p.titre, texte: p.texte }
        if (p.imageUrl && restantes > 0) {
          restantes--
          const image = await charger(p.imageUrl)
          if (image) pod.image = image
        }
        return pod
      })
    )
  }

  /** Échecs « attendus » sans ligne de journal en amont (pas de clé, limite, file pleine) : écrits ici avec leur code. */
  private noterRefus(code: CodeEchec, message: string): void {
    if (code === 'sansCle' || code === 'quotaLocal' || code === 'occupe' || code === 'question') {
      this.d.journal.warn(ligneJournal(CODES_WOLFRAM[code], `Wolfram : ${message}`))
    }
  }

  async demander(saisie: unknown): Promise<ReponseWolfram> {
    const q = validerQuestion(saisie)
    const lien = lienPage(q.ok ? q.question : typeof saisie === 'string' ? saisie : '')
    if (!q.ok) {
      this.noterRefus('question', q.erreur)
      return { ok: false, erreur: q.erreur, lien, code: CODES_WOLFRAM.question }
    }
    const issue = await this.enFile(q.question)
    if (!issue.ok) {
      this.noterRefus(issue.code, issue.message)
      return { ok: false, erreur: issue.message, lien, code: CODES_WOLFRAM[issue.code] }
    }
    const pods = await this.images(issue.pods)
    // Un pod sans texte dont l'image a échoué n'apporte rien.
    const utiles = pods.filter((p) => p.texte || p.image)
    return utiles.length > 0 ? { ok: true, pods: utiles, lien } : { ok: false, erreur: MESSAGES.illisible, lien, code: CODES_WOLFRAM.illisible }
  }

  /** Essai de la clé avec une question simple (compte une requête). */
  async tester(): Promise<ResultatTestWolfram> {
    const issue = await this.enFile('2+2')
    const n = this.requetesCeMois()
    if (issue.ok) {
      const resultat = issue.pods.find((p) => /^result/i.test(p.titre) && p.texte) ?? issue.pods.find((p) => p.texte)
      return {
        ok: true,
        titre: 'Clé acceptée : Wolfram|Alpha répond',
        code: 'CAR-414',
        detail: `${resultat ? `2 + 2 = ${resultat.texte}. ` : ''}Requête comptée : ${n} sur ${LIMITE_MOIS_WOLFRAM} ce mois-ci.`
      }
    }
    const titres: Record<CodeEchec, string> = {
      sansCle: 'Aucune clé enregistrée',
      question: 'Question invalide',
      quotaLocal: 'Limite du mois atteinte',
      occupe: 'Wolfram|Alpha est occupé',
      cle: 'Clé refusée',
      quota: 'Quota épuisé',
      delai: 'Wolfram|Alpha ne répond pas',
      reseau: 'Wolfram|Alpha injoignable',
      rien: 'Réponse inattendue',
      illisible: 'Réponse inattendue'
    }
    this.noterRefus(issue.code, issue.message)
    return { ok: false, titre: titres[issue.code], detail: issue.message, code: CODES_WOLFRAM[issue.code] }
  }
}
