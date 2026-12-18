import { compiler, type Fx } from './compilation'
import { deriverBrut } from './derivation'
import { approxTex } from './ecriture'
import { contientX, cst, moins, nomFonction, sansParentheses, valeurConstante, type Noeud } from './noeuds'
import { brent, nettoyer, reconnaitre } from './numerique'
import { fractionDe, normaliserFraction, racinesPolynome } from './polynome'

/**
 * Zéros d'une expression : décomposition en facteurs (un produit est nul si l'un des facteurs l'est ; exp ne s'annule
 * jamais ; ln(u) = 0 ⟺ u = 1 ; √u, |u| s'annulent avec u), racines exactes pour les facteurs polynomiaux ou
 * rationnels, et sinon balayage + Brent, racines doubles comprises (minimum local de |g| où g' s'annule).
 */

export type Fenetre = [number, number] | null

/** Fenêtre d'étude des fonctions trigonométriques. */
export const FENETRE_TRIGO: [number, number] = [-2 * Math.PI, 2 * Math.PI]

let grilleGlobale: Float64Array | null = null

/** Grille de balayage sur ℝ : pas 0,01 sur [-50 ; 50], puis géométrique jusqu'à ±1e9. */
export function grilleBalayage(fenetre: Fenetre): Float64Array {
  if (fenetre) {
    // légèrement élargie : une racine pile sur le bord (sin en 2π) reste encadrée
    const lo = fenetre[0] - 1e-3
    const hi = fenetre[1] + 1e-3
    const n = 8001
    const g = new Float64Array(n)
    for (let i = 0; i < n; i++) g[i] = lo + ((hi - lo) * i) / (n - 1)
    return g
  }
  if (grilleGlobale) return grilleGlobale
  const loin: number[] = []
  for (let x = 50 * 1.02; x < 1e9; x *= 1.02) loin.push(x)
  const proches: number[] = []
  for (let i = -5000; i <= 5000; i++) proches.push(i / 100)
  const tout = [...loin.map((x) => -x).reverse(), ...proches, ...loin]
  grilleGlobale = Float64Array.from(tout)
  return grilleGlobale
}

const proche = (a: number, b: number): boolean => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a))

function ajouterUnique(liste: number[], v: number): void {
  if (!liste.some((w) => proche(w, v))) liste.push(v)
}

/**
 * Zéros numériques de g (continue là où elle est définie) sur la grille. `dg` sert aux racines doubles.
 * `doute` : trop de racines, ou racines très loin (au bord de la grille).
 */
export function zerosNumeriques(g: Fx, dg: Fx | null, fenetre: Fenetre): { valeurs: number[]; doute: boolean } {
  const xs = grilleBalayage(fenetre)
  const n = xs.length
  const vs = new Float64Array(n)
  for (let i = 0; i < n; i++) vs[i] = g(xs[i])
  const res: number[] = []
  let doute = false
  for (let i = 0; i < n; i++) {
    const v = vs[i]
    if (v === 0) {
      ajouterUnique(res, xs[i])
      continue
    }
    if (i + 1 < n) {
      const w = vs[i + 1]
      if (Number.isFinite(v) && Number.isFinite(w) && w !== 0 && v * w < 0) {
        const r = brent(g, xs[i], xs[i + 1], v, w)
        if (Number.isFinite(r)) {
          const gr = g(r)
          if (Number.isFinite(gr) && Math.abs(gr) <= 1e-6 * Math.max(Math.abs(v), Math.abs(w))) ajouterUnique(res, r)
        }
      }
    }
    // minimum local de |g| sans changement de signe : racine double possible
    if (i > 0 && i + 1 < n && Number.isFinite(v)) {
      const u = vs[i - 1]
      const w = vs[i + 1]
      if (
        Number.isFinite(u) &&
        Number.isFinite(w) &&
        u * v > 0 &&
        v * w > 0 &&
        Math.abs(v) < Math.abs(u) &&
        Math.abs(v) <= Math.abs(w)
      ) {
        const c = minimumAbs(g, dg, xs[i - 1], xs[i + 1])
        if (Number.isFinite(c)) {
          const gc = g(c)
          if (Number.isFinite(gc) && Math.abs(gc) <= 1e-9 * Math.max(Math.abs(u), Math.abs(w))) ajouterUnique(res, c)
        }
      }
    }
    if (res.length > 200) {
      doute = true
      break
    }
  }
  // très loin, le bruit d'arrondi fabrique de faux zéros : on les écarte et on le signale
  if (!fenetre && res.some((r) => Math.abs(r) > 1e6)) doute = true
  const garde = fenetre ? res : res.filter((r) => Math.abs(r) <= 1e6)
  garde.sort((a, b) => a - b)
  return { valeurs: garde, doute }
}

/** Point où |g| est minimal sur [a ; b] : zéro de g' (Brent) si possible, sinon section dorée. */
function minimumAbs(g: Fx, dg: Fx | null, a: number, b: number): number {
  if (dg) {
    const da = dg(a)
    const db = dg(b)
    if (Number.isFinite(da) && Number.isFinite(db) && da * db <= 0) {
      const c = brent(dg, a, b, da, db)
      if (Number.isFinite(c)) return c
    }
  }
  const phi = (Math.sqrt(5) - 1) / 2
  let l = a
  let r = b
  let c = r - phi * (r - l)
  let d = l + phi * (r - l)
  for (let i = 0; i < 100 && r - l > 1e-15 * Math.max(1, Math.abs(l)); i++) {
    if (Math.abs(g(c)) < Math.abs(g(d))) r = d
    else l = c
    c = r - phi * (r - l)
    d = l + phi * (r - l)
  }
  return 0.5 * (l + r)
}

/** Facteurs dont la réunion des zéros donne ceux de n (null : n est identiquement nul). */
export function facteurs(arbre: Noeud): Noeud[] | null {
  const n = sansParentheses(arbre)
  if (!contientX(n)) {
    const v = valeurConstante(n)
    return v === 0 ? null : []
  }
  if (n.type === 'OperatorNode' && n.args) {
    const [a, b] = n.args
    switch (n.fn) {
      case 'multiply': {
        const fa = facteurs(a)
        const fb = facteurs(b)
        if (fa === null || fb === null) return null
        return [...fa, ...fb]
      }
      case 'add':
      case 'subtract': {
        // e^u = c ⟺ u = ln c ; ln u = c ⟺ u = e^c (c constant)
        // a − b = 0 ⟺ a = b ; a + b = 0 ⟺ a = −b (et symétriquement)
        const [fn, k] = contientX(a) ? [a, b] : [b, a]
        if (contientX(k)) break
        const c = (n.fn === 'subtract' ? 1 : -1) * valeurConstante(k)
        const g = sansParentheses(fn)
        if (!Number.isFinite(c) || g.type !== 'FunctionNode' || !g.args) break
        const nom = nomFonction(g)
        const u = g.args[0]
        if (nom === 'exp') {
          if (c <= 0) return []
          return c === 1 ? facteurs(u) : facteurs(moins(u, cst(Math.log(c))))
        }
        if (nom === 'log') return facteurs(moins(u, cst(Math.exp(c))))
        if (nom === 'log10') return facteurs(moins(u, cst(10 ** c)))
        break
      }
      case 'divide':
        return facteurs(a)
      case 'unaryMinus':
      case 'unaryPlus':
        return facteurs(a)
      case 'pow': {
        const k = valeurConstante(b)
        if (Number.isFinite(k) && k > 0) return facteurs(a)
        if (!contientX(a) && valeurConstante(a) > 0) return [] // a^u > 0
        return [n]
      }
    }
  }
  if (n.type === 'FunctionNode' && n.args) {
    const nom = nomFonction(n)
    const a = n.args[0]
    if (nom === 'exp' || nom === 'cosh') return []
    if (nom === 'sqrt' || nom === 'cbrt' || nom === 'abs' || nom === 'sinh' || nom === 'tanh' || nom === 'atan' || nom === 'asin')
      return facteurs(a)
    if (nom === 'log' || nom === 'log10') return [moins(a, cst(1))]
  }
  return [n]
}

export interface Zeros {
  valeurs: number[]
  tex: string[]
  /** Toutes exactes et toutes trouvées sans doute numérique. */
  exact: boolean
  doute: boolean
  /** Au moins un facteur a demandé une recherche numérique (pas de règle exacte). */
  numerique: boolean
}

/**
 * Zéros de l'arbre `n` (candidats : il faut encore vérifier qu'ils sont dans l'ensemble de définition de la
 * fonction étudiée). Fenêtre non nulle : recherche restreinte (fonctions trigonométriques).
 */
export function zerosArbre(n: Noeud, fenetre: Fenetre): Zeros {
  const fs = facteurs(n)
  const valeurs: number[] = []
  const tex: string[] = []
  let exact = true
  let doute = false
  let numerique = false
  if (fs === null) return { valeurs: [], tex: [], exact: false, doute: true, numerique: true }
  const ajouter = (v: number, t: string): void => {
    if (fenetre && (v < fenetre[0] - 1e-9 || v > fenetre[1] + 1e-9)) return
    const i = valeurs.findIndex((w) => proche(w, v))
    if (i >= 0) {
      if (tex[i].startsWith('\\approx') && !t.startsWith('\\approx')) tex[i] = t
      return
    }
    valeurs.push(v)
    tex.push(t)
  }
  for (const fac of fs) {
    const fr = fractionDe(fac)
    if (fr) {
      const { num } = normaliserFraction(fr)
      const { racines, toutesExactes } = racinesPolynome(num)
      if (!toutesExactes) exact = false
      for (const r of racines) ajouter(r.exacte ? nettoyer(r.valeur, 1e-12) : r.valeur, r.tex)
      continue
    }
    numerique = true
    let g: Fx
    let dg: Fx | null = null
    try {
      g = compiler(fac)
      const d = deriverBrut(fac)
      if (d) dg = compiler(d)
    } catch {
      exact = false
      doute = true
      continue
    }
    const z = zerosNumeriques(g, dg, fenetre)
    if (z.doute) doute = true
    for (const v of z.valeurs) {
      const r = reconnaitre(v, 1e-10)
      if (r === null) exact = false
      const vv = r !== null && /^-?\d+$/.test(r) ? Number(r) : v
      ajouter(vv, r ?? approxTex(v))
    }
  }
  const ordre = valeurs.map((_, i) => i).sort((i, j) => valeurs[i] - valeurs[j])
  return { valeurs: ordre.map((i) => valeurs[i]), tex: ordre.map((i) => tex[i]), exact: exact && !doute, doute, numerique }
}
