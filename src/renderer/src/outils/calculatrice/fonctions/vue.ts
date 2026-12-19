/**
 * Logique pure du graphe de l'onglet Fonctions (J5a) : passage monde ↔ écran, zoom centré sur le curseur, déplacement,
 * graduations « rondes » (1, 2, 5 × 10ᵏ), découpage des tracés aux coupures. Aucun accès au DOM : testé avec vitest.
 */

/** Vue courante : centre (en unités) et échelles (pixels CSS par unité, une par axe). */
export interface Vue {
  cx: number
  cy: number
  ux: number
  uy: number
}

export interface Bornes {
  xMin: number
  xMax: number
  yMin: number
  yMax: number
}

/** Échelles extrêmes (px par unité) : au-delà, les nombres flottants ne suivent plus. */
export const ECHELLE_MIN = 1e-6
export const ECHELLE_MAX = 1e9

/** Vue par défaut : x de −10 à 10 sur la largeur, même échelle en y, origine au centre. */
export function vueRecentree(largeur: number): Vue {
  const u = Math.max(largeur, 1) / 20
  return { cx: 0, cy: 0, ux: u, uy: u }
}

export const versEcranX = (v: Vue, x: number, largeur: number): number => largeur / 2 + (x - v.cx) * v.ux
export const versEcranY = (v: Vue, y: number, hauteur: number): number => hauteur / 2 - (y - v.cy) * v.uy
export const versMondeX = (v: Vue, px: number, largeur: number): number => v.cx + (px - largeur / 2) / v.ux
export const versMondeY = (v: Vue, py: number, hauteur: number): number => v.cy - (py - hauteur / 2) / v.uy

export function bornes(v: Vue, largeur: number, hauteur: number): Bornes {
  return {
    xMin: versMondeX(v, 0, largeur),
    xMax: versMondeX(v, largeur, largeur),
    yMin: versMondeY(v, hauteur, hauteur),
    yMax: versMondeY(v, 0, hauteur)
  }
}

const borner = (u: number): number => Math.min(ECHELLE_MAX, Math.max(ECHELLE_MIN, u))

/**
 * Zoom de `facteur` (> 1 : on rapproche) centré sur le point écran (px, py) : le point du plan sous le curseur
 * reste sous le curseur. `axes` limite le zoom à un seul axe.
 */
export function zoomer(v: Vue, facteur: number, px: number, py: number, largeur: number, hauteur: number, axes: 'xy' | 'x' | 'y' = 'xy'): Vue {
  if (!Number.isFinite(facteur) || facteur <= 0) return v
  const wx = versMondeX(v, px, largeur)
  const wy = versMondeY(v, py, hauteur)
  const ux = axes === 'y' ? v.ux : borner(v.ux * facteur)
  const uy = axes === 'x' ? v.uy : borner(v.uy * facteur)
  return { ux, uy, cx: wx - (px - largeur / 2) / ux, cy: wy + (py - hauteur / 2) / uy }
}

/** Déplacement au glisser : (dx, dy) en pixels écran ; le plan suit la souris. */
export function deplacer(v: Vue, dx: number, dy: number): Vue {
  return { ...v, cx: v.cx - dx / v.ux, cy: v.cy + dy / v.uy }
}

/** Facteur de zoom d'un cran de molette (deltaMode 1 = lignes, 2 = pages). */
export function facteurMolette(delta: number, deltaMode = 0): number {
  const px = deltaMode === 1 ? delta * 16 : deltaMode === 2 ? delta * 400 : delta
  const borne = Math.max(-400, Math.min(400, px))
  return Math.exp(-borne * 0.0018)
}

/** Pas « rond » (1, 2 ou 5 × 10ᵏ) le plus petit qui soit ≥ `brut`. */
export function pasRond(brut: number): number {
  if (!(brut > 0) || !Number.isFinite(brut)) return 1
  const puissance = Math.pow(10, Math.floor(Math.log10(brut)))
  const m = brut / puissance
  const mantisse = m <= 1 + 1e-9 ? 1 : m <= 2 + 1e-9 ? 2 : m <= 5 + 1e-9 ? 5 : 10
  return Number((mantisse * puissance).toPrecision(12))
}

/** Pas des graduations principales pour une échelle (px par unité), avec un espacement voulu d'au moins `ecartPx`. */
export function pasPourEchelle(u: number, ecartPx = 64): number {
  return pasRond(ecartPx / u)
}

/** Nombre de subdivisions d'un pas principal pour la grille fine (1 → 5, 2 → 4, 5 → 5). */
export function subdivisions(pas: number): number {
  const m = Math.round(pas / Math.pow(10, Math.floor(Math.log10(pas) + 1e-9)))
  return m === 2 ? 4 : 5
}

/** Multiples de `pas` dans [min ; max], sans dérive flottante (0,1 + 0,2 reste 0,3). 2000 au plus. */
export function graduations(min: number, max: number, pas: number): number[] {
  if (!(pas > 0) || !Number.isFinite(min) || !Number.isFinite(max) || max < min) return []
  const k0 = Math.ceil(min / pas - 1e-9)
  const k1 = Math.floor(max / pas + 1e-9)
  if (k1 - k0 > 2000) return []
  const liste: number[] = []
  for (let k = k0; k <= k1; k++) liste.push(k === 0 ? 0 : Number((k * pas).toPrecision(12)))
  return liste
}

const EXPOSANTS: Record<string, string> = { '-': '⁻', '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹' }

/** Écriture scientifique à la française : « 2,5×10⁻⁷ ». */
export function scientifique(n: number, chiffres = 3): string {
  const [m, e] = n.toExponential(chiffres - 1).split('e')
  const mantisse = String(Number(m)).replace('.', ',').replace('-', '−')
  const exp = String(Number(e))
    .split('')
    .map((c) => EXPOSANTS[c] ?? c)
    .join('')
  return mantisse === '1' ? `10${exp}` : mantisse === '−1' ? `−10${exp}` : `${mantisse}×10${exp}`
}

/** Texte d'une graduation : virgule décimale, signe moins typographique, autant de décimales que le pas. */
export function formaterGraduation(v: number, pas: number): string {
  if (Math.abs(v) < pas / 2) return '0'
  if (pas >= 1e6 || pas < 1e-4) return scientifique(v, 3)
  const decimales = Math.max(0, -Math.floor(Math.log10(pas) + 1e-9))
  return v.toFixed(decimales).replace('.', ',').replace('-', '−')
}

/**
 * Début (bord gauche, ou haut) d'une étiquette de taille `taille` qu'on veut centrer sur `centre`, sur un côté de
 * `longueur` pixels : décalée vers l'intérieur pour rester entière à `marge` px des bords ; null si elle ne tient pas.
 */
export function placerEtiquette(centre: number, taille: number, longueur: number, marge = 3): number | null {
  const min = marge
  const max = longueur - marge - taille
  if (!Number.isFinite(centre) || max < min) return null
  return Math.min(max, Math.max(min, centre - taille / 2))
}

/** Échantillonnage de secours (si le moteur ne répond pas) : même format que `echantillonner` du moteur. */
export function echantillonnerSecours(evaluer: (x: number) => number, xMin: number, xMax: number, n: number): Float64Array {
  const nb = Math.max(2, Math.floor(n))
  const sortie = new Float64Array(nb * 2)
  for (let i = 0; i < nb; i++) {
    const x = xMin + ((xMax - xMin) * i) / (nb - 1)
    let y: number
    try {
      y = evaluer(x)
    } catch {
      y = NaN
    }
    sortie[2 * i] = x
    sortie[2 * i + 1] = Number.isFinite(y) ? y : NaN
  }
  return sortie
}

/**
 * Découpe des points [x0, y0, x1, y1…] (monde) en polylignes écran [px0, py0, px1, py1…].
 * Coupure sur NaN, et sur un saut qui traverse tout l'écran d'un bord à l'autre (asymptote verticale entre deux
 * échantillons). Les ordonnées sont bornées loin hors de l'écran pour que le canvas reste exact.
 */
export function polylignes(points: ArrayLike<number>, v: Vue, largeur: number, hauteur: number): number[][] {
  const haut = -10 * hauteur
  const bas = 11 * hauteur
  const traits: number[][] = []
  let courant: number[] = []
  let precPy = NaN
  const fermer = (): void => {
    if (courant.length >= 4) traits.push(courant)
    courant = []
  }
  for (let i = 0; i + 1 < points.length; i += 2) {
    const x = points[i]
    const y = points[i + 1]
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      fermer()
      precPy = NaN
      continue
    }
    const px = versEcranX(v, x, largeur)
    const py = Math.min(bas, Math.max(haut, versEcranY(v, y, hauteur)))
    if (Number.isFinite(precPy) && ((precPy < 0 && py > hauteur) || (precPy > hauteur && py < 0)) && Math.abs(py - precPy) > 2 * hauteur) fermer()
    courant.push(px, py)
    precPy = py
  }
  fermer()
  return traits
}

/**
 * Contour écran de l'aire entre la courbe et l'axe des abscisses, de a à b : [px, py…] fermé sur l'axe.
 * Les points non définis sont posés sur l'axe (l'intégrale est de toute façon refusée par le moteur dans ce cas).
 */
export function contourAire(evaluer: (x: number) => number, a: number, b: number, v: Vue, largeur: number, hauteur: number): number[] {
  const de = Math.min(a, b)
  const a2 = Math.max(a, b)
  const largeurPx = (a2 - de) * v.ux
  const n = Math.max(2, Math.min(4000, Math.ceil(largeurPx) + 1))
  const y0 = Math.min(11 * hauteur, Math.max(-10 * hauteur, versEcranY(v, 0, hauteur)))
  const contour: number[] = [versEcranX(v, de, largeur), y0]
  for (let i = 0; i < n; i++) {
    const x = de + ((a2 - de) * i) / (n - 1)
    let y: number
    try {
      y = evaluer(x)
    } catch {
      y = NaN
    }
    const py = Number.isFinite(y) ? Math.min(11 * hauteur, Math.max(-10 * hauteur, versEcranY(v, y, hauteur))) : y0
    contour.push(versEcranX(v, x, largeur), py)
  }
  contour.push(versEcranX(v, a2, largeur), y0)
  return contour
}

/**
 * Partie de [a ; b] (ou [b ; a]) à hachurer, rognée à la fenêtre visible élargie d'une largeur de chaque côté (le
 * glisser reste juste) : une borne infinie (J5c) est remplacée par le bord de cette zone. null : rien de visible,
 * intervalle vide, ou borne NaN.
 */
export function intervalleAire(a: number, b: number, xMin: number, xMax: number): [number, number] | null {
  if (Number.isNaN(a) || Number.isNaN(b) || a === b) return null
  const marge = xMax - xMin
  const de = Math.max(Math.min(a, b), xMin - marge)
  const fin = Math.min(Math.max(a, b), xMax + marge)
  return fin > de ? [de, fin] : null
}

/** Arrondi au pixel physique, décalé d'un demi-pixel : un trait d'un pixel reste net quel que soit devicePixelRatio. */
export function net(px: number, dpr: number): number {
  return (Math.round(px * dpr) + 0.5) / dpr
}

/** Lecture simple d'un nombre saisi à la française (« 2,5 », « −3 », « 1e-3 ») ; null sinon. */
export function lireNombre(texte: string): number | null {
  const t = texte.trim().replace(/\s+/g, '').replace(/−/g, '-').replace(',', '.')
  if (!/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(t)) return null
  const n = Number(t)
  return Number.isFinite(n) ? n : null
}
