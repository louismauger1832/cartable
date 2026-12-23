/**
 * Client du Nextcloud (processus principal), testé contre un faux serveur. Toutes les requêtes passent par `appeler` :
 * - l'en-tête Authorization ne part que vers l'origine configurée, et aucune redirection n'est suivie ;
 * - aucun cookie, aucun cache disque ;
 * - seuls les statuts prévus sont acceptés : tout le reste est une erreur, jamais une supposition.
 * Les modifications portent toujours leur garde (`If-None-Match`, `If-Match`, `Overwrite: F`) : c'est le serveur qui refuse
 * d'écraser, même si un autre appareil agit au même instant. Elles rendent aussi sans danger le cas, rare, où Chromium renvoie
 * lui-même une requête dont la connexion s'est fermée avant toute réponse ; Cartable, lui, ne renvoie jamais rien tout seul.
 */
import { lireFluxBorne } from '../google/flux'
import { ErreurNextcloud, depuisStatut, incertaine, nomRefuse, versErreur } from './erreurs'
import { cleChemin, dansOuEgal, encoderChemin, encoderSegment, memeChemin, segmentValide, type Chemin } from './chemins'
import type { Filets } from '../../shared/nextcloud'
import { type Limiteur, type Priorite } from './limiteur'
import { NS_DAV, NS_OC, TAILLE_MAX_XML, enfant, lireMultistatus, type Noeud, type ReponseDav } from './xml'

export type Recuperateur = (url: string, init: RequestInit) => Promise<Response>

export const AGENT = 'Cartable (Windows)'
const DELAI_MS = 30_000
/** Envoi d'un fichier ou d'un morceau : connexion lente comprise. */
const DELAI_ENVOI_MS = 10 * 60_000
/** Réunion des morceaux : le serveur recopie tout le fichier. */
const DELAI_ASSEMBLAGE_MS = 30 * 60_000
/** Téléchargement : abandonné si plus rien n'arrive pendant ce temps. */
const SILENCE_MAX_MS = 60_000
/** Temps laissé au serveur pour finir une action dont la réponse s'est perdue, avant de relire. */
const ATTENTE_RELECTURE_MS = 1500
const TAILLE_MAX_JSON = 1024 * 1024

export interface Compte {
  /** Adresse du Nextcloud sans « / » final. */
  base: string
  /** Nom de connexion et mot de passe d'application. */
  identifiant: string
  motDePasse: string
  /** Identifiant interne du compte (chemins WebDAV) : peut différer du nom de connexion. */
  uid: string
  nom: string
}

export interface Requete {
  methode: string
  url: string
  attendus: readonly number[]
  entetes?: Record<string, string>
  corps?: Uint8Array | string
  signal?: AbortSignal
  delaiMs?: number
}

function erreurReseau(e: unknown, annule: AbortSignal | undefined): ErreurNextcloud {
  if (annule?.aborted) return new ErreurNextcloud('annule')
  if (e instanceof ErreurNextcloud) return e
  const cause = (e as { cause?: { message?: unknown; code?: unknown } } | null)?.cause
  const texte = `${String(e)} ${String(cause?.message ?? '')} ${String(cause?.code ?? '')}`
  if (/redirect/i.test(texte)) return new ErreurNextcloud('redirection')
  if (/ERR_CERT|ERR_SSL|SELF_SIGNED|CERT_|certificate/i.test(texte)) return new ErreurNextcloud('certificat')
  return new ErreurNextcloud('injoignable')
}

/** Une requête vers le Nextcloud. Sans `compte` : appel anonyme (début de la connexion). */
export async function appeler(recuperer: Recuperateur, base: string, compte: Compte | null, r: Requete): Promise<Response> {
  const origine = new URL(base).origin
  if (new URL(r.url).origin !== origine) throw new ErreurNextcloud('origine')
  const entetes: Record<string, string> = { 'User-Agent': AGENT, ...r.entetes }
  if (compte) entetes['Authorization'] = `Basic ${Buffer.from(`${compte.identifiant}:${compte.motDePasse}`, 'utf-8').toString('base64')}`
  // `delaiMs: 0` : pas de délai total (téléchargement, surveillé autrement).
  const delaiMs = r.delaiMs ?? DELAI_MS
  const signaux = [r.signal, delaiMs > 0 ? AbortSignal.timeout(delaiMs) : undefined].filter((s) => s !== undefined)
  let reponse: Response
  try {
    r.signal?.throwIfAborted()
    reponse = await recuperer(r.url, {
      method: r.methode,
      headers: entetes,
      body: r.corps as RequestInit['body'],
      redirect: 'error',
      credentials: 'omit',
      cache: 'no-store',
      signal: signaux.length ? AbortSignal.any(signaux) : undefined
    })
  } catch (e) {
    throw erreurReseau(e, r.signal)
  }
  if (r.attendus.includes(reponse.status)) return reponse
  await reponse.body?.cancel().catch(() => undefined)
  throw depuisStatut(reponse.status)
}

async function lireTexte(reponse: Response, max: number, signal?: AbortSignal): Promise<string> {
  if (!reponse.body) return ''
  try {
    return new TextDecoder('utf-8').decode(await lireFluxBorne(reponse.body, max))
  } catch (e) {
    if (e instanceof Error && e.name === 'PdfTropGros') throw new ErreurNextcloud('reponse')
    throw erreurReseau(e, signal)
  }
}

export async function lireJson(reponse: Response, signal?: AbortSignal): Promise<unknown> {
  const texte = await lireTexte(reponse, TAILLE_MAX_JSON, signal)
  try {
    return JSON.parse(texte)
  } catch {
    throw new ErreurNextcloud('reponse')
  }
}

// ---------- Éléments ----------

export interface Infos {
  chemin: string[]
  nom: string
  dossier: boolean
  etag: string | null
  taille: number | null
  modifie: string | null
  mime: string
  fileId: string | null
  /** Lettres de droits d'ownCloud/Nextcloud (« RGDNVW »…), null si non annoncées. */
  permissions: string | null
}

const CORPS_PROPFIND =
  '<?xml version="1.0" encoding="UTF-8"?><d:propfind xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns"><d:prop>' +
  '<d:resourcetype/><d:getetag/><d:getcontentlength/><d:getlastmodified/><d:getcontenttype/>' +
  '<oc:fileid/><oc:size/><oc:permissions/></d:prop></d:propfind>'

/** Version d'un fichier ou d'un dossier, renvoyée telle quelle au serveur : une chaîne entre guillemets, sans surprise. */
export function etagValide(brut: string | undefined): string | null {
  const t = brut?.trim() ?? ''
  return /^"[\x21\x23-\x7e]{1,200}"$/.test(t) ? t : null
}

function entier(brut: string | undefined): number | null {
  return brut !== undefined && /^\d{1,15}$/.test(brut.trim()) ? Number(brut.trim()) : null
}

function infosDe(chemin: string[], proprietes: Noeud[]): Infos {
  const texte = (ns: string, nom: string): string | undefined => proprietes.find((p) => p.nom === nom && p.ns === ns)?.texte
  const type = proprietes.find((p) => p.nom === 'resourcetype' && p.ns === NS_DAV)
  // Sans `resourcetype`, impossible de savoir si c'est un dossier : réponse refusée.
  if (!type) throw new ErreurNextcloud('reponse')
  const dossier = enfant(type, NS_DAV, 'collection') !== undefined
  const date = Date.parse(texte(NS_DAV, 'getlastmodified') ?? '')
  return {
    chemin,
    nom: chemin[chemin.length - 1] ?? '',
    dossier,
    etag: etagValide(texte(NS_DAV, 'getetag')),
    taille: entier(dossier ? texte(NS_OC, 'size') : texte(NS_DAV, 'getcontentlength')),
    modifie: Number.isFinite(date) ? new Date(date).toISOString() : null,
    mime: dossier ? '' : (texte(NS_DAV, 'getcontenttype') ?? '').split(';')[0].trim().toLowerCase(),
    fileId: /^\d{1,20}$/.test(texte(NS_OC, 'fileid')?.trim() ?? '') ? (texte(NS_OC, 'fileid') as string).trim() : null,
    permissions: texte(NS_OC, 'permissions')?.trim() ?? null
  }
}

/** Ce qu'on fait si la destination est prise : `nouveau` n'écrase jamais ; `remplacer` seulement la version vue par Louis. */
export type ModeEcriture = { type: 'nouveau' } | { type: 'remplacer'; etag: string }

export interface DependancesClient {
  recuperer: Recuperateur
  compte: Compte
  /** Issue de chaque appel (état de la connexion) : null si le serveur a répondu et accepte le compte. */
  surIssue?: (erreur: ErreurNextcloud | null) => void
  silenceMaxMs?: number
  attenteRelectureMs?: number
  /** File commune du compte (3 requêtes à la fois au plus). Absente : pas de limite (début de connexion). */
  limiteur?: Limiteur
  /** `fond` : envois, téléchargements, vérifications ; ils laissent toujours une place aux demandes de Louis. */
  priorite?: Priorite
}

/** Un compte sur un serveur : ce à quoi une opération reste liée. */
export function cleCompte(c: Compte | null): string | null {
  return c && `${c.base}\n${c.uid}`
}

export class ClientNextcloud {
  readonly compte: Compte
  private readonly d: DependancesClient
  private readonly prefixe: string[]

  constructor(d: DependancesClient) {
    this.d = d
    this.compte = d.compte
    this.prefixe = [...new URL(d.compte.base).pathname.split('/').filter(Boolean).map(decodeURIComponent), 'remote.php', 'dav', 'files', d.compte.uid]
  }

  /** Même compte, même file, pour le travail de fond. */
  fond(): ClientNextcloud {
    return this.d.priorite === 'fond' ? this : new ClientNextcloud({ ...this.d, priorite: 'fond' })
  }

  /** Garde une place de la file pendant toute la requête, réponse lue comprise (le serveur reste occupé jusque-là). */
  private async enFile<T>(signal: AbortSignal | undefined, f: () => Promise<T>): Promise<T> {
    const rendre = await this.d.limiteur?.prendre(this.d.priorite ?? 'louis', signal)
    try {
      return await f()
    } finally {
      rendre?.()
    }
  }

  private async appel(r: Requete): Promise<Response> {
    try {
      const reponse = await appeler(this.d.recuperer, this.compte.base, this.compte, r)
      this.d.surIssue?.(null)
      return reponse
    } catch (e) {
      const erreur = versErreur(e)
      if (erreur.code !== 'annule') {
        const deConnexion = ['reconnexion', 'injoignable', 'certificat', 'redirection', 'maintenance'].includes(erreur.code)
        this.d.surIssue?.(deConnexion ? erreur : null)
      }
      throw erreur
    }
  }

  url(chemin: Chemin): string {
    const dossier = `${this.compte.base}/remote.php/dav/files/${encoderSegment(this.compte.uid)}`
    return chemin.length ? `${dossier}/${encoderChemin(chemin)}` : `${dossier}/`
  }

  private urlEnvoi(transfert: string, suite = ''): string {
    if (!/^cartable-[0-9a-f-]{36}$/.test(transfert)) throw new ErreurNextcloud('inconnue')
    return `${this.compte.base}/remote.php/dav/uploads/${encoderSegment(this.compte.uid)}/${transfert}${suite}`
  }

  /** Page du Nextcloud dans le navigateur. */
  urlNavigateur(fileId: string | null): string {
    return fileId && /^\d{1,20}$/.test(fileId) ? `${this.compte.base}/index.php/f/${fileId}` : `${this.compte.base}/index.php/apps/files/`
  }

  // ---------- Lecture ----------

  /** Adresse d'une réponse WebDAV → chemin dans le compte. Hors du compte : réponse refusée. */
  private cheminDe(href: string): string[] {
    try {
      const u = new URL(href, this.compte.base)
      if (u.origin !== new URL(this.compte.base).origin) throw new ErreurNextcloud('origine')
      const segments = u.pathname.split('/').filter(Boolean).map(decodeURIComponent)
      const chemin = segments.slice(this.prefixe.length)
      if (dansOuEgal(segments, this.prefixe) && chemin.every(segmentValide)) return chemin
    } catch {
      /* illisible : refusée ci-dessous */
    }
    throw new ErreurNextcloud('reponse')
  }

  private async propfind(chemin: Chemin, profondeur: 0 | 1, signal?: AbortSignal): Promise<Infos[]> {
    const texte = await this.enFile(signal, async () => {
      const r = await this.appel({
      methode: 'PROPFIND',
      url: this.url(chemin),
      attendus: [207],
      entetes: { Depth: String(profondeur), 'Content-Type': 'application/xml; charset=utf-8' },
      corps: CORPS_PROPFIND,
        signal,
        delaiMs: 2 * DELAI_MS
      })
      return lireTexte(r, TAILLE_MAX_XML, signal)
    })
    let reponses: ReponseDav[]
    try {
      reponses = lireMultistatus(texte)
    } catch {
      throw new ErreurNextcloud('reponse')
    }
    return reponses.map((x) => infosDe(this.cheminDe(x.href), x.proprietes))
  }

  /** Un seul élément. Lève `introuvable` s'il n'existe pas. */
  async infos(chemin: Chemin, signal?: AbortSignal): Promise<Infos> {
    const [seul, ...reste] = await this.propfind(chemin, 0, signal)
    if (!seul || reste.length || !memeChemin(seul.chemin, chemin)) throw new ErreurNextcloud('reponse')
    return seul
  }

  async infosOuNull(chemin: Chemin, signal?: AbortSignal): Promise<Infos | null> {
    try {
      return await this.infos(chemin, signal)
    } catch (e) {
      if (e instanceof ErreurNextcloud && e.statut === 404) return null
      throw e
    }
  }

  /** Un dossier et son contenu direct. Une réponse qui contient autre chose est refusée en entier. */
  async lister(chemin: Chemin, signal?: AbortSignal): Promise<{ dossier: Infos; enfants: Infos[] }> {
    const tous = await this.propfind(chemin, 1, signal)
    let dossier: Infos | null = null
    const enfants: Infos[] = []
    const vus = new Set<string>()
    for (const i of tous) {
      const cle = cleChemin(i.chemin)
      const direct = i.chemin.length === chemin.length + 1 && dansOuEgal(i.chemin, chemin)
      if (vus.has(cle) || (!direct && !memeChemin(i.chemin, chemin))) throw new ErreurNextcloud('reponse')
      vus.add(cle)
      if (direct) enfants.push(i)
      else dossier = i
    }
    if (!dossier?.dossier) throw new ErreurNextcloud('reponse')
    return { dossier, enfants }
  }

  /** Contenu d'un fichier, en flux. S'arrête si le serveur se tait trop longtemps ou si Louis annule. */
  async *telecharger(chemin: Chemin, signal?: AbortSignal): AsyncGenerator<Uint8Array, void, undefined> {
    // La place est gardée jusqu'au dernier octet ; le délai de silence ne court qu'une fois parti.
    const rendre = await this.d.limiteur?.prendre(this.d.priorite ?? 'louis', signal)
    const silence = new AbortController()
    const coupure = signal ? AbortSignal.any([signal, silence.signal]) : silence.signal
    const abandon = new Promise<never>((_, rejeter) => coupure.addEventListener('abort', () => rejeter(new Error('abandon')), { once: true }))
    abandon.catch(() => undefined)
    let minuterie: NodeJS.Timeout | undefined
    const armer = (): void => {
      clearTimeout(minuterie)
      minuterie = setTimeout(() => silence.abort(), this.d.silenceMaxMs ?? SILENCE_MAX_MS)
    }
    armer()
    let lecteur: ReadableStreamDefaultReader<Uint8Array> | undefined
    try {
      const r = await this.appel({ methode: 'GET', url: this.url(chemin), attendus: [200], signal: coupure, delaiMs: 0 })
      lecteur = r.body?.getReader()
      while (lecteur) {
        const { done, value } = await Promise.race([lecteur.read(), abandon])
        if (done) break
        armer()
        yield value
      }
    } catch (e) {
      // Une coupure pour silence n'est pas une annulation de Louis.
      const erreur = silence.signal.aborted && !signal?.aborted ? new ErreurNextcloud('injoignable') : erreurReseau(e, signal)
      if (erreur.code === 'injoignable') this.d.surIssue?.(erreur)
      throw erreur
    } finally {
      clearTimeout(minuterie)
      void lecteur?.cancel().catch(() => undefined)
      rendre?.()
    }
  }

  /** API OCS de Nextcloud (compte, capacités). */
  async ocs(chemin: 'cloud/user' | 'cloud/capabilities', signal?: AbortSignal): Promise<Record<string, unknown>> {
    const json = await this.enFile(signal, async () => {
      const r = await this.appel({
        methode: 'GET',
        url: `${this.compte.base}/ocs/v2.php/${chemin}?format=json`,
        attendus: [200],
        entetes: { 'OCS-APIRequest': 'true', Accept: 'application/json' },
        signal
      })
      return lireJson(r, signal)
    })
    const donnees = ((json) as { ocs?: { data?: unknown } } | null)?.ocs?.data
    if (!donnees || typeof donnees !== 'object') throw new ErreurNextcloud('reponse')
    return donnees as Record<string, unknown>
  }

  /** Recherche unifiée de Nextcloud (fournisseur « files ») : chemins des fichiers trouvés (8 au plus). */
  async chercher(terme: string, signal?: AbortSignal): Promise<string[]> {
    const json = await this.enFile(signal, async () => {
      const r = await this.appel({
        methode: 'GET',
        url: `${this.compte.base}/ocs/v2.php/search/providers/files/search?${new URLSearchParams({ term: terme, limit: '8', format: 'json' })}`,
        attendus: [200],
        entetes: { 'OCS-APIRequest': 'true', Accept: 'application/json' },
        signal
      })
      return lireJson(r, signal)
    })
    const entrees = ((json as { ocs?: { data?: { entries?: unknown } } } | null)?.ocs?.data?.entries ?? []) as Array<{ attributes?: { path?: unknown } }>
    return (Array.isArray(entrees) ? entrees : []).map((e) => e?.attributes?.path).filter((p): p is string => typeof p === 'string' && p.startsWith('/')).slice(0, 8)
  }

  /** Version du Nextcloud, corbeille (`files.undelete`) et versions (`files.versioning`) : faux dans le doute. */
  async capacites(signal?: AbortSignal): Promise<{ version: string | null } & Filets> {
    const d = await this.ocs('cloud/capabilities', signal)
    const version = (d.version as { string?: unknown } | undefined)?.string
    const fichiers = (d.capabilities as { files?: { undelete?: unknown; versioning?: unknown } } | undefined)?.files
    return { version: typeof version === 'string' ? version.slice(0, 40) : null, corbeille: fichiers?.undelete === true, versions: fichiers?.versioning === true }
  }

  // ---------- Modifications (chacune demandée par Louis) ----------

  async creerDossier(chemin: Chemin, signal?: AbortSignal): Promise<void> {
    exigerPasRacine(chemin)
    try {
      await this.sansCorps({ methode: 'MKCOL', url: this.url(chemin), attendus: [201], signal })
    } catch (e) {
      // 405 : il existe déjà quelque chose à ce nom.
      if (e instanceof ErreurNextcloud && e.statut === 405) throw new ErreurNextcloud('conflit', { statut: 405 })
      throw nomRefuse(e)
    }
  }

  /** Vérifie que l'élément est toujours celui que Louis a vu. Sans version connue : refus. */
  async exigerInchange(vu: { chemin: Chemin; dossier: boolean; etag: string | null }): Promise<Infos> {
    exigerPasRacine(vu.chemin)
    const actuel = await this.infos(vu.chemin)
    if (!vu.etag || actuel.etag !== vu.etag || actuel.dossier !== vu.dossier) throw new ErreurNextcloud('modifie')
    return actuel
  }

  /**
   * `If-Match` : la version exacte pour un fichier. Nextcloud ne sait pas comparer la version d'un DOSSIER (il refuserait
   * toujours) : on exige seulement qu'il existe, sa version ayant été relue juste avant par `exigerInchange`.
   */
  private garde(vu: { dossier: boolean; etag: string | null }): string {
    return vu.dossier ? '*' : (vu.etag as string)
  }

  /** Déplace sans jamais écraser (« Remplacer » : voir remplacement.ts). */
  async deplacer(vu: { chemin: Chemin; dossier: boolean; etag: string | null }, vers: Chemin): Promise<void> {
    exigerPasRacine(vers)
    if (dansOuEgal(vers, vu.chemin)) throw new ErreurNextcloud('interdit', { titre: 'Un dossier ne peut pas aller dans lui-même', detail: 'Rien n’a été modifié.' })
    await this.exigerInchange(vu)
    try {
      await this.sansCorps({
        methode: 'MOVE',
        url: this.url(vu.chemin),
        attendus: [201, 204],
        entetes: { Destination: this.url(vers), 'If-Match': this.garde(vu), Overwrite: 'F' },
        delaiMs: DELAI_ENVOI_MS
      })
    } catch (e) {
      // 412 : destination prise, ou élément changé. On regarde lequel des deux (lecture seule).
      if (e instanceof ErreurNextcloud && e.statut === 412 && (await this.infosOuNull(vers))) {
        throw new ErreurNextcloud('conflit', { statut: 412 })
      }
      throw nomRefuse(e)
    }
  }

  /** Action au résultat incertain : un court instant pour que le serveur la finisse, avant de relire. */
  async laisserFinir(e: ErreurNextcloud): Promise<void> {
    if (incertaine(e)) await new Promise((suite) => setTimeout(suite, this.d.attenteRelectureMs ?? ATTENTE_RELECTURE_MS))
  }

  async supprimer(vu: { chemin: Chemin; dossier: boolean; etag: string | null }): Promise<void> {
    await this.exigerInchange(vu)
    await this.sansCorps({
      methode: 'DELETE',
      url: this.url(vu.chemin),
      attendus: [204],
      entetes: { 'If-Match': this.garde(vu) },
      delaiMs: DELAI_ENVOI_MS
    })
  }

  /** Envoi en une fois (petit fichier). 412 : nom pris, ou version changée (`modifie`). */
  async envoyer(chemin: Chemin, octets: Uint8Array, mode: ModeEcriture, modifieS: number, signal?: AbortSignal): Promise<void> {
    exigerPasRacine(chemin)
    await this.sansCorps({
      methode: 'PUT',
      url: this.url(chemin),
      attendus: mode.type === 'nouveau' ? [201] : [200, 204],
      entetes: {
        'Content-Type': 'application/octet-stream',
        ...dater(modifieS),
        ...(mode.type === 'nouveau' ? { 'If-None-Match': '*' } : { 'If-Match': mode.etag })
      },
      corps: octets,
      signal,
      delaiMs: DELAI_ENVOI_MS
    }).catch((e: unknown) => {
      throw nomRefuse(e)
    })
  }

  // ---------- Envoi par morceaux ----------

  async ouvrirTransfert(transfert: string, vers: Chemin, signal?: AbortSignal): Promise<void> {
    await this.sansCorps({ methode: 'MKCOL', url: this.urlEnvoi(transfert), attendus: [201], entetes: { Destination: this.url(vers) }, signal }).catch((e: unknown) => {
      throw nomRefuse(e)
    })
  }

  async envoyerMorceau(transfert: string, numero: number, octets: Uint8Array, vers: Chemin, total: number, signal?: AbortSignal): Promise<void> {
    await this.sansCorps({
      methode: 'PUT',
      url: this.urlEnvoi(transfert, `/${String(numero).padStart(5, '0')}`),
      attendus: [201, 204],
      entetes: { 'Content-Type': 'application/octet-stream', Destination: this.url(vers), 'OC-Total-Length': String(total) },
      corps: octets,
      signal,
      delaiMs: DELAI_ENVOI_MS
    })
  }

  /**
   * Réunit les morceaux à leur place définitive : c'est seulement ici que le fichier apparaît dans le Nextcloud. Toujours sur une
   * place libre (`Overwrite: F`). Essayé sur le vrai serveur : `If-Match` et `If-None-Match` y portent sur la SOURCE (`.file`), pas
   * sur la destination ; un `If-Match` égal à l'étiquette de `.file` écraserait la cible. Aucun des deux n'est donc envoyé, et
   * « Remplacer » passe par la mise de côté (remplacement.ts). Après un refus, le dossier d'envoi reste : à effacer.
   */
  async assembler(transfert: string, vers: Chemin, total: number, modifieS: number, signal?: AbortSignal): Promise<void> {
    exigerPasRacine(vers)
    await this.sansCorps({
      methode: 'MOVE',
      url: this.urlEnvoi(transfert, '/.file'),
      attendus: [201, 204],
      entetes: {
        Destination: this.url(vers),
        'OC-Total-Length': String(total),
        ...dater(modifieS),
        Overwrite: 'F'
      },
      signal,
      delaiMs: DELAI_ASSEMBLAGE_MS
    }).catch((e: unknown) => {
      throw nomRefuse(e)
    })
  }

  /** Efface un dossier d'envoi temporaire créé par Cartable (jamais un fichier de Louis). Déjà absent : réussi. */
  async effacerTransfert(transfert: string): Promise<void> {
    await this.sansCorps({ methode: 'DELETE', url: this.urlEnvoi(transfert), attendus: [204, 404] })
  }

  /** Révoque le mot de passe d'application de Cartable. */
  async revoquer(): Promise<void> {
    await this.sansCorps({
      methode: 'DELETE',
      url: `${this.compte.base}/ocs/v2.php/core/apppassword`,
      attendus: [200],
      entetes: { 'OCS-APIRequest': 'true' },
      delaiMs: 10_000
    })
  }

  private async sansCorps(r: Requete): Promise<void> {
    await this.enFile(r.signal, async () => {
      const reponse = await this.appel(r)
      await reponse.body?.cancel().catch(() => undefined)
    })
  }
}

/** Date d'origine du fichier. Nextcloud refuse une date trop ancienne APRÈS avoir écrit le fichier : elle n'est alors pas envoyée. */
export function dateAcceptee(modifieS: number): boolean {
  return modifieS > 86_400
}
function dater(modifieS: number): Record<string, string> {
  return dateAcceptee(modifieS) ? { 'X-OC-MTime': String(modifieS) } : {}
}

function exigerPasRacine(chemin: Chemin): void {
  if (chemin.length === 0) throw new ErreurNextcloud('interdit', { titre: 'La racine du compte ne peut pas être modifiée', detail: 'Rien n’a été modifié.' })
}
