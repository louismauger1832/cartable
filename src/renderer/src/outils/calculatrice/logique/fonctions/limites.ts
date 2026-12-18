import type { Valeur } from './contrat'
import type { Fx } from './compilation'
import { degre, evaluerPoly, multiplicite, type Fraction } from './polynome'

/**
 * Limites en ±∞ et en un point (à gauche / à droite).
 * - Fraction rationnelle : exact (degrés et coefficients dominants ; multiplicités des racines en un point).
 * - Sinon : suites x → a (10^-k) ou x → ±∞ (10^k), convergence géométrique (extrapolation de Richardson),
 *   divergence (|f| croît sans s'essouffler, ou dépassement de capacité), oscillation (fonction trigonométrique).
 *   `sure` = false quand rien de net n'apparaît : la valeur est alors 'inconnue'.
 */

export type Cote = 'gauche' | 'droite'
export interface Limite {
  valeur: Valeur
  sure: boolean
}

export interface ContexteLimite {
  f: Fx
  fraction: Fraction | null
  trigo: boolean
}

const signe = (v: number): number => (v > 0 ? 1 : v < 0 ? -1 : 0)

function arrondir(v: number): number {
  const r = Math.round(v)
  if (Math.abs(v - r) <= 1e-9 * Math.max(1, Math.abs(v))) return r === 0 ? 0 : r
  return v
}

function limiteRationnelle(fr: Fraction, a: number, cote: Cote): Limite {
  const P = fr.num
  const Q = fr.den
  const dp = degre(P)
  const dq = degre(Q)
  if (dp === -Infinity) return { valeur: 0, sure: true }
  if (!Number.isFinite(a)) {
    const lp = P[P.length - 1]
    const lq = Q[Q.length - 1]
    if (dp < dq) return { valeur: 0, sure: true }
    if (dp === dq) return { valeur: arrondir(lp / lq), sure: true }
    const s = signe(lp / lq) * (a < 0 && (dp - dq) % 2 === 1 ? -1 : 1)
    return { valeur: s > 0 ? '+inf' : '-inf', sure: true }
  }
  const mp = multiplicite(P, a)
  const mq = multiplicite(Q, a)
  const v = evaluerPoly(mp.reste, a) / evaluerPoly(mq.reste, a)
  const k = mq.m - mp.m
  if (k < 0) return { valeur: 0, sure: true }
  if (k === 0) return { valeur: arrondir(v), sure: true }
  const s = signe(v) * (cote === 'gauche' && k % 2 === 1 ? -1 : 1)
  return { valeur: s > 0 ? '+inf' : '-inf', sure: true }
}

function suite(f: Fx, a: number, cote: Cote, ks: number[]): number[] {
  const res: number[] = []
  for (const k of ks) {
    let x: number
    if (a === Infinity) x = 10 ** k
    else if (a === -Infinity) x = -(10 ** k)
    else {
      const h = 10 ** -k * Math.max(1, Math.abs(a))
      x = cote === 'droite' ? a + h : a - h
      if (x === a) break
    }
    res.push(f(x))
  }
  return res
}

/** Extrapolation de Richardson (convergence géométrique) à partir de trois termes. */
function richardson(a: number, b: number, c: number): number {
  const d1 = b - a
  const d2 = c - b
  if (d1 === 0 || !Number.isFinite(d1) || !Number.isFinite(d2)) return c
  const r = d2 / d1
  return Math.abs(r) < 0.9 ? c + (d2 * r) / (1 - r) : c
}

/**
 * Accroissements rapportés à Δk qui ne s'essoufflent pas : chaque |Δu|/Δk ≥ 0,9 × le précédent (verdict v1, M1).
 * ln x donne des accroissements constants par décade ; 2 + 1/ln x, qui converge lentement, des accroissements
 * qui décroissent en 1/k² : refusé.
 */
function soutenu(u: number[], ks: number[]): boolean {
  const inc = u.slice(1).map((w, i) => Math.abs(w - u[i]) / (ks[i + 1] - ks[i]))
  for (let i = 1; i < inc.length; i++) if (!(inc[i] >= 0.9 * inc[i - 1])) return false
  return inc.length > 0
}

/** |u| croît strictement, même signe, accroissements soutenus. */
function divergeLentement(u: number[], ks: number[]): boolean {
  if (!u.every(Number.isFinite)) return false
  const s = signe(u[u.length - 1])
  if (s === 0 || !u.every((w) => signe(w) === s)) return false
  for (let i = 1; i < u.length; i++) if (!(Math.abs(u[i]) > Math.abs(u[i - 1]))) return false
  return soutenu(u, ks)
}

/** Limite numérique (voir en-tête). */
export function limiteNumerique(ctx: ContexteLimite, a: number, cote: Cote): Limite {
  const { f } = ctx
  const moderes = suite(f, a, cote, [1, 2, 3, 4, 5, 6, 7, 8])
  const fin = moderes.slice(-4)
  if (fin.length === 4 && fin.every(Number.isFinite)) {
    const d = [fin[1] - fin[0], fin[2] - fin[1], fin[3] - fin[2]]
    const v = fin[3]
    const echelle = Math.max(1, Math.abs(v))
    const geometrique =
      Math.abs(d[2]) <= 0.5 * Math.abs(d[1]) && Math.abs(d[1]) <= 0.5 * Math.abs(d[0])
    const minuscule = Math.abs(d[2]) <= 1e-6 * echelle && Math.abs(d[1]) <= 1e-5 * echelle
    if (geometrique || minuscule || d[2] === 0) {
      // Richardson sur la fin de la suite (k = 6..8) et sur k = 4..6, moins exposée aux erreurs d'arrondi
      // ((1 + 1/x)^x en 10^8 a déjà perdu 8 chiffres) : si les deux concordent, on garde la seconde.
      const L8 = richardson(moderes[5], moderes[6], moderes[7])
      const L6 = richardson(moderes[3], moderes[4], moderes[5])
      const L = Number.isFinite(L6) && Math.abs(L6 - L8) <= 1e-6 * Math.max(1, Math.abs(L8)) ? L6 : L8
      const tol = 1e-6 * Math.max(1, Math.abs(L))
      const r = Math.round(L)
      if (Math.abs(L - r) <= tol) return { valeur: r === 0 ? 0 : r, sure: true }
      return { valeur: Number(L.toPrecision(10)), sure: true }
    }
  }
  // divergence : suite prolongée
  const ks = Number.isFinite(a)
    ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]
    : [1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 15, 20, 30, 50, 100, 200, 300]
  // NaN en bout de suite = ∞/∞ par dépassement de capacité (e^x / x^5) : on l'ignore
  const brut = suite(f, a, cote, ks)
  const kv = brut.map((v, i) => [ks[i], v]).filter(([, v]) => !Number.isNaN(v))
  const vals = kv.map(([, v]) => v)
  const kQueue = kv.slice(-6).map(([k]) => k)
  const dernier = vals[vals.length - 1]
  if (dernier === Infinity || dernier === -Infinity) {
    const avant = vals.slice(-4, -1).filter(Number.isFinite)
    if (avant.every((w) => signe(w) === signe(dernier))) return { valeur: dernier > 0 ? '+inf' : '-inf', sure: true }
  }
  const queue = vals.slice(-6)
  if (queue.length === 6 && queue.every((w) => Number.isFinite(w))) {
    const s = signe(queue[5])
    const memeSigne = queue.every((w) => signe(w) === s && s !== 0)
    const inc = queue.slice(1).map((w, i) => Math.abs(w - queue[i]))
    if (memeSigne && divergeLentement(queue, kQueue)) return { valeur: s > 0 ? '+inf' : '-inf', sure: true }
    // tend lentement vers 0 : 1/f diverge (1/ln x en +∞ ou en 0⁺)
    if (memeSigne && divergeLentement(queue.map((w) => 1 / w), kQueue)) return { valeur: 0, sure: true }
    // oscillation d'une fonction trigonométrique
    if (ctx.trigo) {
      const ds = inc.length
      let changements = 0
      for (let i = 2; i < queue.length; i++) if ((queue[i] - queue[i - 1]) * (queue[i - 1] - queue[i - 2]) < 0) changements++
      if (changements >= 2 && ds > 0) return { valeur: 'aucune', sure: true }
    }
  }
  return { valeur: 'inconnue', sure: false }
}

/** Limite de f en a (±Infinity pour l'infini), du côté donné (ignoré en ±∞). */
export function limite(ctx: ContexteLimite, a: number, cote: Cote): Limite {
  if (ctx.fraction) return limiteRationnelle(ctx.fraction, a, cote)
  return limiteNumerique(ctx, a, cote)
}

/** Texte anglais de la limite, pour Wolfram|Alpha. */
export function questionLimite(texte: string, a: number, cote: Cote): string {
  if (a === Infinity) return `limit of ${texte} as x -> infinity`
  if (a === -Infinity) return `limit of ${texte} as x -> -infinity`
  return `limit of ${texte} as x -> ${a}${cote === 'droite' ? '+' : '-'}`
}
