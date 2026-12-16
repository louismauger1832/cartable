/**
 * Captures de zone du lecteur PDF (P1) : partagé entre le principal, le preload et le rendu.
 * Une capture = une image PNG gardée EN MÉMOIRE dans le principal sous un identifiant opaque, affichée dans sa propre
 * fenêtre flottante. Rien n'est écrit sur le disque, sauf « Enregistrer » demandé par Louis.
 * Logique pure (validation, bornes, titres, noms de fichier, placement des fenêtres) testée par vitest.
 */

export const CANAUX_CAPTURES = {
  /** Fenêtre principale → principal : nouvelle capture (ouvre sa fenêtre). */
  creer: 'captures:creer',
  /** Fenêtre de capture → principal : son image (seulement la sienne). */
  image: 'captures:image',
  copier: 'captures:copier',
  enregistrer: 'captures:enregistrer',
  fermer: 'captures:fermer',
  epingler: 'captures:epingler',
  tailleOrigine: 'captures:taille-origine'
} as const

/** Argument passé au preload des fenêtres de capture (webPreferences.additionalArguments) : API restreinte. */
export const ARGUMENT_FENETRE_CAPTURE = '--cartable-fenetre=capture'

// ------------------------------------------------------------------------------------------------ Bornes

/** Côté maximal de l'image (pixels) : limite sûre des canvas de Chromium. */
export const MAX_COTE_CAPTURE = 8192
/** Pixels maximum d'une capture (16,7 millions, comme les pages du lecteur). */
export const MAX_PIXELS_CAPTURE = 16_777_216
/** Taille maximale du PNG reçu (une image de 16,7 Mpx compresse bien en dessous). */
export const MAX_OCTETS_CAPTURE = 64 * 1024 * 1024
/** Fenêtres de capture ouvertes en même temps au plus. */
export const MAX_CAPTURES = 24
/** Taille minimale d'une fenêtre de capture (DIP). */
export const COTE_MIN_FENETRE = 120
/** La fenêtre ne dépasse pas cette part de la zone de travail de l'écran à l'ouverture. */
export const PART_ECRAN_MAX = 0.8
/** Décalage entre deux fenêtres en cascade (DIP), et nombre de pas avant de revenir au départ. */
export const PAS_CASCADE = 28
export const PAS_CASCADE_MAX = 8

// ------------------------------------------------------------------------------------------------ Types

export interface RectEcran {
  x: number
  y: number
  width: number
  height: number
}

export interface Taille {
  width: number
  height: number
}

/** Demande envoyée par la fenêtre principale à la fin d'une capture. */
export interface DemandeCapture {
  /** Image PNG (rendue par pdf.js à pleine résolution). */
  png: Uint8Array
  /** Taille de l'image en pixels. */
  largeur: number
  hauteur: number
  /** Taille de la zone telle qu'elle était à l'écran (px CSS) : « taille d'origine » de la fenêtre. */
  largeurCss: number
  hauteurCss: number
  nomPdf: string
  /** Page capturée (à partir de 1). */
  page: number
  /** La capture vient d'un PDF Google (Cours, Gmail, Drive) : effacée à la déconnexion de Google. */
  google: boolean
  /** Rectangle du lecteur dans la fenêtre principale (px CSS) : les fenêtres s'ouvrent en cascade près de lui. */
  lecteur: RectEcran
}

export type ResultatCapture = { ok: true; id: string } | { ok: false; message: string }

/** Ce que la fenêtre de capture reçoit (son image seulement). */
export interface ImageCapture {
  png: Uint8Array
  largeur: number
  hauteur: number
  titre: string
  epinglee: boolean
}

export type ResultatEnregistrement = 'enregistre' | 'annule' | 'erreur'

/** Fenêtre principale : `window.cartable.captures`. */
export interface ApiCaptures {
  creer(demande: DemandeCapture): Promise<ResultatCapture>
}

/** Fenêtre de capture : `window.cartableCapture` (seule API exposée dans ces fenêtres). */
export interface ApiFenetreCapture {
  /** Identifiant de la capture de cette fenêtre (lu dans l'adresse, « #capture=<id> »). */
  image(id: string): Promise<ImageCapture | null>
  copier(id: string): Promise<boolean>
  enregistrer(id: string): Promise<ResultatEnregistrement>
  fermer(id: string): void
  /** Toujours au premier plan ou non ; renvoie l'état obtenu. */
  epingler(id: string, actif: boolean): Promise<boolean>
  /** Remet la fenêtre à la taille de la zone capturée. */
  tailleOrigine(id: string): void
}

// ------------------------------------------------------------------------------------------------ Identifiants

const MOTIF_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

/** Identifiant opaque d'une capture : UUID v4 (crypto.randomUUID), jamais un chemin. */
export function estIdCapture(v: unknown): v is string {
  return typeof v === 'string' && MOTIF_ID.test(v)
}

/** Identifiant lu dans l'adresse d'une fenêtre de capture (« #capture=<id> »), ou null. */
export function idDepuisHash(hash: string): string | null {
  const id = new URLSearchParams(hash.replace(/^#/, '')).get('capture')
  return estIdCapture(id) ? id : null
}

// ------------------------------------------------------------------------------------------------ Validation

const SIGNATURE_PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

/** Largeur et hauteur lues dans l'en-tête IHDR d'un PNG, ou null si ce n'est pas un PNG. */
export function dimensionsPng(o: Uint8Array): Taille | null {
  if (o.byteLength < 24) return null
  for (let i = 0; i < 8; i++) if (o[i] !== SIGNATURE_PNG[i]) return null
  // Premier bloc : longueur (4 octets) puis « IHDR ».
  if (o[12] !== 0x49 || o[13] !== 0x48 || o[14] !== 0x44 || o[15] !== 0x52) return null
  const lire = (k: number): number => ((o[k] << 24) >>> 0) + (o[k + 1] << 16) + (o[k + 2] << 8) + o[k + 3]
  return { width: lire(16), height: lire(20) }
}

/** Dimensions d'image acceptées (entiers, bornés en côté et en nombre de pixels). */
export function dimensionsValides(largeur: unknown, hauteur: unknown): boolean {
  return (
    Number.isInteger(largeur) &&
    Number.isInteger(hauteur) &&
    (largeur as number) >= 1 &&
    (hauteur as number) >= 1 &&
    (largeur as number) <= MAX_COTE_CAPTURE &&
    (hauteur as number) <= MAX_COTE_CAPTURE &&
    (largeur as number) * (hauteur as number) <= MAX_PIXELS_CAPTURE
  )
}

function nombreFini(v: unknown, min: number, max: number): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max
}

function rectValide(v: unknown): v is RectEcran {
  if (!v || typeof v !== 'object') return false
  const r = v as Record<string, unknown>
  return nombreFini(r.x, -1e5, 1e5) && nombreFini(r.y, -1e5, 1e5) && nombreFini(r.width, 0, 1e5) && nombreFini(r.height, 0, 1e5)
}

/**
 * Demande reçue du rendu, vérifiée champ par champ : PNG réel dont l'en-tête correspond aux dimensions annoncées,
 * tailles bornées, textes courts. Renvoie une copie propre, ou null.
 */
export function validerDemande(brut: unknown): DemandeCapture | null {
  if (!brut || typeof brut !== 'object') return null
  const d = brut as Record<string, unknown>
  if (!(d.png instanceof Uint8Array) || d.png.byteLength === 0 || d.png.byteLength > MAX_OCTETS_CAPTURE) return null
  if (!dimensionsValides(d.largeur, d.hauteur)) return null
  const entete = dimensionsPng(d.png)
  if (!entete || entete.width !== d.largeur || entete.height !== d.hauteur) return null
  if (!nombreFini(d.largeurCss, 1, 1e5) || !nombreFini(d.hauteurCss, 1, 1e5)) return null
  if (typeof d.nomPdf !== 'string' || !Number.isInteger(d.page) || (d.page as number) < 1 || (d.page as number) > 1e6) return null
  if (typeof d.google !== 'boolean' || !rectValide(d.lecteur)) return null
  return {
    png: d.png,
    largeur: d.largeur as number,
    hauteur: d.hauteur as number,
    largeurCss: d.largeurCss,
    hauteurCss: d.hauteurCss,
    nomPdf: d.nomPdf.slice(0, 300),
    page: d.page as number,
    google: d.google,
    lecteur: { x: d.lecteur.x, y: d.lecteur.y, width: d.lecteur.width, height: d.lecteur.height }
  }
}

// ------------------------------------------------------------------------------------------------ Titres et noms

/** Nom du PDF lisible : caractères de contrôle retirés, espaces réduits, « Document » par défaut. */
function nomPropre(nom: string): string {
  const n = nom.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim()
  return n || 'Document.pdf'
}

/** Titre de la fenêtre : nom du PDF + page. */
export function titreCapture(nomPdf: string, page: number): string {
  return `${nomPropre(nomPdf)} · page ${page}`
}

const RESERVES_WINDOWS = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i

/** Nom de fichier proposé par « Enregistrer sous » : « <nom du PDF> - page N.png », sûr pour Windows. */
export function nomFichierCapture(nomPdf: string, page: number): string {
  let base = nomPropre(nomPdf)
    .replace(/\.pdf$/i, '')
    .replace(/[<>:"/\\|?*]/g, '_')
    .replace(/[. ]+$/g, '')
    .trim()
  if (!base || RESERVES_WINDOWS.test(base)) base = `Capture${base ? `_${base}` : ''}`
  if (base.length > 120) base = base.slice(0, 120).trim()
  return `${base} - page ${page}.png`
}

/** Force l'extension .png sur un chemin choisi dans « Enregistrer sous ». */
export function avecExtensionPng(chemin: string): string {
  return /\.png$/i.test(chemin) ? chemin : `${chemin}.png`
}

// ------------------------------------------------------------------------------------------------ Fenêtres

/** Taille minimale de la fenêtre pour un rapport largeur/hauteur donné (aucun côté sous COTE_MIN_FENETRE). */
export function tailleMinimale(rapport: number): Taille {
  const r = Number.isFinite(rapport) && rapport > 0 ? rapport : 1
  return r >= 1
    ? { width: Math.round(COTE_MIN_FENETRE * r), height: COTE_MIN_FENETRE }
    : { width: COTE_MIN_FENETRE, height: Math.round(COTE_MIN_FENETRE / r) }
}

/**
 * Taille de la fenêtre à l'ouverture (et au double clic) : celle de la zone à l'écran, proportions gardées, réduite
 * pour tenir dans PART_ECRAN_MAX de la zone de travail, agrandie jusqu'à la taille minimale si la zone est minuscule.
 */
export function tailleInitiale(largeurCss: number, hauteurCss: number, zoneTravail: Taille): Taille {
  const l = Math.max(1, largeurCss)
  const h = Math.max(1, hauteurCss)
  const rapport = l / h
  let s = Math.min(1, (zoneTravail.width * PART_ECRAN_MAX) / l, (zoneTravail.height * PART_ECRAN_MAX) / h)
  const min = tailleMinimale(rapport)
  s = Math.max(s, min.width / l, min.height / h)
  return { width: Math.round(l * s), height: Math.round(h * s) }
}

/**
 * Position d'une nouvelle fenêtre de capture : en cascade depuis le coin haut gauche du lecteur (rang = nombre de
 * captures déjà ouvertes), puis ramenée dans la zone de travail de l'écran.
 */
export function positionCascade(rang: number, lecteur: RectEcran, taille: Taille, zoneTravail: RectEcran): { x: number; y: number } {
  const pas = ((Math.max(0, Math.floor(rang)) % PAS_CASCADE_MAX) + PAS_CASCADE_MAX) % PAS_CASCADE_MAX
  let x = lecteur.x + 32 + pas * PAS_CASCADE
  let y = lecteur.y + 48 + pas * PAS_CASCADE
  x = Math.min(x, zoneTravail.x + zoneTravail.width - taille.width)
  y = Math.min(y, zoneTravail.y + zoneTravail.height - taille.height)
  x = Math.max(x, zoneTravail.x)
  y = Math.max(y, zoneTravail.y)
  return { x: Math.round(x), y: Math.round(y) }
}
