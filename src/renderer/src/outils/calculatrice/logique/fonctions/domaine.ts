import type { Abscisse, Intervalle } from './contrat'
import { compiler, type Fx } from './compilation'
import { contientTrigo, contientX, cst, fonction, moins, nomFonction, sansParentheses, valeurConstante, type Noeud } from './noeuds'
import { reconnaitre } from './numerique'
import { FENETRE_TRIGO, grilleBalayage, zerosArbre, type Fenetre } from './racines'

/**
 * Ensemble de définition : règles (dénominateur ≠ 0, ln/log > 0, √ ≥ 0, tan, arcsin/arccos, puissances
 * non entières), résolution des conditions par leurs zéros (exacts si polynomiaux), puis contrôle numérique de f
 * sur une grille. Avec des fonctions trigonométriques dans les conditions, la résolution se fait sur la fenêtre
 * [-2π ; 2π] (et Df est reconnu sous la forme ℝ \ {a + kT} quand c'est le cas).
 */

export type Operateur = 'ne' | 'gt' | 'ge'
export interface Condition {
  g: Noeud
  op: Operateur
}

/** Intervalle interne : bornes numériques (±Infinity) et leur LaTeX. */
export interface IntervalleNum {
  de: number
  a: number
  deInclus: boolean
  aInclus: boolean
  deTex: string
  aTex: string
}

export interface Domaine {
  intervalles: IntervalleNum[]
  tex: string
  /** Établi par les règles (zéros exacts) et confirmé par le contrôle numérique. */
  certain: boolean
  /** Fenêtre de résolution (fonctions trigonométriques), sinon null (ℝ entier). */
  fenetre: Fenetre
  /** Raison du doute, en français, si certain = false. */
  doute?: string
}

/** Conditions d'existence de l'arbre. */
export function conditions(arbre: Noeud, acc: Condition[] = []): Condition[] {
  const n = sansParentheses(arbre)
  if (n.type === 'OperatorNode' && n.args) {
    n.args.forEach((a) => conditions(a, acc))
    if (n.fn === 'divide' && contientX(n.args[1])) ajouter(acc, n.args[1], 'ne')
    if (n.fn === 'pow') {
      const [u, p] = n.args
      if (contientX(u)) {
        const k = valeurConstante(p)
        if (!contientX(p) && Number.isFinite(k)) {
          if (!Number.isInteger(k)) ajouter(acc, u, k > 0 ? 'ge' : 'gt')
          else if (k < 0) ajouter(acc, u, 'ne')
        } else ajouter(acc, u, 'gt')
      } else if (contientX(p) && !(valeurConstante(u) > 0)) ajouter(acc, cst(-1), 'gt') // (-2)^x : refusé
    }
  } else if (n.type === 'FunctionNode' && n.args) {
    n.args.forEach((a) => conditions(a, acc))
    const nom = nomFonction(n)
    const u = n.args[0]
    if (!contientX(u)) return acc
    if (nom === 'log' || nom === 'log10' || nom === 'log2') ajouter(acc, u, 'gt')
    else if (nom === 'sqrt') ajouter(acc, u, 'ge')
    else if (nom === 'tan' || nom === 'sec') ajouter(acc, fonction('cos', u), 'ne')
    else if (nom === 'cot' || nom === 'csc') ajouter(acc, fonction('sin', u), 'ne')
    else if (nom === 'asin' || nom === 'acos') {
      ajouter(acc, moins(cst(1), u), 'ge')
      ajouter(acc, moins(u, cst(-1)), 'ge')
    }
  }
  return acc
}

/** Ajoute une condition après simplification par règles (ln u > 0 ⟺ u > 1, exp > 0, produits ≠ 0…). */
function ajouter(acc: Condition[], arbre: Noeud, op: Operateur): void {
  const g = sansParentheses(arbre)
  if (!contientX(g)) {
    const v = valeurConstante(g)
    const vrai = op === 'ne' ? v !== 0 : op === 'gt' ? v > 0 : v >= 0
    if (!vrai) acc.push({ g: cst(-1), op: 'gt' }) // condition impossible
    return
  }
  if (g.type === 'FunctionNode' && g.args) {
    const nom = nomFonction(g)
    const u = g.args[0]
    if (nom === 'exp' || nom === 'cosh') return // toujours > 0
    if (nom === 'log' || nom === 'log10') return ajouter(acc, moins(u, cst(1)), op)
    if (nom === 'sqrt') return op === 'ge' ? undefined : ajouter(acc, u, 'gt')
    if (nom === 'abs') return op === 'ge' ? undefined : ajouter(acc, u, 'ne')
  }
  if (op === 'ne' && g.type === 'OperatorNode' && g.args) {
    const [a, b] = g.args
    if (g.fn === 'multiply') {
      ajouter(acc, a, 'ne')
      ajouter(acc, b, 'ne')
      return
    }
    if (g.fn === 'divide') return ajouter(acc, a, 'ne')
    if (g.fn === 'unaryMinus') return ajouter(acc, a, 'ne')
    if (g.fn === 'pow' && valeurConstante(b) > 0) return ajouter(acc, a, 'ne')
  }
  if (g.type === 'OperatorNode' && g.fn === 'pow' && g.args && op !== 'ne') {
    const k = valeurConstante(g.args[1])
    if (Number.isInteger(k) && k > 0 && k % 2 === 0) {
      // u^(2m) ≥ 0 toujours ; > 0 ⟺ u ≠ 0
      if (op === 'ge') return
      return ajouter(acc, g.args[0], 'ne')
    }
  }
  if (acc.some((c) => c.op === op && c.g.type === g.type && JSON.stringify(c.g) === JSON.stringify(g))) return
  acc.push({ g, op })
}

const vraie = (op: Operateur, v: number): boolean =>
  op === 'ne' ? Number.isFinite(v) && v !== 0 : op === 'gt' ? v > 0 : v >= 0

interface Critique {
  x: number
  tex: string
  /** Indices des conditions dont x est un zéro. */
  zeros: Set<number>
}

function borneTex(x: number, tex: string | undefined): string {
  if (x === -Infinity) return '-\\infty'
  if (x === Infinity) return '+\\infty'
  return tex ?? reconnaitre(x) ?? String(Number(x.toPrecision(6))).replace('.', '{,}')
}

/** Résout l'ensemble des conditions. */
export function resoudre(conds: Condition[], fenetre: Fenetre): { intervalles: IntervalleNum[]; analytique: boolean } {
  const fns: Fx[] = conds.map((c) => compiler(c.g))
  const crit: Critique[] = []
  let analytique = true
  conds.forEach((c, i) => {
    const z = zerosArbre(c.g, fenetre)
    if (z.numerique || z.doute || !z.exact) analytique = false
    z.valeurs.forEach((x, k) => {
      const t = z.tex[k]
      const exist = crit.find((p) => Math.abs(p.x - x) <= 1e-9 * Math.max(1, Math.abs(x)))
      if (exist) {
        exist.zeros.add(i)
        if (exist.tex.startsWith('\\approx') && !t.startsWith('\\approx')) exist.tex = t
      } else crit.push({ x, tex: t, zeros: new Set([i]) })
    })
  })
  crit.sort((a, b) => a.x - b.x)
  const lo = fenetre ? fenetre[0] : -Infinity
  const hi = fenetre ? fenetre[1] : Infinity
  const pres = (a: number, b: number): boolean => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a))
  const pts = crit.filter((p) => p.x > lo && p.x < hi && !pres(p.x, lo) && !pres(p.x, hi))
  // zéros des conditions situés sur un bord de fenêtre (sin en ±2π) : traités exactement
  const zerosEn = (x: number): Set<number> => {
    const z = new Set<number>()
    for (const p of crit) if (pres(p.x, x)) p.zeros.forEach((i) => z.add(i))
    return z
  }
  const okPoint = (x: number, zeros: Set<number>): boolean =>
    conds.every((c, i) => (zeros.has(i) ? c.op === 'ge' : vraie(c.op, fns[i](x))))
  // Régions : ]lo ; p0[, {p0}, ]p0 ; p1[, …
  const bornes = [lo, ...pts.map((p) => p.x), hi]
  const texs = [fenetre ? borneTex(lo, undefined) : '', ...pts.map((p) => p.tex), fenetre ? borneTex(hi, undefined) : '']
  const res: IntervalleNum[] = []
  const pousser = (de: number, a: number, deInclus: boolean, aInclus: boolean, deTex: string, aTex: string): void => {
    const der = res[res.length - 1]
    if (der && der.a === de && (der.aInclus || deInclus)) {
      der.a = a
      der.aInclus = aInclus
      der.aTex = aTex
    } else res.push({ de, a, deInclus, aInclus, deTex, aTex })
  }
  for (let k = 0; k + 1 < bornes.length; k++) {
    const a = bornes[k]
    const b = bornes[k + 1]
    // point a (critique intérieur, ou borne de fenêtre)
    if (k === 0 && fenetre) {
      if (okPoint(a, zerosEn(a))) pousser(a, a, true, true, texs[0], texs[0])
    } else if (k > 0) {
      if (okPoint(a, pts[k - 1].zeros)) pousser(a, a, true, true, texs[k], texs[k])
    }
    const m = milieu(a, b)
    if (okPoint(m, new Set())) pousser(a, b, false, false, texs[k], texs[k + 1])
  }
  if (fenetre && okPoint(hi, zerosEn(hi))) pousser(hi, hi, true, true, texs[texs.length - 1], texs[texs.length - 1])
  return { intervalles: res, analytique }
}

function milieu(a: number, b: number): number {
  if (a === -Infinity && b === Infinity) return 0.5
  if (a === -Infinity) return b - Math.max(1, Math.abs(b))
  if (b === Infinity) return a + Math.max(1, Math.abs(a))
  return a + (b - a) * 0.5
}

export const dans = (I: IntervalleNum[], x: number): boolean =>
  I.some((i) => (x > i.de || (i.deInclus && x === i.de)) && (x < i.a || (i.aInclus && x === i.a)))

export function intervalleTex(i: IntervalleNum): string {
  if (i.de === i.a) return `\\left\\{${i.deTex}\\right\\}`
  const g = i.deInclus ? '\\left[' : '\\left]'
  const d = i.aInclus ? '\\right]' : '\\right['
  return `${g}${borneTex(i.de, i.deTex)} ; ${borneTex(i.a, i.aTex)}${d}`
}

/** ℝ, ℝ \ {…}, réunion d'intervalles. */
export function domaineTex(I: IntervalleNum[]): string {
  if (I.length === 0) return '\\varnothing'
  const premier = I[0]
  const dernier = I[I.length - 1]
  if (premier.de === -Infinity && dernier.a === Infinity) {
    const trous: string[] = []
    let ok = true
    for (let k = 0; k + 1 < I.length; k++) {
      if (I[k].a === I[k + 1].de && !I[k].aInclus && !I[k + 1].deInclus && I[k].de !== I[k].a) trous.push(I[k].aTex)
      else ok = false
    }
    if (ok) return trous.length === 0 ? '\\mathbb{R}' : `\\mathbb{R} \\setminus \\left\\{${trous.join(' ; ')}\\right\\}`
  }
  return I.map(intervalleTex).join(' \\cup ')
}

/** Forme périodique ℝ \ {a + kT} si les valeurs exclues de la fenêtre forment une suite arithmétique. */
function formePeriodique(I: IntervalleNum[], fenetre: [number, number]): string | null {
  if (I.length < 1) return null
  const [lo, hi] = fenetre
  const premier = I[0]
  const dernier = I[I.length - 1]
  if (premier.de !== lo || dernier.a !== hi) return null
  const exclus: number[] = []
  if (!premier.deInclus) exclus.push(lo)
  for (let k = 0; k + 1 < I.length; k++) {
    if (I[k].a !== I[k + 1].de || I[k].aInclus || I[k + 1].deInclus) return null
    exclus.push(I[k].a)
  }
  if (!dernier.aInclus) exclus.push(hi)
  if (exclus.length < 2) return null
  const T = exclus[1] - exclus[0]
  for (let k = 1; k < exclus.length; k++) if (Math.abs(exclus[k] - exclus[k - 1] - T) > 1e-9) return null
  if (exclus[0] - T > lo + 1e-9 || exclus[exclus.length - 1] + T < hi - 1e-9) return null
  let r0 = exclus[0]
  while (r0 < -1e-12) r0 += T
  while (r0 >= T - 1e-12) r0 -= T
  const tT = reconnaitre(T)
  const t0 = reconnaitre(Math.abs(r0) < 1e-12 ? 0 : r0)
  if (!tT || !t0) return null
  const kT = tT === '1' ? 'k' : `k${tT}`
  const terme = t0 === '0' ? kT : `${t0} + ${kT}`
  return `\\mathbb{R} \\setminus \\left\\{${terme},\\ k \\in \\mathbb{Z}\\right\\}`
}

/** Ensemble de définition de f (arbre) avec contrôle numérique. */
export function domaine(arbre: Noeud, f: Fx, fenetreImposee: Fenetre = null): Domaine {
  const conds = conditions(arbre)
  const trigo = conds.some((c) => contientTrigo(c.g))
  const fenetre: Fenetre = fenetreImposee ?? (trigo ? FENETRE_TRIGO : null)
  let intervalles: IntervalleNum[]
  let analytique: boolean
  try {
    const r = resoudre(conds, fenetre)
    intervalles = r.intervalles
    analytique = r.analytique
  } catch {
    return { intervalles: [], tex: '?', certain: false, fenetre, doute: 'les conditions d\'existence n\'ont pas pu être résolues' }
  }
  // contrôle numérique : f finie exactement sur Df (hors voisinage immédiat des bornes)
  const bornes: number[] = []
  intervalles.forEach((i) => bornes.push(i.de, i.a))
  const grille = grilleBalayage(fenetre)
  let ecarts = 0
  const pas = fenetre ? 1 : 3
  for (let k = 0; k < grille.length; k += pas) {
    const x = grille[k]
    if (fenetre && (x < fenetre[0] || x > fenetre[1])) continue
    if (bornes.some((b) => Math.abs(b - x) <= 1e-7 * Math.max(1, Math.abs(x)))) continue
    const y = f(x)
    const defini = !Number.isNaN(y)
    if (defini !== dans(intervalles, x)) ecarts++
  }
  let tex = domaineTex(intervalles)
  let certain = analytique && ecarts === 0
  let doute: string | undefined
  if (fenetre && !fenetreImposee) {
    const p = formePeriodique(intervalles, fenetre)
    if (p && ecarts === 0) {
      // valeurs interdites périodiques reconnues (tan, 1/sin…) et confirmées sur la fenêtre
      tex = p
      certain = true
      analytique = true
    } else {
      certain = false
      doute = 'fonction trigonométrique : ensemble de définition établi seulement sur [-2π ; 2π]'
    }
  }
  if (ecarts > 0) doute = 'le contrôle numérique ne confirme pas les règles'
  else if (!analytique && !doute) doute = 'valeurs interdites trouvées numériquement'
  return { intervalles, tex, certain, fenetre, doute }
}

/** Conversion vers le contrat. */
export function versContrat(I: IntervalleNum[]): Intervalle[] {
  const ab = (x: number): Abscisse => (x === -Infinity ? '-inf' : x === Infinity ? '+inf' : x)
  return I.map((i) => ({ de: ab(i.de), a: ab(i.a), deInclus: i.deInclus, aInclus: i.aInclus }))
}
