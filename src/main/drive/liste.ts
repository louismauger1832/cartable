/**
 * Explorateur Drive : construction des requêtes `files.list` et analyse des réponses (logique pure, testée).
 * Lecture seule (portée drive.readonly). Aucun identifiant n'est inséré dans une requête sans être validé.
 */
import type { DemandeListe, EspaceDrive, FichierDrive, TypeFichier } from '../../shared/drive'
import { API_DRIVE, MIME_DOSSIER, MIME_EXPORTABLES, MIME_PDF, MIME_RACCOURCI, idDriveValide } from './telechargement'

/** Taille d'une page `files.list` et nombre de pages au plus (1 000 éléments par dossier). */
export const TAILLE_PAGE = 200
export const PAGES_MAX = 5
/** Récents et recherche : une seule page, plus courte. */
export const TAILLE_RECENTS = 50
export const TAILLE_RECHERCHE = 100
export const LONGUEUR_RECHERCHE_MAX = 200

const CHAMPS_LISTE =
  'nextPageToken,files(id,name,mimeType,modifiedTime,viewedByMeTime,size,owners(displayName),' +
  'capabilities(canDownload),shortcutDetails(targetId,targetMimeType))'

/** Famille d'un type MIME Drive (icône et libellé). */
export function typeDeMime(mime: string): TypeFichier {
  if (mime === MIME_DOSSIER) return 'dossier'
  if (mime === MIME_PDF) return 'pdf'
  if (mime === MIME_RACCOURCI) return 'raccourci'
  switch (mime) {
    case 'application/vnd.google-apps.document':
    case 'application/msword':
    case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
    case 'application/vnd.oasis.opendocument.text':
    case 'application/rtf':
      return 'document'
    case 'application/vnd.google-apps.spreadsheet':
    case 'application/vnd.ms-excel':
    case 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':
    case 'application/vnd.oasis.opendocument.spreadsheet':
    case 'text/csv':
      return 'tableur'
    case 'application/vnd.google-apps.presentation':
    case 'application/vnd.ms-powerpoint':
    case 'application/vnd.openxmlformats-officedocument.presentationml.presentation':
    case 'application/vnd.oasis.opendocument.presentation':
      return 'presentation'
    case 'application/vnd.google-apps.drawing':
      return 'dessin'
    case 'application/vnd.google-apps.form':
      return 'formulaire'
    case 'application/zip':
    case 'application/x-zip-compressed':
    case 'application/x-7z-compressed':
    case 'application/x-rar-compressed':
    case 'application/vnd.rar':
    case 'application/gzip':
      return 'archive'
  }
  if (mime.startsWith('image/') || mime === 'application/vnd.google-apps.photo') return 'image'
  if (mime.startsWith('video/') || mime === 'application/vnd.google-apps.video') return 'video'
  if (mime.startsWith('audio/') || mime === 'application/vnd.google-apps.audio') return 'audio'
  if (mime.startsWith('text/')) return 'texte'
  return 'autre'
}

/** Texte de recherche → littéral de requête Drive : `\` et `'` échappés, espaces réduits, longueur bornée. */
export function echapperRecherche(texte: string): string {
  return texte
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, LONGUEUR_RECHERCHE_MAX)
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
}

/** Demande validée (sinon null) : espace connu, dossier = identifiant Drive valide ou null, recherche bornée. */
export function demandeValide(brut: unknown): DemandeListe | null {
  if (!brut || typeof brut !== 'object') return null
  const o = brut as Record<string, unknown>
  const espace = o.espace
  if (espace !== 'mon-drive' && espace !== 'partages' && espace !== 'recents') return null
  const dossier = o.dossier === null || o.dossier === undefined ? null : o.dossier
  if (dossier !== null && !idDriveValide(dossier)) return null
  const recherche = typeof o.recherche === 'string' ? o.recherche.replace(/\s+/g, ' ').trim().slice(0, LONGUEUR_RECHERCHE_MAX) : ''
  return { espace, dossier, recherche }
}

export interface PlanListe {
  q: string
  orderBy: string
  taillePage: number
  pagesMax: number
}

/** Quelle requête `files.list` pour une demande. */
export function planListe(d: DemandeListe): PlanListe {
  const nonSupprime = 'trashed = false'
  if (d.recherche) {
    return { q: `name contains '${echapperRecherche(d.recherche)}' and ${nonSupprime}`, orderBy: 'recency desc', taillePage: TAILLE_RECHERCHE, pagesMax: 1 }
  }
  if (d.dossier) {
    return { q: `'${d.dossier}' in parents and ${nonSupprime}`, orderBy: 'folder,name_natural', taillePage: TAILLE_PAGE, pagesMax: PAGES_MAX }
  }
  switch (d.espace) {
    case 'mon-drive':
      return { q: `'root' in parents and ${nonSupprime}`, orderBy: 'folder,name_natural', taillePage: TAILLE_PAGE, pagesMax: PAGES_MAX }
    case 'partages':
      return { q: `sharedWithMe = true and ${nonSupprime}`, orderBy: 'sharedWithMeTime desc', taillePage: TAILLE_PAGE, pagesMax: PAGES_MAX }
    case 'recents':
      // Fichiers que TU as ouverts (comme Drive → Récents), pas ceux que d'autres viennent de modifier.
      return {
        q: `viewedByMeTime > '1970-01-01T00:00:00' and mimeType != '${MIME_DOSSIER}' and ${nonSupprime}`,
        orderBy: 'viewedByMeTime desc',
        taillePage: TAILLE_RECENTS,
        pagesMax: 1
      }
  }
}

export function urlListe(plan: PlanListe, jetonPage: string | null): string {
  const p = new URLSearchParams({
    q: plan.q,
    orderBy: plan.orderBy,
    pageSize: String(plan.taillePage),
    fields: CHAMPS_LISTE,
    spaces: 'drive',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true'
  })
  if (jetonPage) p.set('pageToken', jetonPage)
  return `${API_DRIVE}/files?${p.toString()}`
}

const texte = (v: unknown): string | null => (typeof v === 'string' && v ? v : null)

function dateIso(v: unknown): string | null {
  const t = texte(v)
  return t && Number.isFinite(Date.parse(t)) ? t : null
}

/** Un élément de `files[]` → FichierDrive (null si inutilisable). */
export function analyserFichier(brut: unknown, espace: EspaceDrive): FichierDrive | null {
  if (!brut || typeof brut !== 'object') return null
  const o = brut as Record<string, unknown>
  const id = o.id
  const mimeType = texte(o.mimeType)
  if (!idDriveValide(id) || !mimeType) return null
  const taille = Number(texte(o.size) ?? NaN)
  const proprietaires = Array.isArray(o.owners) ? o.owners : []
  const premier = proprietaires[0] && typeof proprietaires[0] === 'object' ? (proprietaires[0] as Record<string, unknown>) : null
  const capacites = o.capabilities && typeof o.capabilities === 'object' ? (o.capabilities as Record<string, unknown>) : {}
  const rac = o.shortcutDetails && typeof o.shortcutDetails === 'object' ? (o.shortcutDetails as Record<string, unknown>) : null
  const cible = rac ? texte(rac.targetId) : null
  const mimeCible = rac ? (texte(rac.targetMimeType) ?? '') : ''
  const telechargeable = capacites.canDownload !== false
  const lisibleMime = (m: string): boolean => m === MIME_PDF || MIME_EXPORTABLES.has(m)
  const type = typeDeMime(mimeType)
  return {
    id,
    nom: texte(o.name)?.trim() || 'Sans titre',
    mimeType,
    // Raccourci : l'icône suit la cible (un raccourci vers un PDF ressemble à un PDF).
    type: type === 'raccourci' && mimeCible ? typeDeMime(mimeCible) : type,
    date: espace === 'recents' ? (dateIso(o.viewedByMeTime) ?? dateIso(o.modifiedTime)) : dateIso(o.modifiedTime),
    taille: Number.isFinite(taille) && taille >= 0 ? taille : null,
    proprietaire: premier ? texte(premier.displayName) : null,
    lisible: telechargeable && (lisibleMime(mimeType) || (type === 'raccourci' && lisibleMime(mimeCible))),
    dossierCible: type === 'raccourci' && mimeCible === MIME_DOSSIER && idDriveValide(cible) ? cible : null
  }
}

/** Une page de réponse `files.list` → fichiers valides et jeton de la page suivante. */
export function analyserPageListe(brut: unknown, espace: EspaceDrive): { fichiers: FichierDrive[]; suivant: string | null } {
  if (!brut || typeof brut !== 'object') return { fichiers: [], suivant: null }
  const o = brut as Record<string, unknown>
  const fichiers: FichierDrive[] = []
  if (Array.isArray(o.files)) {
    for (const f of o.files) {
      const a = analyserFichier(f, espace)
      if (a) fichiers.push(a)
    }
  }
  return { fichiers, suivant: texte(o.nextPageToken) }
}

/** Clé de cache d'une demande (la recherche n'est pas mise en cache). */
export function cleDemande(d: DemandeListe): string | null {
  if (d.recherche) return null
  return d.dossier ? `${d.espace}:${d.dossier}` : d.espace
}
