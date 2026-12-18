import { approxTex } from './ecriture'
import type { Fx } from './compilation'

/** Outils numériques : méthode de Brent, reconnaissance de valeurs exactes. */

/**
 * Zéro de f sur [a ; b] avec f(a)·f(b) ≤ 0 (méthode de Brent). Renvoie NaN si l'encadrement n'est pas valable.
 */
export function brent(f: Fx, a: number, b: number, fa = f(a), fb = f(b)): number {
  if (!(Number.isFinite(fa) && Number.isFinite(fb))) return NaN
  if (fa === 0) return a
  if (fb === 0) return b
  if (fa * fb > 0) return NaN
  let c = a
  let fc = fa
  let d = b - a
  let e = d
  for (let iter = 0; iter < 200; iter++) {
    if (fb * fc > 0) {
      c = a
      fc = fa
      d = b - a
      e = d
    }
    if (Math.abs(fc) < Math.abs(fb)) {
      a = b
      b = c
      c = a
      fa = fb
      fb = fc
      fc = fa
    }
    const tol = 2 * Number.EPSILON * Math.abs(b) + 1e-300
    const m = 0.5 * (c - b)
    if (Math.abs(m) <= tol || fb === 0) return b
    if (Math.abs(e) >= tol && Math.abs(fa) > Math.abs(fb)) {
      let p: number
      let q: number
      const s = fb / fa
      if (a === c) {
        p = 2 * m * s
        q = 1 - s
      } else {
        const qq = fa / fc
        const r = fb / fc
        p = s * (2 * m * qq * (qq - r) - (b - a) * (r - 1))
        q = (qq - 1) * (r - 1) * (s - 1)
      }
      if (p > 0) q = -q
      else p = -p
      if (2 * p < Math.min(3 * m * q - Math.abs(tol * q), Math.abs(e * q))) {
        e = d
        d = p / q
      } else {
        d = m
        e = m
      }
    } else {
      d = m
      e = m
    }
    a = b
    fa = fb
    b += Math.abs(d) > tol ? d : m > 0 ? tol : -tol
    fb = f(b)
    if (!Number.isFinite(fb)) return NaN
  }
  return b
}

/** Fraction p/q approchant v (fractions continues), q ≤ qMax, ou null. */
export function fraction(v: number, qMax = 10000, tol = 1e-12): [number, number] | null {
  if (!Number.isFinite(v)) return null
  const signe = v < 0 ? -1 : 1
  const x = Math.abs(v)
  let h0 = 1
  let h1 = 0
  let k0 = 0
  let k1 = 1
  let r = x
  for (let i = 0; i < 40; i++) {
    const a = Math.floor(r)
    const h2 = a * h0 + h1
    const k2 = a * k0 + k1
    if (k2 > qMax) break
    h1 = h0
    h0 = h2
    k1 = k0
    k0 = k2
    if (Math.abs(x - h0 / k0) <= tol * Math.max(1, x)) return [signe * h0, k0]
    const f = r - a
    if (f < 1e-15) break
    r = 1 / f
  }
  return null
}

const fracTex = (p: number, q: number): string => {
  if (q === 1) return String(p)
  return `${p < 0 ? '-' : ''}\\frac{${Math.abs(p)}}{${q}}`
}

const SANS_CARRE = [2, 3, 5, 6, 7, 10, 11, 13, 14, 15, 17, 19, 21, 22, 23, 26, 29, 30]

/** a + b√m sur d, mis en forme. */
export function texRadical(a: number, b: number, m: number, d: number): string {
  const rad = (k: number): string => (k === 1 ? `\\sqrt{${m}}` : `${k}\\sqrt{${m}}`)
  let num: string
  if (a === 0) num = (b < 0 ? '-' : '') + rad(Math.abs(b))
  else num = `${a} ${b < 0 ? '-' : '+'} ${rad(Math.abs(b))}`
  if (d === 1) return num
  if (a === 0) return `${b < 0 ? '-' : ''}\\frac{${rad(Math.abs(b))}}{${d}}`
  return `\\frac{${num}}{${d}}`
}

const pgcd = (a: number, b: number): number => {
  a = Math.abs(a)
  b = Math.abs(b)
  while (b) [a, b] = [b, a % b]
  return a
}

/**
 * Reconnaît une valeur exacte simple (entier, fraction, (a + b√m)/d, kπ/q, e^(p/q), ln(p/q)) ; null si rien de sûr.
 * `tol` relative : n'utiliser que sur des valeurs déjà affinées (Brent) ou exactes.
 */
export function reconnaitre(v: number, tol = 1e-10): string | null {
  if (!Number.isFinite(v)) return null
  const echelle = Math.max(1, Math.abs(v))
  if (Math.abs(v) < tol) return '0'
  const r = Math.round(v)
  if (Math.abs(v - r) <= tol * echelle && Math.abs(r) < 1e9) return String(r)
  const fr = fraction(v, 24, tol)
  if (fr) return fracTex(fr[0], fr[1])
  // multiples rationnels de π
  const fp = fraction(v / Math.PI, 12, tol)
  if (fp && Math.abs(fp[0]) <= 48) {
    const [p, q] = fp
    const num = Math.abs(p) === 1 ? '\\pi' : `${Math.abs(p)}\\pi`
    return `${p < 0 ? '-' : ''}${q === 1 ? num : `\\frac{${num}}{${q}}`}`
  }
  // (a + b√m)/d
  for (const m of SANS_CARRE) {
    const s = Math.sqrt(m)
    for (let d = 1; d <= 12; d++) {
      for (let b = 1; b <= 8; b++) {
        for (const sb of [1, -1]) {
          const a = v * d - sb * b * s
          const ar = Math.round(a)
          if (Math.abs(a - ar) <= tol * echelle * d && Math.abs(ar) <= 60) {
            const g = pgcd(pgcd(ar, b), d)
            if (g !== 1) continue // forme non réduite : une autre itération la donnera réduite
            return texRadical(ar, sb * b, m, d)
          }
        }
      }
    }
  }
  // e^(p/q) et ln(p/q)
  const fl = fraction(Math.exp(v), 12, tol)
  if (fl && fl[0] > 0 && fl[0] <= 200) {
    const [p, q] = fl
    return q === 1 ? `\\ln\\left(${p}\\right)` : `\\ln\\left(\\frac{${p}}{${q}}\\right)`
  }
  if (v > 0) {
    const fx = fraction(Math.log(v), 6, tol)
    if (fx && fx[0] !== 0 && Math.abs(fx[0]) <= 12) {
      const [p, q] = fx
      const exp = q === 1 ? String(p) : `\\frac{${p}}{${q}}`
      return exp === '1' ? 'e' : `e^{${exp}}`
    }
  }
  return null
}

/** LaTeX d'une valeur : exacte si reconnue, sinon « \approx … ». */
export function valeurTex(v: number, exacte?: string | null): string {
  if (exacte) return exacte
  const r = reconnaitre(v)
  return r ?? approxTex(v)
}

/** Arrondit une valeur reconnue à sa valeur exacte (pour éviter 0.9999999). */
export function nettoyer(v: number, tol = 1e-9): number {
  const r = Math.round(v)
  if (Math.abs(v - r) <= tol * Math.max(1, Math.abs(v))) return r
  return v
}
