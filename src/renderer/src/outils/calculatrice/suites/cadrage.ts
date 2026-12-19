/**
 * Logique pure du graphe de l'onglet Suites (J5b) : cadrage automatique sur les termes (nuage) ou sur la toile,
 * toile de secours, tracé écran borné. Réutilise la vue du graphe de J5a (`../fonctions/vue`). Testée avec vitest.
 */
import type { Terme } from '../logique/suites/contrat'
import { ECHELLE_MAX, ECHELLE_MIN, versEcranX, versEcranY, type Vue } from '../fonctions/vue'

export interface Cadre {
  xMin: number
  xMax: number
  yMin: number
  yMax: number
}

const borner = (u: number): number => Math.min(ECHELLE_MAX, Math.max(ECHELLE_MIN, u))

/** Élargit un intervalle vide ou trop étroit (une seule valeur) autour de son milieu. */
function elargir(min: number, max: number): [number, number] {
  if (max - min > 1e-12 * Math.max(1, Math.abs(min), Math.abs(max))) return [min, max]
  const demi = Math.max(1, Math.abs(min) * 0.5)
  return [min - demi, max + demi]
}

/** Vue qui montre le cadre entier, avec une marge (fraction de chaque côté) ; échelles bornées. */
export function vueAjustee(c: Cadre, largeur: number, hauteur: number, marge = 0.08): Vue {
  const l = Math.max(largeur, 1)
  const h = Math.max(hauteur, 1)
  const [x0, x1] = elargir(c.xMin, c.xMax)
  const [y0, y1] = elargir(c.yMin, c.yMax)
  return {
    cx: (x0 + x1) / 2,
    cy: (y0 + y1) / 2,
    ux: borner((l * (1 - 2 * marge)) / (x1 - x0)),
    uy: borner((h * (1 - 2 * marge)) / (y1 - y0))
  }
}

/** Même cadre, même échelle sur les deux axes (la toile garde y = x à 45°). */
export function vueIsotrope(c: Cadre, largeur: number, hauteur: number, marge = 0.08): Vue {
  const v = vueAjustee(c, largeur, hauteur, marge)
  const u = Math.min(v.ux, v.uy)
  return { ...v, ux: u, uy: u }
}

/** Valeurs finies et pas démesurées (au-delà, le cadre n'aurait plus de sens). */
const utilisable = (v: number): boolean => Number.isFinite(v) && Math.abs(v) < 1e15

/**
 * Cadre du nuage (n ; uₙ) : tous les rangs, les termes existants, la limite finie s'il y en a une. L'axe des
 * abscisses (y = 0) est inclus s'il n'agrandit pas le cadre de plus du double.
 */
export function cadreNuage(termes: Terme[], limite: number | null = null): Cadre | null {
  if (termes.length === 0) return null
  let yMin = Infinity
  let yMax = -Infinity
  for (const t of termes) {
    if (!utilisable(t.valeur)) continue
    yMin = Math.min(yMin, t.valeur)
    yMax = Math.max(yMax, t.valeur)
  }
  if (limite !== null && utilisable(limite) && yMin <= yMax) {
    yMin = Math.min(yMin, limite)
    yMax = Math.max(yMax, limite)
  }
  if (yMin > yMax) {
    yMin = -1
    yMax = 1
  }
  const etendue = Math.max(yMax - yMin, 1e-12)
  if (yMin > 0 && yMin <= etendue) yMin = 0
  else if (yMax < 0 && -yMax <= etendue) yMax = 0
  const nMin = termes[0].n
  const nMax = termes[termes.length - 1].n
  return { xMin: Math.min(nMin, nMax) - 0.5, xMax: Math.max(nMin, nMax) + 0.5, yMin, yMax }
}

/** Cadre de la toile : mêmes bornes sur les deux axes, sur les termes et les points fixes (et 0, pour l'axe). */
export function cadreToile(termes: Terme[], pointsFixes: number[] = []): Cadre | null {
  let min = Infinity
  let max = -Infinity
  for (const v of [...termes.map((t) => t.valeur), ...pointsFixes]) {
    if (!utilisable(v)) continue
    min = Math.min(min, v)
    max = Math.max(max, v)
  }
  if (min > max) return null
  const etendue = Math.max(max - min, 1e-12)
  if (min > 0 && min <= etendue) min = 0
  else if (max < 0 && -max <= etendue) max = 0
  return { xMin: min, xMax: max, yMin: min, yMax: max }
}

/**
 * Toile de secours (le moteur a levé) : (u0 ; 0) → (u0 ; u1) → (u1 ; u1) → (u1 ; u2)… sur `pas` étapes, arrêtée à la
 * première valeur non finie. Même format que `toile` du moteur (suite de points).
 */
export function toileSecours(f: (x: number) => number, u0: number, pas: number): Float64Array {
  if (!Number.isFinite(u0)) return new Float64Array(0)
  const pts: number[] = [u0, 0]
  let u = u0
  for (let k = 0; k < pas; k++) {
    let v: number
    try {
      v = f(u)
    } catch {
      v = NaN
    }
    if (!Number.isFinite(v)) break
    pts.push(u, v, v, v)
    u = v
  }
  return new Float64Array(pts)
}

/**
 * Points monde [x0, y0, x1, y1…] → polylignes écran, coupées aux valeurs non finies. Coordonnées bornées loin hors
 * de l'écran : exact pour les segments horizontaux et verticaux de la toile, et le canvas reste juste.
 */
export function traitsEcran(points: ArrayLike<number>, v: Vue, largeur: number, hauteur: number): number[][] {
  const bx = (p: number): number => Math.min(11 * largeur, Math.max(-10 * largeur, p))
  const by = (p: number): number => Math.min(11 * hauteur, Math.max(-10 * hauteur, p))
  const traits: number[][] = []
  let courant: number[] = []
  for (let i = 0; i + 1 < points.length; i += 2) {
    const x = points[i]
    const y = points[i + 1]
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      if (courant.length >= 4) traits.push(courant)
      courant = []
      continue
    }
    courant.push(bx(versEcranX(v, x, largeur)), by(versEcranY(v, y, hauteur)))
  }
  if (courant.length >= 4) traits.push(courant)
  return traits
}

/** Rang le plus proche de l'abscisse x parmi les termes calculés ; -1 si hors de la table. */
export function indiceProche(termes: Terme[], x: number): number {
  if (termes.length === 0 || !Number.isFinite(x)) return -1
  const i = Math.round(x) - termes[0].n
  return i >= 0 && i < termes.length ? i : -1
}
