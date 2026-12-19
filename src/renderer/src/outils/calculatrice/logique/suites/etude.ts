import type { EchecSuite, EtudeSuite, Nature, Sens, Suite, Terme } from './contrat'
import type { Valeur } from '../fonctions/contrat'
import { compiler } from '../fonctions/compilation'
import { approxTex, nombreTex } from '../fonctions/ecriture'
import { etudierArbre } from '../fonctions/etude'
import { expressionDe } from '../fonctions/expression'
import { limite } from '../fonctions/limites'
import {
  contientTrigo,
  contientX,
  cst,
  moins,
  nomFonction,
  paren,
  plus,
  sansParentheses,
  sym,
  valeurConstante,
  type Noeud
} from '../fonctions/noeuds'
import { fraction, reconnaitre } from '../fonctions/numerique'
import {
  degre,
  evaluerPoly,
  fractionDe,
  nettoyerPoly,
  normaliserFraction,
  racinesNumeriques,
  type Fraction
} from '../fonctions/polynome'
import { zerosArbre } from '../fonctions/racines'
import { estimerLimite, estimerSens, plage } from './estimation'
import { contientSymbole, infos, renommer, texteWolfram, type Info } from './lecture'

/**
 * Étude d'une suite (J5b). Ce qui est établi sur la forme est `certain` (nature, sens et limite des suites
 * arithmétiques, géométriques et arithmético-géométriques ; sens d'une suite explicite par le signe de uₙ₊₁ − uₙ ou
 * par les variations de x ↦ u(x) ; limite d'une explicite par les limites de J5a en +∞) ; le reste est estimé sur les
 * termes calculés (`certain: false` + échec Wolfram). Ne lève jamais d'exception.
 */

/** Termes calculés pour les estimations (au moins), quel que soit le nombre affiché. */
const TERMES_ESTIMATION = 200
/** Nombre de termes affichés au plus. */
const TERMES_MAX = 10_000
/** Rangs vérifiés un à un au plus (extension du sens vers n0). */
const VERIF_MAX = 100_000
/** Rang au-delà duquel on ne conclut plus sur le signe (précision des flottants). */
const RANG_LOIN = 1e12

type SensCalcule = { valeur: Sens; aPartirDe: number; certain: boolean }
type LimiteCalculee = { valeur: Valeur; tex: string; certain: boolean }

const signe = (v: number): number => (v > 0 ? 1 : v < 0 ? -1 : 0)

/** LaTeX exact d'une valeur simple (entier, fraction, radical, π, e…), sinon « \approx … ». */
export function texValeur(v: number): string {
  if (!Number.isFinite(v)) return nombreTex(v)
  if (Number.isInteger(v)) return String(v)
  const f = fraction(v, 1000, 1e-12)
  if (f) return `${f[0] < 0 ? '-' : ''}\\frac{${Math.abs(f[0])}}{${f[1]}}`
  return reconnaitre(v, 1e-12) ?? approxTex(v)
}

/** Arrondit les valeurs presque entières (0,30000000000000004 → 0,3 reste, 5,999999999 → 6). */
function propre(v: number): number {
  const r = Math.round(v)
  if (Math.abs(v - r) <= 1e-12 * Math.max(1, Math.abs(v))) return r === 0 ? 0 : r
  const f = fraction(v, 1000, 1e-13)
  return f ? f[0] / f[1] : v
}

export function texLimite(v: Valeur): string {
  if (v === '+inf') return '+\\infty'
  if (v === '-inf') return '-\\infty'
  if (v === 'aucune') return '\\text{pas de limite}'
  if (v === 'inconnue') return '?'
  return texValeur(v)
}

const sensDeSigne = (s: number): Sens => (s > 0 ? 'croissante' : s < 0 ? 'decroissante' : 'constante')

/* ---------- Forme géométrique c·qⁿ (explicite) ---------- */

interface Geo {
  c: number
  q: number
}

/** Coefficients a, b si l'arbre vaut a·x + b (a, b constants), sinon null. */
function affine(n: Noeud): [number, number] | null {
  const fr = fractionDe(n)
  if (!fr) return null
  const f = normaliserFraction(fr)
  if (degre(f.den) > 0) return null
  const P = nettoyerPoly(f.num)
  if (P.length > 2) return null
  return [P[1] ?? 0, P[0]]
}

/** c·qˣ si l'arbre est un produit / quotient de constantes, de bᵃˣ⁺ᵝ (b constant) et de e^(αx+β) ; sinon null. */
function geometrique(arbre: Noeud): Geo | null {
  const n = sansParentheses(arbre)
  if (!contientX(n)) {
    const v = valeurConstante(n)
    return Number.isFinite(v) ? { c: v, q: 1 } : null
  }
  if (n.type === 'OperatorNode' && n.args) {
    const [a, b] = n.args
    switch (n.fn) {
      case 'unaryMinus': {
        const g = geometrique(a)
        return g && { c: -g.c, q: g.q }
      }
      case 'unaryPlus':
        return geometrique(a)
      case 'multiply':
      case 'divide': {
        const ga = geometrique(a)
        const gb = geometrique(b)
        if (!ga || !gb) return null
        if (n.fn === 'multiply') return { c: ga.c * gb.c, q: ga.q * gb.q }
        if (gb.c === 0 || gb.q === 0) return null
        return { c: ga.c / gb.c, q: ga.q / gb.q }
      }
      case 'pow': {
        if (contientX(a)) return null
        const base = valeurConstante(a)
        const e = affine(b)
        if (!e || !Number.isFinite(base) || base === 0) return null
        const [alpha, beta] = e
        if (base < 0 && !(Number.isInteger(alpha) && Number.isInteger(beta))) return null
        return { c: base ** beta, q: base ** alpha }
      }
    }
  }
  if (n.type === 'FunctionNode' && nomFonction(n) === 'exp' && n.args?.length === 1) {
    const e = affine(n.args[0])
    return e && { c: Math.exp(e[1]), q: Math.exp(e[0]) }
  }
  return null
}

/** Sens et limite de c·qⁿ⁻ᵏ (certains). */
function sensGeometrique(c: number, q: number, n0: number): SensCalcule {
  if (c === 0 || q === 1) return { valeur: 'constante', aPartirDe: n0, certain: true }
  if (q === 0) return { valeur: 'constante', aPartirDe: n0 + 1, certain: true }
  if (q < 0) return { valeur: 'non monotone', aPartirDe: n0, certain: true }
  return { valeur: sensDeSigne(signe(c) * signe(q - 1)), aPartirDe: n0, certain: true }
}

function limiteGeometrique(c: number, q: number): Valeur {
  if (c === 0 || Math.abs(q) < 1) return 0
  if (q === 1) return propre(c)
  if (q > 1) return c > 0 ? '+inf' : '-inf'
  return 'aucune'
}

/* ---------- Signe d'une fraction rationnelle sur les entiers ≥ n0 ---------- */

/**
 * Signe constant de g = P/Q pour les entiers n ≥ aPartirDe (le plus petit possible, ≥ n0), au-delà de toutes les
 * racines réelles de P et Q (et des valeurs interdites `interdits`) ; null si trop loin. `existe(j)` : le rang j
 * compte (termes définis).
 */
function signeFraction(
  g: Fraction,
  n0: number,
  interdits: number[],
  existe: (j: number) => boolean
): { signe: number; aPartirDe: number } | null {
  const f = normaliserFraction(g)
  const P = nettoyerPoly(f.num)
  const Q = nettoyerPoly(f.den)
  if (degre(P) === -Infinity) return { signe: 0, aPartirDe: premierExistant(n0, existe) }
  const racines = [...racinesNumeriques(P), ...racinesNumeriques(Q)].map((r) => r.valeur).concat(interdits)
  const M = racines.length ? Math.max(...racines) : -Infinity
  let depart = Math.max(n0, Math.floor(M) + 1)
  // au-delà de 1e12, les rangs voisins ne se distinguent plus assez en flottant pour conclure
  if (!Number.isFinite(depart) || depart > RANG_LOIN) return null
  const signeEn = (j: number): number => {
    const p = evaluerPoly(P, j)
    const echelle = P.reduce((s, c, i) => s + Math.abs(c) * Math.abs(j) ** i, 0)
    if (Math.abs(p) <= 1e-12 * echelle) return 0
    const q = evaluerPoly(Q, j)
    return q === 0 ? NaN : signe(p) * signe(q)
  }
  const s = signeEn(depart)
  if (!(s === 1 || s === -1)) return null
  // retour vers n0 rang par rang, borné : si la borne est atteinte, le rang trouvé reste vrai (seulement pas minimal)
  for (let k = 0; depart > n0 && k < VERIF_MAX; k++) {
    const j = depart - 1
    const sj = signeEn(j)
    if (!existe(j) || Number.isNaN(sj) || (sj !== 0 && sj !== s)) break
    depart = j
  }
  return { signe: s, aPartirDe: depart }
}

function premierExistant(n0: number, existe: (j: number) => boolean): number {
  for (let j = n0; j < n0 + 1000; j++) if (existe(j)) return j
  return n0
}

/* ---------- Étude ---------- */

class Collecte {
  readonly echecs: EchecSuite[] = []
  ajouter(point: EchecSuite['point'], raison: string, questionWolfram: string): void {
    if (!this.echecs.some((e) => e.point === point)) this.echecs.push({ point, raison, questionWolfram })
  }
}

const rangTex = (n: number): string => String(n)

/** Rangs où l'on vérifie qu'une base variable reste positive : n0 … n0 + 200, puis 10¹ … 10⁸. */
function rangsControle(n0: number): number[] {
  const r: number[] = []
  for (let j = n0; j <= n0 + 200; j++) r.push(j)
  for (let k = 1; k <= 8; k++) if (10 ** k > n0 + 200) r.push(10 ** k)
  return r
}

/**
 * Contient une puissance à exposant variable dont la base peut être négative ou nulle aux rangs n ≥ n0 ((−1)ⁿ,
 * (1 − n)ⁿ…) : x ↦ u(x) n'a alors pas de sens entre les entiers, ses limites de J5a non plus.
 */
function puissanceRisquee(n: Noeud, n0: number): boolean {
  const s = sansParentheses(n)
  if (s.type === 'OperatorNode' && s.fn === 'pow' && s.args && contientX(s.args[1])) {
    const b = s.args[0]
    if (!contientX(b)) {
      if (!(valeurConstante(b) > 0)) return true
    } else {
      try {
        const B = compiler(b)
        if (rangsControle(n0).some((j) => !(B(j) > 0))) return true
      } catch {
        return true
      }
    }
  }
  if (s.content) return puissanceRisquee(s.content, n0)
  return (s.args ?? []).some((a) => puissanceRisquee(a, n0))
}

/** Sens d'une explicite par les variations de x ↦ u(x) (J5a), étendu vers n0 terme à terme ; null si incertain. */
function sensParVariations(info: Info, n0: number): SensCalcule | null {
  const e = etudierArbre(expressionDe(info.arbreX), info.arbreX)
  if (e.echecs.some((x) => x.point === 'derivee' || x.point === 'variations' || x.point === 'definition')) return null
  const { noeuds, troncons } = e.variations
  const last = troncons.length - 1
  if (last < 0 || noeuds[last + 1]?.x !== '+inf' || troncons[last].horsDf) return null
  const sensF = troncons[last].sens
  let i = last
  while (i > 0 && troncons[i - 1].sens === sensF && !troncons[i - 1].horsDf && !noeuds[i].interdit) i--
  const a = noeuds[i].x
  let depart: number
  if (a === '-inf') depart = n0
  else if (a === '+inf') return null
  else depart = Math.max(n0, noeuds[i].interdit && Number.isInteger(a) ? a + 1 : Math.ceil(a))
  if (depart > RANG_LOIN) return null
  const s = sensF === 'monte' ? 1 : sensF === 'descend' ? -1 : 0
  // extension vers n0 : uⱼ₊₁ − uⱼ du même signe (ou nul), bornée (le rang trouvé reste vrai)
  for (let k = 0; depart > n0 && k < VERIF_MAX; k++) {
    const j = depart - 1
    const a0 = info.brut(j)
    const a1 = info.brut(j + 1)
    if (!Number.isFinite(a0) || !Number.isFinite(a1)) break
    const d = a1 - a0
    const sj = Math.abs(d) <= 1e-12 * Math.max(1, Math.abs(a0)) ? 0 : signe(d)
    if (sj !== 0 && sj !== s) break
    depart = j
  }
  return { valeur: sensDeSigne(s), aPartirDe: depart, certain: true }
}

/** Points fixes de f (récurrente sans n) : solutions de f(x) = x. */
function pointsFixes(info: Info): { valeurs: number[]; tex: string[] } {
  const res = { valeurs: [] as number[], tex: [] as string[] }
  if (info.def.type !== 'recurrente' || info.avecN) return res
  try {
    const z = zerosArbre(moins(paren(info.arbreX), sym('x')), null)
    z.valeurs.forEach((v, i) => {
      const fv = info.F(v)
      if (!Number.isFinite(fv) || Math.abs(fv - v) > 1e-7 * Math.max(1, Math.abs(v))) return
      res.valeurs.push(v)
      res.tex.push(z.tex[i])
    })
  } catch {
    /* pas de points fixes trouvés */
  }
  return res
}

/**
 * Convergence lente vers un point fixe (uₙ₊₁ = uₙ/(1 + uₙ) → 0 en 1/n) : sur la seconde moitié des termes, suite
 * strictement monotone, d'un même côté du point fixe le plus proche dans le sens du mouvement, qui s'en rapproche.
 * Indice du point fixe, ou −1.
 */
function versPointFixe(R: Float64Array, fixes: number[]): number {
  const p = plage(R)
  if (p.arret !== 'fin' || p.fin - p.debut < 20 || fixes.length === 0) return -1
  const de = p.debut + Math.floor((p.fin - p.debut) / 2)
  const s = signe(R[de + 1] - R[de])
  if (s === 0) return -1
  for (let i = de + 1; i < p.fin; i++) if (signe(R[i] - R[i - 1]) !== s) return -1
  const v = R[p.fin - 1]
  let meilleur = -1
  fixes.forEach((f, i) => {
    if (s * (f - v) > 0 && (meilleur < 0 || s * (f - fixes[meilleur]) < 0)) meilleur = i
  })
  return meilleur
}

/** Limite estimée sur les termes ; rapprochée d'un point fixe quand elle en est très proche. */
function limiteEstimee(R: Float64Array, fixes: { valeurs: number[]; tex: string[] }): LimiteCalculee {
  const v = estimerLimite(R)
  if (v === 'inconnue') {
    const p = versPointFixe(R, fixes.valeurs)
    if (p >= 0) return { valeur: fixes.valeurs[p], tex: fixes.tex[p], certain: false }
  }
  if (typeof v !== 'number') return { valeur: v, tex: texLimite(v), certain: false }
  const i = fixes.valeurs.findIndex((p) => Math.abs(p - v) <= 1e-6 * Math.max(1, Math.abs(p)))
  if (i >= 0) return { valeur: fixes.valeurs[i], tex: fixes.tex[i], certain: false }
  const r = reconnaitre(v, 1e-9)
  const w = r !== null && /^-?\d+$/.test(r) ? Number(r) : v
  return { valeur: w, tex: r ?? approxTex(v), certain: false }
}

/** Nature, sens et limite établis sur la forme ; null pour ce qui ne l'est pas. */
interface Forme {
  nature: Nature
  sens: SensCalcule | null
  limite: LimiteCalculee | null
}

const exacte = (v: Valeur): LimiteCalculee => ({ valeur: v, tex: texLimite(v), certain: true })

function formeExplicite(info: Info, n0: number, R: Float64Array): Forme {
  const arbre = info.arbreX
  // arithmétique : a·n + b
  const af = affine(arbre)
  if (af) {
    const [a, b] = af
    const r = propre(a)
    return {
      nature: { type: 'arithmetique', raison: r, raisonTex: texValeur(r) },
      sens: { valeur: sensDeSigne(signe(r)), aPartirDe: n0, certain: true },
      limite: exacte(r > 0 ? '+inf' : r < 0 ? '-inf' : propre(b))
    }
  }
  // géométrique : c·qⁿ
  const g = geometrique(arbre)
  if (g && g.q !== 1 && Number.isFinite(g.q) && Number.isFinite(g.c)) {
    const q = propre(g.q)
    const c = g.c * g.q ** n0 // u(n0)
    return {
      nature: { type: 'geometrique', raison: q, raisonTex: texValeur(q) },
      sens: sensGeometrique(c, q, n0),
      limite: exacte(limiteGeometrique(c, q))
    }
  }
  const forme: Forme = { nature: { type: 'autre' }, sens: null, limite: null }
  const trigo = contientTrigo(arbre)
  const puissance = puissanceRisquee(arbre, n0)
  const risque = trigo || puissance
  // sens : signe de u(n+1) − u(n) pour une fraction rationnelle, sinon variations de x ↦ u(x)
  const fr = fractionDe(arbre)
  if (fr) {
    const d = fractionDe(moins(paren(renommer(arbre, 'x', () => paren(plus(sym('x'), cst(1))))), paren(arbre)))
    const interdits = racinesNumeriques(normaliserFraction(fr).den).map((r) => r.valeur)
    const existe = (j: number): boolean => Number.isFinite(info.brut(j)) && Number.isFinite(info.brut(j + 1))
    const sf = d ? signeFraction(d, n0, interdits, existe) : null
    if (sf) forme.sens = { valeur: sensDeSigne(sf.signe), aPartirDe: sf.aPartirDe, certain: true }
  } else if (!risque) {
    try {
      forme.sens = sensParVariations(info, n0)
    } catch {
      forme.sens = null
    }
  }
  // limite : celle de x ↦ u(x) en +∞ (J5a) quand elle est sûre et que u(x) n'a pas de piège entre les entiers ;
  // avec une fonction trigonométrique (cos(πn) = (−1)ⁿ, mais cos(πx) échantillonné en 10ᵏ vaut 1), seulement si les
  // termes calculés la confirment, et alors estimée
  if (!puissance) {
    const l = limite({ f: info.F, fraction: fr ? normaliserFraction(fr) : null, trigo }, Infinity, 'gauche')
    if (l.sure && l.valeur !== 'inconnue' && l.valeur !== 'aucune') {
      const v = typeof l.valeur === 'number' ? propre(l.valeur) : l.valeur
      // limite numérique de J5a (10 chiffres significatifs) : forme exacte reconnue à 1e-9 près (e, π, √2…)
      const tex = typeof v === 'number' ? (reconnaitre(v, 1e-9) ?? texValeur(v)) : texLimite(v)
      if (!trigo) forme.limite = { valeur: v, tex, certain: true }
      else if (confirmee(R, v)) forme.limite = { valeur: v, tex, certain: false }
    }
  }
  return forme
}

/** Les termes calculés vont vers v : écart à v qui diminue d'une tranche de 50 termes à la suivante (ou ±∞ net). */
function confirmee(R: Float64Array, v: Valeur): boolean {
  const L = R.length
  if (L < 150) return false
  for (let i = L - 150; i < L; i++) if (!Number.isFinite(R[i])) return false
  const tranche = (de: number, f: (x: number) => number, agreger: (a: number, b: number) => number, init: number): number => {
    let r = init
    for (let i = de; i < de + 50; i++) r = agreger(r, f(R[i]))
    return r
  }
  if (typeof v === 'number') {
    const ecart = (x: number): number => Math.abs(x - v)
    const a = tranche(L - 100, ecart, Math.max, 0)
    const b = tranche(L - 50, ecart, Math.max, 0)
    return b < a && b <= 0.1 * Math.max(1, Math.abs(v))
  }
  const s = v === '+inf' ? 1 : -1
  const id = (x: number): number => s * x
  return tranche(L - 50, id, Math.min, Infinity) > tranche(L - 100, id, Math.max, -Infinity) && tranche(L - 50, id, Math.min, Infinity) > 0
}

function formeRecurrente(info: Info, n0: number): Forme {
  const forme: Forme = { nature: { type: 'autre' }, sens: null, limite: null }
  const u0 = info.u0
  if (!info.avecN) {
    const af = affine(info.arbreX)
    if (!af) {
      // u0 point fixe exact de f (f(u0) = u0 en flottant, ex. √(2 + 2) = 2) : tous les termes sont égaux à u0
      if (info.F(u0) === u0) {
        forme.nature = { type: 'arithmetique', raison: 0, raisonTex: '0' }
        forme.sens = { valeur: 'constante', aPartirDe: n0, certain: true }
        forme.limite = exacte(propre(u0))
      }
      return forme
    }
    const a = propre(af[0])
    const b = propre(af[1])
    if (a === 1) {
      forme.nature = { type: 'arithmetique', raison: b, raisonTex: texValeur(b) }
      forme.sens = { valeur: sensDeSigne(signe(b)), aPartirDe: n0, certain: true }
      forme.limite = exacte(b > 0 ? '+inf' : b < 0 ? '-inf' : propre(u0))
      return forme
    }
    if (b === 0) {
      forme.nature = { type: 'geometrique', raison: a, raisonTex: texValeur(a) }
      forme.sens = sensGeometrique(u0, a, n0)
      forme.limite = exacte(limiteGeometrique(u0, a))
      return forme
    }
    // arithmético-géométrique : uₙ = l + (u0 − l)·a^(n − n0), l = b / (1 − a)
    const l = propre(b / (1 - a))
    const c = u0 - l
    const cc = Math.abs(c) <= 1e-12 * Math.max(1, Math.abs(l)) ? 0 : c
    // u0 = l (point fixe) : suite constante, donc arithmétique de raison 0 (verdict v1, S1)
    if (cc === 0) forme.nature = { type: 'arithmetique', raison: 0, raisonTex: '0' }
    forme.sens = sensGeometrique(cc, a, n0)
    const lim = cc === 0 || Math.abs(a) < 1 ? l : a > 1 ? (cc > 0 ? '+inf' : '-inf') : 'aucune'
    forme.limite = exacte(lim)
    return forme
  }
  // uₙ₊₁ = uₙ + g(n) : sens par le signe de g(n) (fraction rationnelle en n)
  const s = sansParentheses(info.arbre)
  if (s.type === 'OperatorNode' && (s.fn === 'add' || s.fn === 'subtract') && s.args) {
    const [a, b] = s.args.map(sansParentheses)
    const estU = (k: Noeud): boolean => k.type === 'SymbolNode' && k.name === 'u'
    let g: Noeud | null = null
    if (estU(a) && !contientSymbole(b, 'u')) g = s.fn === 'add' ? b : op0(b)
    else if (s.fn === 'add' && estU(b) && !contientSymbole(a, 'u')) g = a
    if (g) {
      const gx = renommer(g, 'n', () => sym('x'))
      const fr = fractionDe(gx)
      if (fr) {
        const existe = (j: number): boolean => Number.isFinite(info.brut(j)) && Number.isFinite(info.brut(j + 1))
        const sf = signeFraction(fr, n0, [], existe)
        if (sf) forme.sens = { valeur: sensDeSigne(sf.signe), aPartirDe: sf.aPartirDe, certain: true }
      }
    }
  }
  return forme
}

/** −b (pour u − b). */
function op0(b: Noeud): Noeud {
  return moins(cst(0), paren(b))
}

/** Termes ou ratios constants alors que la forme n'a rien montré : à confirmer. */
function natureSurTermes(R: Float64Array): string | null {
  const t = Array.from(R.slice(0, 50)).filter(Number.isFinite)
  if (t.length < 5) return null
  const d = t[1] - t[0]
  if (t.every((v, i) => i === 0 || Math.abs(v - t[i - 1] - d) <= 1e-9 * Math.max(1, Math.abs(v))))
    return `les termes calculés semblent en progression arithmétique (raison ≈ ${nombreTexte(d)})`
  if (t.every((v) => v !== 0)) {
    const q = t[1] / t[0]
    if (t.every((v, i) => i === 0 || Math.abs(v / t[i - 1] - q) <= 1e-9 * Math.max(1, Math.abs(q))))
      return `les termes calculés semblent en progression géométrique (raison ≈ ${nombreTexte(q)})`
  }
  return null
}

const nombreTexte = (v: number): string => String(Number(v.toPrecision(6))).replace('.', ',')

export function etudierSuiteInterne(s: Suite, nombre: number): EtudeSuite {
  const info = infos.get(s) ?? null
  const n0 = Number.isInteger(s.n0) ? s.n0 : 0
  const N = Number.isFinite(nombre) ? Math.max(0, Math.min(TERMES_MAX, Math.floor(nombre))) : 0
  const brut = info ? info.brut : (n: number): number => s.terme(n)
  const M = Math.max(N, TERMES_ESTIMATION)
  const R = new Float64Array(M)
  for (let i = 0; i < M; i++) {
    const v = brut(n0 + i)
    R[i] = typeof v === 'number' ? v : NaN
  }
  const termes: Terme[] = new Array(N)
  for (let i = 0; i < N; i++) termes[i] = { n: n0 + i, valeur: Number.isFinite(R[i]) ? R[i] : NaN }

  const echecs = new Collecte()
  const question = info ? texteWolfram(info) : s.tex
  const explicite = info?.def.type === 'explicite'
  const qLimite = explicite ? `limit of ${question} as n -> infinity` : `limit of a(n) as n -> infinity where ${question}`
  const qSens = explicite ? `is the sequence ${question} monotonic for n >= ${n0}` : `is the sequence ${question} monotonic`

  // Termes inexistants ou débordement parmi les termes demandés (ou parmi ceux de l'estimation pour une récurrente)
  const p = plage(R)
  const premierManquant = R.subarray(0, N).findIndex((v) => !Number.isFinite(v))
  if (premierManquant >= 0) {
    const n = n0 + premierManquant
    const v = R[premierManquant]
    if (v === Infinity || v === -Infinity)
      echecs.ajouter(
        'termes',
        `Débordement : u_${rangTex(n)} dépasse la capacité de calcul ; les termes suivants ne sont pas calculés.`,
        explicite ? `${question} for n = ${n}` : `a(${n}) where ${question}`
      )
    else if (explicite || p.arret === 'inexistant' || premierManquant < p.debut)
      echecs.ajouter(
        'termes',
        explicite
          ? `u_${rangTex(n)} n'existe pas (${n} est hors de l'ensemble de définition de l'expression).`
          : `u_${rangTex(n)} n'existe pas : l'expression n'est pas définie en u_${rangTex(n - 1)}. La suite s'arrête au rang ${n - 1}.`,
        explicite ? `${question} for n = ${n}` : `a(${n}) where ${question}`
      )
  } else if (!explicite && p.arret === 'inexistant') {
    const n = n0 + p.fin
    echecs.ajouter(
      'termes',
      `u_${rangTex(n)} n'existe pas : l'expression n'est pas définie en u_${rangTex(n - 1)}. La suite s'arrête au rang ${n - 1}.`,
      `a(${n}) where ${question}`
    )
  }

  // Forme
  let forme: Forme = { nature: { type: 'autre' }, sens: null, limite: null }
  if (info) {
    try {
      forme = explicite ? formeExplicite(info, n0, R) : formeRecurrente(info, n0)
    } catch {
      forme = { nature: { type: 'autre' }, sens: null, limite: null }
    }
  }
  const fixes = info ? pointsFixes(info) : { valeurs: [], tex: [] }
  const arretee = !explicite && p.arret === 'inexistant'

  // Sens
  let sens: SensCalcule
  if (forme.sens) sens = forme.sens
  else {
    const e = estimerSens(R, n0)
    sens = { ...e, certain: false }
    if (!arretee)
      echecs.ajouter(
        'sens',
        e.valeur === 'inconnu'
          ? "Je n'ai pas su établir le sens de variation."
          : `Sens de variation estimé sur les ${M} premiers termes calculés : à confirmer.`,
        qSens
      )
  }

  // Limite
  let lim: LimiteCalculee
  if (forme.limite) lim = forme.limite
  else if (arretee) lim = { valeur: 'inconnue', tex: texLimite('inconnue'), certain: false }
  else lim = limiteEstimee(R, fixes)
  if (!lim.certain && !arretee) {
    echecs.ajouter(
      'limite',
      lim.valeur === 'inconnue'
        ? "Je n'ai pas su établir la limite."
        : `Limite estimée sur les ${M} premiers termes calculés : à confirmer.`,
      qLimite
    )
  }

  // Nature non reconnue sur la forme mais visible sur les termes
  if (forme.nature.type === 'autre') {
    const vu = natureSurTermes(R)
    if (vu)
      echecs.ajouter(
        'nature',
        `La forme ne montre pas de suite arithmétique ou géométrique, mais ${vu}.`,
        `is ${explicite ? `the sequence ${question}` : question} arithmetic or geometric`
      )
  }

  return { termes, nature: forme.nature, sens, limite: lim, pointsFixes: fixes, echecs: echecs.echecs }
}
