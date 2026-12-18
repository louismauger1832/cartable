import { contientX, nomFonction, sansParentheses, valeurConstante, type Noeud } from './noeuds'
import { brent, fraction, reconnaitre, texRadical } from './numerique'
import { approxTex } from './ecriture'

/**
 * Polynômes (coefficients croissants : c[i] devant x^i) et fractions rationnelles P/Q extraites d'un arbre.
 * Racines exactes par le théorème des racines rationnelles (entiers exacts en BigInt) puis formule du second degré,
 * le reste numériquement (intervalles de monotonie : aucune racine réelle oubliée).
 */
export type Poly = number[]
export interface Fraction {
  num: Poly
  den: Poly
}

export function nettoyerPoly(p: Poly): Poly {
  const m = Math.max(...p.map(Math.abs), 0)
  const q = p.map((c) => (Math.abs(c) <= 1e-14 * m ? 0 : c))
  while (q.length > 1 && q[q.length - 1] === 0) q.pop()
  return q.length ? q : [0]
}

export const degre = (p: Poly): number => {
  const q = nettoyerPoly(p)
  return q.length === 1 && q[0] === 0 ? -Infinity : q.length - 1
}

export function ajouter(a: Poly, b: Poly, s = 1): Poly {
  const r: Poly = []
  for (let i = 0; i < Math.max(a.length, b.length); i++) r.push((a[i] ?? 0) + s * (b[i] ?? 0))
  return nettoyerPoly(r)
}

export function multiplier(a: Poly, b: Poly): Poly {
  const r: Poly = new Array(a.length + b.length - 1).fill(0)
  for (let i = 0; i < a.length; i++) for (let j = 0; j < b.length; j++) r[i + j] += a[i] * b[j]
  return nettoyerPoly(r)
}

export const deriverPoly = (p: Poly): Poly => nettoyerPoly(p.length <= 1 ? [0] : p.slice(1).map((c, i) => c * (i + 1)))

export function evaluerPoly(p: Poly, x: number): number {
  let s = 0
  for (let i = p.length - 1; i >= 0; i--) s = s * x + p[i]
  return s
}

const egaux = (a: Poly, b: Poly): boolean => a.length === b.length && a.every((c, i) => c === b[i])

/** Degré total maximal accepté (verdict v1) : au-delà, on renonce plutôt que de figer la fenêtre. */
export const DEGRE_MAX = 60

/**
 * Exposant entier maximal développé (verdict v2, M3) : (x−2)^40 développé a des coefficients ≈ 1,6e18, arrondis en
 * flottant ; au-delà, la puissance reste symbolique (dérivée mathjs 40(x−2)^39, zéros par facteurs).
 */
export const EXPOSANT_MAX = 30

const degreFraction = (f: Fraction): number => Math.max(f.num.length, f.den.length) - 1

/**
 * P/Q si l'arbre est une fraction rationnelle en x (exposants entiers constants) de degré total ≤ DEGRE_MAX,
 * sinon null.
 */
export function fractionDe(arbre: Noeud): Fraction | null {
  const r = fractionInterne(arbre)
  return r && degreFraction(r) <= DEGRE_MAX ? r : null
}

function fractionInterne(arbre: Noeud): Fraction | null {
  const n = sansParentheses(arbre)
  if (!contientX(n)) {
    const v = valeurConstante(n)
    return Number.isFinite(v) ? { num: [v], den: [1] } : null
  }
  if (n.type === 'SymbolNode') return n.name === 'x' ? { num: [0, 1], den: [1] } : null
  if (n.type !== 'OperatorNode' || !n.args) return null
  const fr = n.args.map(fractionDe)
  if (n.fn === 'pow') {
    const a = fr[0]
    const e = valeurConstante(n.args[1])
    if (!a || !Number.isInteger(e) || Math.abs(e) > EXPOSANT_MAX || degreFraction(a) * Math.abs(e) > DEGRE_MAX) return null
    let r: Fraction = { num: [1], den: [1] }
    for (let i = 0; i < Math.abs(e); i++) r = { num: multiplier(r.num, a.num), den: multiplier(r.den, a.den) }
    return e < 0 ? { num: r.den, den: r.num } : r
  }
  if (fr.some((f) => f === null)) return null
  const [a, b] = fr as Fraction[]
  switch (n.fn) {
    case 'unaryMinus':
      return { num: a.num.map((c) => -c), den: a.den }
    case 'unaryPlus':
      return a
    case 'add':
    case 'subtract': {
      const s = n.fn === 'add' ? 1 : -1
      if (egaux(a.den, b.den)) return { num: ajouter(a.num, b.num, s), den: a.den }
      return { num: ajouter(multiplier(a.num, b.den), multiplier(b.num, a.den), s), den: multiplier(a.den, b.den) }
    }
    case 'multiply':
      return { num: multiplier(a.num, b.num), den: multiplier(a.den, b.den) }
    case 'divide':
      if (degre(b.num) === -Infinity) return null
      return { num: multiplier(a.num, b.den), den: multiplier(a.den, b.num) }
    default:
      return null
  }
}

/** Normalise : dénominateur unitaire si constant. */
export function normaliserFraction(f: Fraction): Fraction {
  const den = nettoyerPoly(f.den)
  const num = nettoyerPoly(f.num)
  if (den.length === 1) return { num: num.map((c) => c / den[0]), den: [1] }
  const dom = den[den.length - 1]
  return { num: num.map((c) => c / dom), den: den.map((c) => c / dom) }
}

/** Divise p par (x - a) ; renvoie quotient et reste. */
export function diviserPar(p: Poly, a: number): { q: Poly; r: number } {
  const n = p.length - 1
  if (n < 1) return { q: [0], r: p[0] ?? 0 }
  const q: Poly = new Array(n).fill(0)
  let acc = p[n]
  for (let i = n - 1; i >= 0; i--) {
    q[i] = acc
    acc = acc * a + p[i]
  }
  return { q, r: acc }
}

/** Multiplicité de a comme racine de p (tolérance relative), et le polynôme restant. */
export function multiplicite(p: Poly, a: number): { m: number; reste: Poly } {
  let reste = nettoyerPoly(p)
  let m = 0
  while (reste.length > 1) {
    const echelle = reste.reduce((s, c, i) => s + Math.abs(c) * Math.abs(a) ** i, 0)
    const { q, r } = diviserPar(reste, a)
    if (Math.abs(r) > 1e-9 * echelle) break
    reste = nettoyerPoly(q)
    m++
  }
  return { m, reste }
}

// ——— Racines ———

export interface RacinePoly {
  valeur: number
  tex: string
  exacte: boolean
  multiplicite: number
}

const absB = (a: bigint): bigint => (a < 0n ? -a : a)
const pgcdB = (a: bigint, b: bigint): bigint => {
  a = absB(a)
  b = absB(b)
  while (b) [a, b] = [b, a % b]
  return a
}

/** Coefficients entiers proportionnels à p, si tous les coefficients sont rationnels « simples ». */
function entiers(p: Poly): bigint[] | null {
  const fr = p.map((c) => fraction(c, 10000, 1e-12))
  if (fr.some((f) => f === null)) return null
  let ppcm = 1n
  for (const f of fr as [number, number][]) {
    const q = BigInt(f[1])
    ppcm = (ppcm * q) / pgcdB(ppcm, q)
  }
  const r = (fr as [number, number][]).map(([a, q]) => (BigInt(a) * ppcm) / BigInt(q))
  const g = r.reduce((s, c) => pgcdB(s, c), 0n)
  return g > 1n ? r.map((c) => c / g) : r
}

function diviseurs(n: bigint): bigint[] | null {
  n = absB(n)
  if (n === 0n) return [0n]
  if (n > 10_000_000n) return null
  const r: bigint[] = []
  for (let d = 1n; d * d <= n; d++) {
    if (n % d === 0n) {
      r.push(d)
      if (d * d !== n) r.push(n / d)
    }
  }
  return r
}

/** p(num/den)·den^deg, exact. */
function valeurExacte(c: bigint[], num: bigint, den: bigint): bigint {
  const n = c.length - 1
  let s = 0n
  for (let i = 0; i <= n; i++) s += c[i] * num ** BigInt(i) * den ** BigInt(n - i)
  return s
}

/** Divise c (entiers) par (den·x - num), division exacte supposée. */
function deflater(c: bigint[], num: bigint, den: bigint): bigint[] {
  const n = c.length - 1
  const q: bigint[] = new Array(n).fill(0n)
  // c = (den x - num)·q ; on résout du haut vers le bas
  let reste = [...c]
  for (let i = n; i >= 1; i--) {
    const qi = reste[i] / den
    q[i - 1] = qi
    reste[i] -= qi * den
    reste[i - 1] += qi * num
  }
  return q
}

const texFrac = (p: bigint, q: bigint): string => {
  const g = pgcdB(p, q)
  p /= g
  q /= g
  if (q < 0n) {
    p = -p
    q = -q
  }
  if (q === 1n) return p.toString()
  return `${p < 0n ? '-' : ''}\\frac{${absB(p)}}{${q}}`
}

function racinesEntieres(c: bigint[]): { racines: RacinePoly[]; reste: bigint[] } {
  const racines: RacinePoly[] = []
  let p = [...c]
  // racine 0
  let m0 = 0
  while (p.length > 1 && p[0] === 0n) {
    p = p.slice(1)
    m0++
  }
  if (m0) racines.push({ valeur: 0, tex: '0', exacte: true, multiplicite: m0 })
  if (p.length <= 2) return { racines, reste: p }
  const dp = diviseurs(p[0])
  const dq = diviseurs(p[p.length - 1])
  if (!dp || !dq) return { racines, reste: p }
  const vus = new Set<string>()
  for (const a of dp)
    for (const b of dq)
      for (const s of [1n, -1n]) {
        let num = s * a
        let den = b
        const g = pgcdB(num, den)
        num /= g
        den /= g
        const cle = `${num}/${den}`
        if (vus.has(cle)) continue
        vus.add(cle)
        let m = 0
        while (p.length > 1 && valeurExacte(p, num, den) === 0n) {
          p = deflater(p, num, den)
          m++
        }
        if (m) racines.push({ valeur: Number(num) / Number(den), tex: texFrac(num, den), exacte: true, multiplicite: m })
        if (p.length <= 2) return { racines, reste: p }
      }
  return { racines, reste: p }
}

function racineCarreeEntiere(n: bigint): bigint {
  if (n < 2n) return n
  let x = BigInt(Math.floor(Math.sqrt(Number(n))))
  while (x * x > n) x--
  while ((x + 1n) * (x + 1n) <= n) x++
  return x
}

/** Second degré exact : c = [c0, c1, c2] entiers. */
function secondDegre(c: bigint[]): RacinePoly[] {
  const [cc, b, a] = c
  const delta = b * b - 4n * a * cc
  if (delta < 0n) return []
  if (delta === 0n) {
    const v = Number(-b) / Number(2n * a)
    return [{ valeur: v, tex: texFrac(-b, 2n * a), exacte: true, multiplicite: 2 }]
  }
  const r = racineCarreeEntiere(delta)
  const vals = [(-Number(b) - Math.sqrt(Number(delta))) / (2 * Number(a)), (-Number(b) + Math.sqrt(Number(delta))) / (2 * Number(a))]
  if (r * r === delta) {
    return [
      { valeur: vals[0], tex: texFrac(-b - r, 2n * a), exacte: true, multiplicite: 1 },
      { valeur: vals[1], tex: texFrac(-b + r, 2n * a), exacte: true, multiplicite: 1 }
    ].sort((u, v) => u.valeur - v.valeur)
  }
  // Δ = k²·m, m sans facteur carré (si Δ raisonnable)
  let k = 1n
  let m = delta
  if (delta < 1_000_000_000_000n) {
    for (let d = 2n; d * d <= m; d++) {
      while (m % (d * d) === 0n) {
        m /= d * d
        k *= d
      }
    }
  }
  let num = -b
  let coef = k
  let den = 2n * a
  if (den < 0n) {
    num = -num
    den = -den
    coef = -coef
  }
  const g = pgcdB(pgcdB(num, coef), den)
  num /= g
  coef /= g
  den /= g
  const racines = [-1n, 1n].map((s) => {
    const bb = Number(s * absB(coef))
    return {
      valeur: (Number(num) + bb * Math.sqrt(Number(m))) / Number(den),
      tex: texRadical(Number(num), bb, Number(m), Number(den)),
      exacte: true,
      multiplicite: 1
    }
  })
  return racines.sort((u, v) => u.valeur - v.valeur)
}

/** Racines réelles numériques (intervalles de monotonie, récursif sur les dérivées). */
export function racinesNumeriques(p: Poly): { valeur: number; multiplicite: number }[] {
  p = nettoyerPoly(p)
  const n = p.length - 1
  if (n <= 0) return []
  if (n === 1) return [{ valeur: -p[0] / p[1], multiplicite: 1 }]
  if (n === 2) {
    const [c, b, a] = p
    const d = b * b - 4 * a * c
    const echelle = b * b + Math.abs(4 * a * c)
    if (Math.abs(d) <= 1e-12 * echelle) return [{ valeur: -b / (2 * a), multiplicite: 2 }]
    if (d < 0) return []
    const q = -0.5 * (b + Math.sign(b || 1) * Math.sqrt(d))
    const r = [q / a, c / q].sort((u, v) => u - v)
    return r.map((valeur) => ({ valeur, multiplicite: 1 }))
  }
  const borne = 1 + Math.max(...p.slice(0, n).map((c) => Math.abs(c / p[n])))
  const crit = racinesNumeriques(deriverPoly(p)).map((r) => r.valeur)
  const f = (x: number): number => evaluerPoly(p, x)
  const echelle = (x: number): number => p.reduce((s, c, i) => s + Math.abs(c) * Math.abs(x) ** i, 0)
  const res: { valeur: number; multiplicite: number }[] = []
  const pts = [-borne, ...crit.filter((c) => c > -borne && c < borne), borne]
  for (const c of crit) {
    if (Math.abs(f(c)) <= 1e-10 * echelle(c)) {
      const { m } = multiplicite(p, c)
      res.push({ valeur: c, multiplicite: Math.max(2, m) })
    }
  }
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i]
    const b = pts[i + 1]
    const fa = f(a)
    const fb = f(b)
    if (fa * fb < 0) {
      const r = brent(f, a, b, fa, fb)
      if (Number.isFinite(r) && !res.some((x) => Math.abs(x.valeur - r) <= 1e-9 * Math.max(1, Math.abs(r))))
        res.push({ valeur: r, multiplicite: 1 })
    }
  }
  return res.sort((u, v) => u.valeur - v.valeur)
}

/** Toutes les racines réelles de p, exactes quand c'est possible. `toutesExactes` : aucune valeur seulement approchée. */
export function racinesPolynome(pBrut: Poly): { racines: RacinePoly[]; toutesExactes: boolean } {
  const p = nettoyerPoly(pBrut)
  if (p.length <= 1) return { racines: [], toutesExactes: true }
  const ent = entiers(p)
  const racines: RacinePoly[] = []
  let reste: Poly | null = p
  if (ent) {
    const { racines: r, reste: c } = racinesEntieres(ent)
    racines.push(...r)
    if (c.length === 2) {
      racines.push({ valeur: Number(-c[0]) / Number(c[1]), tex: texFrac(-c[0], c[1]), exacte: true, multiplicite: 1 })
      reste = null
    } else if (c.length === 3) {
      racines.push(...secondDegre(c))
      reste = null
    } else if (c.length <= 1) reste = null
    else reste = c.map(Number)
  }
  let toutesExactes = true
  if (reste) {
    for (const r of racinesNumeriques(reste)) {
      if (racines.some((x) => Math.abs(x.valeur - r.valeur) <= 1e-9 * Math.max(1, Math.abs(r.valeur)))) continue
      const exact = reconnaitre(r.valeur, 1e-11)
      if (!exact) toutesExactes = false
      racines.push({ valeur: r.valeur, tex: exact ?? approxTex(r.valeur), exacte: exact !== null, multiplicite: r.multiplicite })
    }
  }
  racines.sort((u, v) => u.valeur - v.valeur)
  return { racines, toutesExactes }
}

/** Vrai si l'arbre ne contient que + - * / et des puissances entières (fraction rationnelle). */
export const estRationnelle = (n: Noeud): boolean => fractionDe(n) !== null

/** Nom de fonction (réexport utile aux autres modules). */
export { nomFonction }
