/**
 * Fenêtre de capture (P1) : zoom et déplacement de l'image, logique pure (testée par vitest).
 * L'image est posée dans un « cadre » (contenue et centrée dans la fenêtre), puis transformée par
 * translate(cadre + t) scale(s), origine en haut à gauche. s = 1 : l'image remplit son cadre.
 * Zoomée (s > 1), elle couvre toujours le cadre : on ne la pousse jamais hors de vue.
 */

export interface Vue {
  s: number
  tx: number
  ty: number
}

export interface Cadre {
  x: number
  y: number
  largeur: number
  hauteur: number
}

export const ZOOM_MAX_IMAGE = 16
export const VUE_ORIGINE: Vue = { s: 1, tx: 0, ty: 0 }

/** Image (largeur × hauteur) contenue et centrée dans la scène. */
export function cadreContenu(scene: { largeur: number; hauteur: number }, image: { largeur: number; hauteur: number }): Cadre {
  const L = Math.max(0, scene.largeur)
  const H = Math.max(0, scene.hauteur)
  if (image.largeur <= 0 || image.hauteur <= 0 || L === 0 || H === 0) return { x: 0, y: 0, largeur: L, hauteur: H }
  const e = Math.min(L / image.largeur, H / image.hauteur)
  const largeur = image.largeur * e
  const hauteur = image.hauteur * e
  return { x: (L - largeur) / 2, y: (H - hauteur) / 2, largeur, hauteur }
}

function borner(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v))
}

/** Zoom entre 1 et ZOOM_MAX_IMAGE ; translation telle que l'image couvre toujours le cadre. */
export function bornerVue(v: Vue, c: Cadre): Vue {
  const s = Number.isFinite(v.s) ? borner(v.s, 1, ZOOM_MAX_IMAGE) : 1
  const tx = Number.isFinite(v.tx) ? borner(v.tx, c.largeur * (1 - s), 0) : 0
  const ty = Number.isFinite(v.ty) ? borner(v.ty, c.hauteur * (1 - s), 0) : 0
  return { s, tx: tx === 0 ? 0 : tx, ty: ty === 0 ? 0 : ty }
}

/** Zoom de `facteur` autour du point (px, py) de la scène : le point de l'image sous le curseur ne bouge pas. */
export function zoomAutour(v: Vue, facteur: number, px: number, py: number, c: Cadre): Vue {
  const s = borner(v.s * (Number.isFinite(facteur) && facteur > 0 ? facteur : 1), 1, ZOOM_MAX_IMAGE)
  // Point de l'image (repère non zoomé du cadre) sous le curseur.
  const qx = (px - c.x - v.tx) / v.s
  const qy = (py - c.y - v.ty) / v.s
  return bornerVue({ s, tx: px - c.x - s * qx, ty: py - c.y - s * qy }, c)
}

export function deplacer(v: Vue, dx: number, dy: number, c: Cadre): Vue {
  return bornerVue({ s: v.s, tx: v.tx + dx, ty: v.ty + dy }, c)
}

/** Facteur de zoom pour un cran de molette (comme le zoom du lecteur : exponentiel, lignes et pages converties). */
export function facteurMolette(deltaY: number, deltaMode: number): number {
  const pas = deltaMode === 1 ? deltaY * 33 : deltaMode === 2 ? deltaY * 400 : deltaY
  return Math.exp(-borner(pas, -600, 600) * 0.0022)
}

/** Part du chemin parcourue pendant `dt` secondes pour une constante de temps `tau` (vrai temps écoulé). */
export function coefficientLissage(dt: number, tau: number): number {
  if (!(dt > 0)) return 0
  if (!(tau > 0)) return 1
  return 1 - Math.exp(-dt / tau)
}

/** Rapproche `a` de `b` (zoom en échelle logarithmique, translation linéaire). */
export function interpoler(a: Vue, b: Vue, k: number): Vue {
  const t = borner(k, 0, 1)
  return {
    s: Math.exp(Math.log(a.s) + (Math.log(b.s) - Math.log(a.s)) * t),
    tx: a.tx + (b.tx - a.tx) * t,
    ty: a.ty + (b.ty - a.ty) * t
  }
}

/** Assez proche pour s'arrêter (moins d'un dixième de pixel à l'écran). */
export function estArrivee(a: Vue, b: Vue, c: Cadre): boolean {
  const ecartS = Math.abs(a.s - b.s) * Math.max(c.largeur, c.hauteur, 1)
  return ecartS < 0.1 && Math.abs(a.tx - b.tx) < 0.1 && Math.abs(a.ty - b.ty) < 0.1
}

export function transformCss(v: Vue, c: Cadre): string {
  return `translate(${c.x + v.tx}px, ${c.y + v.ty}px) scale(${v.s})`
}
