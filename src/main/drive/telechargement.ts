/**
 * Ouverture d'un fichier Drive dans le lecteur PDF (logique sans Electron, testée par vitest) :
 *   - PDF → `files/{id}?alt=media`, lu en flux borné (TAILLE_MAX_PDF) ;
 *   - Google Docs / Sheets / Slides / Dessins → `files/{id}/export?mimeType=application/pdf` (même lecture bornée) ;
 *   - tout le reste (et un fichier dont le téléchargement est bloqué par son propriétaire) → 'pas-pdf'.
 * La requête est injectée (`requeteGoogle` en vrai, une fausse dans les tests) : le jeton ne passe jamais ici.
 */
import type { OptionsRequete } from '../connecteurs/google/requete'
import { PdfTropGros, TAILLE_MAX_PDF, lireFluxBorne, tailleAnnonceeTropGrosse } from '../google/flux'
import { nettoyerNomFichier } from '../google/liens'

export type Requete = (url: string, options?: OptionsRequete) => Promise<Response>

export const API_DRIVE = 'https://www.googleapis.com/drive/v3'
export const MIME_PDF = 'application/pdf'
export const MIME_DOSSIER = 'application/vnd.google-apps.folder'
export const MIME_RACCOURCI = 'application/vnd.google-apps.shortcut'

/** Types Google exportables en PDF par `files.export`. */
export const MIME_EXPORTABLES: ReadonlySet<string> = new Set([
  'application/vnd.google-apps.document',
  'application/vnd.google-apps.spreadsheet',
  'application/vnd.google-apps.presentation',
  'application/vnd.google-apps.drawing'
])

/** Délai d'un téléchargement (150 Mo sur le réseau du lycée) : plus long que les 20 s des appels JSON. */
export const DELAI_TELECHARGEMENT_MS = 180_000

export type ChoixOuverture = 'media' | 'export' | 'raccourci' | 'pas-pdf'

/** Comment ouvrir un fichier dans le lecteur, d'après son type MIME Drive. */
export function choisirOuverture(mimeType: string): ChoixOuverture {
  if (mimeType === MIME_PDF) return 'media'
  if (MIME_EXPORTABLES.has(mimeType)) return 'export'
  if (mimeType === MIME_RACCOURCI) return 'raccourci'
  return 'pas-pdf'
}

/** Identifiant Drive opaque : lettres, chiffres, `-` et `_` (jamais de `/`, `?`, `..`). */
export function idDriveValide(id: unknown): id is string {
  return typeof id === 'string' && /^[A-Za-z0-9_-]{1,200}$/.test(id)
}

const CHAMPS_FICHIER = 'id,name,mimeType,size,webViewLink,capabilities(canDownload),shortcutDetails(targetId,targetMimeType)'

export function urlMetadonnees(id: string): string {
  return `${API_DRIVE}/files/${encodeURIComponent(id)}?fields=${encodeURIComponent(CHAMPS_FICHIER)}&supportsAllDrives=true`
}

export function urlMedia(id: string): string {
  return `${API_DRIVE}/files/${encodeURIComponent(id)}?alt=media&supportsAllDrives=true`
}

export function urlExport(id: string): string {
  return `${API_DRIVE}/files/${encodeURIComponent(id)}/export?mimeType=${encodeURIComponent(MIME_PDF)}`
}

export interface MetaOuverture {
  id: string
  nom: string
  mimeType: string
  taille: number | null
  lien: string | null
  telechargeable: boolean
  raccourci: { cible: string; mimeType: string } | null
}

const texte = (v: unknown): string | null => (typeof v === 'string' ? v : null)

/** Lien « Ouvrir dans le navigateur » : seulement une adresse https de Google. */
export function lienGoogleSur(brut: unknown): string | null {
  if (typeof brut !== 'string') return null
  try {
    const u = new URL(brut)
    const hote = u.hostname
    const google = hote === 'google.com' || hote.endsWith('.google.com')
    return u.protocol === 'https:' && google && !u.username && !u.password ? u.toString() : null
  } catch {
    return null
  }
}

/** Réponse `files.get` → métadonnées utiles (null si illisible). */
export function analyserMetadonnees(brut: unknown): MetaOuverture | null {
  if (!brut || typeof brut !== 'object') return null
  const o = brut as Record<string, unknown>
  const id = texte(o.id)
  const mimeType = texte(o.mimeType)
  if (!idDriveValide(id) || !mimeType) return null
  const taille = Number(texte(o.size) ?? NaN)
  const capacites = o.capabilities && typeof o.capabilities === 'object' ? (o.capabilities as Record<string, unknown>) : {}
  const rac = o.shortcutDetails && typeof o.shortcutDetails === 'object' ? (o.shortcutDetails as Record<string, unknown>) : null
  const cible = rac ? texte(rac.targetId) : null
  return {
    id,
    nom: texte(o.name)?.trim() || 'Document',
    mimeType,
    taille: Number.isFinite(taille) && taille >= 0 ? taille : null,
    lien: lienGoogleSur(o.webViewLink),
    telechargeable: capacites.canDownload !== false,
    raccourci: cible && idDriveValide(cible) ? { cible, mimeType: texte(rac?.targetMimeType) ?? '' } : null
  }
}

/** Nom du PDF dans le lecteur : nettoyé, avec l'extension .pdf (un Docs exporté « Cours » → « Cours.pdf »). */
export function nomPdf(nom: string): string {
  const propre = nettoyerNomFichier(nom) ?? 'Document'
  return /\.pdf$/i.test(propre) ? propre : `${propre}.pdf`
}

export interface FichierDriveLu {
  octets: Uint8Array
  nom: string
  /** Adresse Drive du fichier (« Ouvrir dans le navigateur »). */
  source: string
  /** Identifiant réel (cible d'un raccourci le cas échéant) : clé de surlignage `drive:<id>`. */
  id: string
}

/**
 * Lit un corps de réponse en mémoire en refusant tout dépassement de `max` : Content-Length trop gros → abandon
 * immédiat ; sinon lecture en flux arrêtée dès le dépassement (même sans Content-Length).
 */
export async function lireReponseBornee(r: Response, max: number, abandonner: () => void): Promise<Uint8Array> {
  if (!r.body) return new Uint8Array(0)
  if (tailleAnnonceeTropGrosse(r.headers.get('content-length'), max)) {
    abandonner()
    await r.body.cancel().catch(() => undefined)
    throw new PdfTropGros()
  }
  return lireFluxBorne(r.body, max, abandonner)
}

async function telechargerBorne(requete: Requete, url: string, max: number): Promise<Uint8Array> {
  const abandon = new AbortController()
  const r = await requete(url, {
    headers: { Accept: '*/*' },
    signal: abandon.signal,
    delaiMs: DELAI_TELECHARGEMENT_MS
  })
  return lireReponseBornee(r, max, () => abandon.abort())
}

/**
 * Télécharge (PDF) ou exporte (Docs/Sheets/Slides) un fichier Drive, borné à `max` octets.
 * Renvoie 'pas-pdf' pour un type non lisible par le lecteur ou un fichier dont le téléchargement est bloqué.
 * Lève PdfTropGros (taille), ErreurGoogle (API), Error('identifiant Drive invalide').
 * Ne vérifie PAS `%PDF-` : `ouvrirPdfOctets` s'en charge.
 */
export async function telechargerFichierDrive(id: string, requete: Requete, max = TAILLE_MAX_PDF): Promise<FichierDriveLu | 'pas-pdf'> {
  if (!idDriveValide(id)) throw new Error('identifiant Drive invalide')
  let meta = await lireMeta(requete, id)
  // Raccourci : on suit la cible une seule fois (jamais de boucle).
  if (choisirOuverture(meta.mimeType) === 'raccourci') {
    if (!meta.raccourci) return 'pas-pdf'
    meta = await lireMeta(requete, meta.raccourci.cible)
  }
  const choix = choisirOuverture(meta.mimeType)
  if (choix === 'pas-pdf' || choix === 'raccourci' || !meta.telechargeable) return 'pas-pdf'
  if (choix === 'media' && meta.taille !== null && meta.taille > max) throw new PdfTropGros()
  const octets = await telechargerBorne(requete, choix === 'media' ? urlMedia(meta.id) : urlExport(meta.id), max)
  return {
    octets,
    nom: nomPdf(meta.nom),
    source: meta.lien ?? `https://drive.google.com/file/d/${encodeURIComponent(meta.id)}/view`,
    id: meta.id
  }
}

async function lireMeta(requete: Requete, id: string): Promise<MetaOuverture> {
  const r = await requete(urlMetadonnees(id))
  let json: unknown = null
  try {
    json = await r.json()
  } catch {
    /* illisible : traité ci-dessous */
  }
  const meta = analyserMetadonnees(json)
  if (!meta) throw new Error('métadonnées Drive illisibles')
  return meta
}
