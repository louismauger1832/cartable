/**
 * Capture d'une zone du lecteur PDF (P1) : logique pure (aucun DOM), testée par vitest.
 * Repères :
 * - « feuille » : px CSS dans la feuille du lecteur (défilement compris), où sont posées les pages ;
 * - « vue » : points PDF de la page TOURNÉE (repère de pdf.js à l'échelle 1 : origine en haut à gauche, y vers le bas) ;
 * - « PDF » : espace utilisateur de la page (origine en bas à gauche du viewBox, sans rotation).
 */
import { MAX_COTE_CAPTURE, MAX_PIXELS_CAPTURE } from '../../../../shared/captures'
import { PT_VERS_CSS, type TaillePage } from './calculs'

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

/** Emplacement d'une page dans la feuille (px CSS). */
export interface PlacePage {
  gauche: number
  haut: number
  largeur: number
  hauteur: number
}

/** Côté minimal d'une zone tracée (px CSS) : en dessous, c'est un clic, pas une capture. */
export const COTE_MIN_ZONE = 4
/** Densité minimale de la capture : 2 pixels par pixel CSS (ou la densité de l'écran si elle est plus forte). */
export const DENSITE_MIN = 2

/** Point de l'écran (clientX/Y) → point de la feuille, d'après le rectangle à l'écran de la feuille (défilement inclus). */
export function pointFeuille(clientX: number, clientY: number, feuille: { left: number; top: number }): { x: number; y: number } {
  return { x: clientX - feuille.left, y: clientY - feuille.top }
}

/** Rectangle normalisé entre deux points (largeur et hauteur positives). */
export function rectDepuisPoints(ax: number, ay: number, bx: number, by: number): Rect {
  return { x: Math.min(ax, bx), y: Math.min(ay, by), width: Math.abs(bx - ax), height: Math.abs(by - ay) }
}

export function intersection(a: Rect, b: Rect): Rect | null {
  const x = Math.max(a.x, b.x)
  const y = Math.max(a.y, b.y)
  const x2 = Math.min(a.x + a.width, b.x + b.width)
  const y2 = Math.min(a.y + a.height, b.y + b.height)
  return x2 > x && y2 > y ? { x, y, width: x2 - x, height: y2 - y } : null
}

export function rectPage(p: PlacePage): Rect {
  return { x: p.gauche, y: p.haut, width: p.largeur, height: p.hauteur }
}

/**
 * Zone tracée dans la feuille → zone dans la page en points de la « vue » (page tournée, échelle 1), bornée à la page.
 * L'échelle vient de l'emplacement affiché (largeur affichée / largeur en points) : zoom et arrondis compris.
 * null si la zone ne touche pas la page ou si elle est plus petite que COTE_MIN_ZONE (px CSS).
 */
export function zoneDansPage(rectFeuille: Rect, place: PlacePage, taille: TaillePage): Rect | null {
  const r = intersection(rectFeuille, rectPage(place))
  if (!r || r.width < COTE_MIN_ZONE || r.height < COTE_MIN_ZONE) return null
  const ex = taille.largeur / place.largeur
  const ey = taille.hauteur / place.hauteur
  const x = Math.max(0, (r.x - place.gauche) * ex)
  const y = Math.max(0, (r.y - place.haut) * ey)
  return {
    x,
    y,
    width: Math.min(taille.largeur - x, r.width * ex),
    height: Math.min(taille.hauteur - y, r.height * ey)
  }
}

/** Taille de la zone telle qu'elle est affichée au zoom donné (px CSS) : taille « d'origine » de la fenêtre flottante. */
export function tailleCssZone(zone: Rect, zoom: number): { largeur: number; hauteur: number } {
  return { largeur: zone.width * zoom * PT_VERS_CSS, hauteur: zone.height * zoom * PT_VERS_CSS }
}

/**
 * Échelle de rendu de la capture (pixels par point de la vue) et taille de l'image.
 * Pleine résolution : max(2, densité de l'écran) pixels par pixel CSS, au zoom affiché, sans descendre sous le zoom
 * 100 % (une capture faite en dézoomé reste nette quand on l'agrandit). Bornée à MAX_COTE_CAPTURE de côté et à
 * MAX_PIXELS_CAPTURE pixels (l'échelle est réduite, les proportions gardées).
 */
export function echelleCapture(zone: Rect, zoom: number, dpr: number): { echelle: number; largeur: number; hauteur: number } {
  const z = Number.isFinite(zoom) && zoom > 0 ? zoom : 1
  const d = Number.isFinite(dpr) && dpr > 0 ? dpr : 1
  const w = Math.max(zone.width, 1e-3)
  const h = Math.max(zone.height, 1e-3)
  let e = Math.max(1, z) * PT_VERS_CSS * Math.max(DENSITE_MIN, d)
  e = Math.min(e, MAX_COTE_CAPTURE / w, MAX_COTE_CAPTURE / h, Math.sqrt(MAX_PIXELS_CAPTURE / (w * h)))
  let largeur = Math.max(1, Math.floor(w * e))
  let hauteur = Math.max(1, Math.floor(h * e))
  largeur = Math.min(largeur, MAX_COTE_CAPTURE)
  hauteur = Math.min(hauteur, MAX_COTE_CAPTURE)
  while (largeur * hauteur > MAX_PIXELS_CAPTURE) {
    if (largeur >= hauteur) largeur--
    else hauteur--
  }
  return { echelle: e, largeur, hauteur }
}

// ------------------------------------------------------------------------------------------------ Repère PDF

export type Matrice = [number, number, number, number, number, number]

/** Rotation ramenée à 0, 90, 180 ou 270 (erreur si elle n'est pas un multiple de 90, comme pdf.js). */
export function normaliserRotation(r: number): 0 | 90 | 180 | 270 {
  const n = ((Math.round(r) % 360) + 360) % 360
  if (n !== 0 && n !== 90 && n !== 180 && n !== 270) throw new Error('rotation invalide')
  return n
}

/**
 * Matrice PDF → vue, identique à PageViewport de pdf.js (viewBox [x0, y0, x1, y1], rotation, échelle × userUnit,
 * axe y retourné).
 */
export function matriceVue(viewBox: readonly number[], rotation: number, echelle = 1, userUnit = 1): Matrice {
  const s = echelle * userUnit
  const [x0, y0, x1, y1] = viewBox
  const cx = (x1 + x0) / 2
  const cy = (y1 + y0) / 2
  const [a, b, c, d] = { 0: [1, 0, 0, -1], 90: [0, 1, 1, 0], 180: [-1, 0, 0, 1], 270: [0, -1, -1, 0] }[normaliserRotation(rotation)]
  const ox = a === 0 ? Math.abs(cy - y0) * s : Math.abs(cx - x0) * s
  const oy = a === 0 ? Math.abs(cx - x0) * s : Math.abs(cy - y0) * s
  return [a * s, b * s, c * s, d * s, ox - a * s * cx - c * s * cy, oy - b * s * cx - d * s * cy]
}

/** Point de la vue → point PDF (inverse de la matrice). */
export function versPdf(m: Matrice, x: number, y: number): [number, number] {
  const det = m[0] * m[3] - m[1] * m[2]
  const xt = x - m[4]
  const yt = y - m[5]
  return [(xt * m[3] - yt * m[2]) / det, (yt * m[0] - xt * m[1]) / det]
}

/** Point PDF → point de la vue. */
export function versVue(m: Matrice, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]
}

/**
 * Zone de la vue (page tournée, échelle 1) → rectangle dans l'espace PDF de la page [xMin, yMin, xMax, yMax]
 * (rotation de la page défaite, axe y vers le haut).
 */
export function zoneEnPdf(zone: Rect, viewBox: readonly number[], rotation: number, userUnit = 1): [number, number, number, number] {
  const m = matriceVue(viewBox, rotation, 1, userUnit)
  const [ax, ay] = versPdf(m, zone.x, zone.y)
  const [bx, by] = versPdf(m, zone.x + zone.width, zone.y + zone.height)
  return [Math.min(ax, bx), Math.min(ay, by), Math.max(ax, bx), Math.max(ay, by)]
}

/** Décalage à donner au viewport de pdf.js pour que le coin haut gauche de la zone tombe sur le pixel (0, 0). */
export function decalageRendu(zone: Rect, echelle: number): { offsetX: number; offsetY: number } {
  return { offsetX: -zone.x * echelle, offsetY: -zone.y * echelle }
}
