import { derivative, simplify, type MathNode } from 'mathjs'
import {
  contientX,
  cst,
  divise,
  fois,
  fonction,
  math,
  moins,
  nomFonction,
  oppose,
  plus,
  puissance,
  sansParentheses,
  sym,
  taille,
  transformer,
  valeurConstante,
  vue,
  type Noeud
} from './noeuds'
import {
  ajouter,
  degre,
  deriverPoly,
  EXPOSANT_MAX,
  fractionDe,
  multiplicite,
  multiplier,
  nettoyerPoly,
  normaliserFraction,
  type Poly
} from './polynome'
import { fraction } from './numerique'

/**
 * Dérivée exacte : mathjs pour le cas général, avec trois mises en forme « lycée » :
 * - fraction rationnelle → (P'Q − PQ')/Q² développé au numérateur, simplifié si Q = c(x − a)^k ;
 * - polynôme → forme développée ;
 * - quotient u/v → (u'v − uv')/v² (au lieu des 1/x − (1/x)² de mathjs).
 */

/** Constante en nœud : entier, fraction simple, sinon décimal. */
function coefNoeud(c: number): Noeud {
  if (Number.isInteger(c)) return cst(c)
  const f = fraction(c, 1000, 1e-12)
  if (f) {
    const n = divise(cst(Math.abs(f[0])), cst(f[1]))
    return f[0] < 0 ? oppose(n) : n
  }
  return cst(Number(c.toPrecision(12)))
}

/** Polynôme développé en nœud (puissances décroissantes). */
export function polyVersNoeud(pBrut: Poly, variable: Noeud = sym('x')): Noeud {
  const p = nettoyerPoly(pBrut)
  let res: Noeud | null = null
  for (let i = p.length - 1; i >= 0; i--) {
    const c = p[i]
    if (c === 0) continue
    const xi = i === 0 ? null : i === 1 ? variable : puissance(variable, cst(i))
    const a = Math.abs(c)
    let terme: Noeud
    if (!xi) terme = coefNoeud(a)
    else if (a === 1) terme = xi
    else terme = fois(coefNoeud(a), xi, true)
    if (res === null) {
      if (c >= 0) res = terme
      else if (!xi) res = oppose(coefNoeud(a))
      else if (a === 1) res = oppose(xi)
      else res = fois(oppose(coefNoeud(a)), xi, true)
    }
    else res = c < 0 ? moins(res, terme) : plus(res, terme)
  }
  return res ?? cst(0)
}

/** x − a (ou x + |a|) en nœud. */
function xMoins(a: number): Noeud {
  if (a === 0) return sym('x')
  return a > 0 ? moins(sym('x'), coefNoeud(a)) : plus(sym('x'), coefNoeud(-a))
}

/**
 * Puissance de polynôme c·u^k (k entier, 3 ≤ k ≤ EXPOSANT_MAX, u non monôme) : f' = c·k·u'·u^(k−1) gardée
 * factorisée (reprise J5a pour J5b). Développée, (x − 2)^30 donne des coefficients ≈ 1e17 arrondis en flottant et de
 * faux zéros de f' ; factorisée, les zéros viennent de u' et de u, exacts. Null si f n'a pas cette forme.
 */
function deriveePuissancePoly(f: Noeud): Noeud | null {
  let s = sansParentheses(f)
  let c = 1
  if (s.type === 'OperatorNode' && s.fn === 'unaryMinus' && s.args) {
    c = -1
    s = sansParentheses(s.args[0])
  } else if (s.type === 'OperatorNode' && (s.fn === 'multiply' || s.fn === 'divide') && s.args?.length === 2) {
    const [a, b] = s.args
    if (s.fn === 'multiply' && !contientX(a)) {
      c = valeurConstante(a)
      s = sansParentheses(b)
    } else if (!contientX(b)) {
      const v = valeurConstante(b)
      c = s.fn === 'multiply' ? v : 1 / v
      s = sansParentheses(a)
    } else return null
    if (!Number.isFinite(c) || c === 0) return null
  }
  if (s.type !== 'OperatorNode' || s.fn !== 'pow' || !s.args) return null
  const u = sansParentheses(s.args[0])
  const k = valeurConstante(s.args[1])
  if (!Number.isInteger(k) || k < 3 || k > EXPOSANT_MAX) return null
  const fu = fractionDe(u)
  if (!fu) return null
  const fr = normaliserFraction(fu)
  if (degre(fr.den) > 0) return null
  const U = fr.num
  if (degre(U) < 1 || U.filter((v) => v !== 0).length < 2) return null
  const dU = deriverPoly(U)
  const reste = puissance(u, cst(k - 1))
  if (dU.filter((v) => v !== 0).length === 1) return fois(polyVersNoeud(dU.map((v) => v * k * c)), reste)
  return fois(fois(coefNoeud(k * c), polyVersNoeud(dU)), reste)
}

function deriveeRationnelle(f: Noeud): Noeud | null {
  const brut = fractionDe(f)
  if (!brut) return null
  const fr = normaliserFraction(brut)
  const P = fr.num
  const Q = fr.den
  if (degre(Q) <= 0) return polyVersNoeud(deriverPoly(P))
  // N = P'Q − PQ'
  let N = ajouter(multiplier(deriverPoly(P), Q), multiplier(P, deriverPoly(Q)), -1)
  const k = Q.length - 1
  // Q = (x − a)^k ?
  const a = -Q[k - 1] / k
  if (multiplicite(Q, a).m === k) {
    const { m, reste } = multiplicite(N, a)
    const c = Math.min(m, 2 * k)
    if (c > 0) {
      N = reste
      // facteurs (x − a) retirés en trop si m > 2k (rare) : on les remet
      for (let i = 0; i < m - c; i++) N = multiplier(N, [-a, 1])
    }
    const expo = 2 * k - c
    const base = xMoins(Math.abs(a) < 1e-15 ? 0 : a)
    if (degre(N) === -Infinity) return cst(0)
    if (expo === 0) return polyVersNoeud(N)
    const den = expo === 1 ? base : puissance(base, cst(expo))
    return divise(polyVersNoeud(N), den)
  }
  // Dénominateur : Q tel que l'élève l'a écrit si f = A/B avec A, B polynômes, sinon Q développé.
  const s = sansParentheses(f)
  let qNoeud = polyVersNoeud(Q)
  if (s.type === 'OperatorNode' && s.fn === 'divide' && s.args) {
    const fa = fractionDe(s.args[0])
    const fb = fractionDe(s.args[1])
    if (fa && fb && degre(fa.den) <= 0 && degre(fb.den) <= 0) {
      // f = A/B : f' = (A'B − AB')/B², B tel quel
      const A = fa.num.map((c) => c / fa.den[0])
      const B = fb.num.map((c) => c / fb.den[0])
      N = ajouter(multiplier(deriverPoly(A), B), multiplier(A, deriverPoly(B)), -1)
      qNoeud = s.args[1]
    }
  }
  if (degre(N) === -Infinity) return cst(0)
  return divise(polyVersNoeud(N), puissance(qNoeud, cst(2)))
}

/**
 * Préparation : log10 → ln/ln10 (dérivée exacte au lieu de 0.4342…), ∛u → u^(1/3), et a^u (a constant) → B^u avec
 * un symbole B, pour que mathjs garde ln(a) au lieu de 0.6931… ; `restaurer` remet les constantes et réécrit
 * u^(k/3) en racines cubiques (définies aussi pour u < 0) quand f contenait ∛.
 */
function preparer(f: Noeud): { g: Noeud; restaurer: (n: Noeud) => Noeud } {
  const bases: Noeud[] = []
  let cubique = false
  const g = transformer(f, (n) => {
    if (n.type === 'FunctionNode' && nomFonction(n) === 'log10' && n.args)
      return divise(fonction('log', n.args[0]), sym('ln10'))
    if (n.type === 'FunctionNode' && nomFonction(n) === 'cbrt' && n.args) {
      cubique = true
      return puissance(n.args[0], divise(cst(1), cst(3)))
    }
    if (n.type === 'OperatorNode' && n.fn === 'pow' && n.args && !contientX(n.args[0]) && contientX(n.args[1])) {
      const b = sansParentheses(n.args[0])
      if (b.type === 'ConstantNode') {
        bases.push(b)
        return puissance(sym(`base${bases.length - 1}`), n.args[1])
      }
    }
    return n
  })
  const restaurer = (n: Noeud): Noeud =>
    bases.length === 0 && !cubique
      ? n
      : transformer(n, (k) => {
          const m = k.type === 'SymbolNode' ? /^base(\d+)$/.exec(k.name ?? '') : null
          if (m) return bases[Number(m[1])]
          if (cubique && k.type === 'OperatorNode' && k.fn === 'pow' && k.args) {
            const e = valeurConstante(k.args[1]) * 3
            const r = Math.round(e)
            if (Math.abs(e - r) < 1e-12 && r % 3 !== 0) {
              const c = fonction('cbrt', k.args[0])
              const p = Math.abs(r) === 1 ? c : puissance(c, cst(Math.abs(r)))
              return r < 0 ? divise(cst(1), p) : p
            }
          }
          // (a/b)/c → a/(c·b)
          if (k.type === 'OperatorNode' && k.fn === 'divide' && k.args) {
            const h = sansParentheses(k.args[0])
            if (h.type === 'OperatorNode' && h.fn === 'divide' && h.args) return divise(h.args[0], fois(k.args[1], h.args[1]))
          }
          return k
        })
  return { g, restaurer }
}

/** sec, csc, cot → 1/cos, 1/sin, cos/sin ; e^… reste exp. */
function finir(f: Noeud): Noeud {
  return transformer(f, (n) => {
    if (n.type === 'FunctionNode' && n.args) {
      const nom = nomFonction(n)
      const a = n.args[0]
      if (nom === 'sec') return divise(cst(1), fonction('cos', a))
      if (nom === 'csc') return divise(cst(1), fonction('sin', a))
      if (nom === 'cot') return divise(fonction('cos', a), fonction('sin', a))
    }
    return n
  })
}

const REGLES_PROPRES = [
  'n1 / n2 / n3 -> n1 / (n2 * n3)',
  '(1 / n1) ^ 2 -> 1 / n1 ^ 2',
  '(n1 / n2) ^ 2 -> n1 ^ 2 / n2 ^ 2',
  'n1 * (1 / n2) -> n1 / n2',
  '-(n1 / n2) -> -n1 / n2'
]

/**
 * Taille d'arbre au-delà de laquelle on ne lance pas simplify (verdict v1) : mathjs peut y passer des secondes et figer
 * la fenêtre. La dérivée est alors déclarée en échec (l'étude continue avec une dérivée numérique).
 */
export const TAILLE_MAX = 400

export class TropGros extends Error {}

function simplifier(n: Noeud): Noeud {
  if (taille(n) > TAILLE_MAX) throw new TropGros()
  try {
    const r = simplify(math(n))
    return vue(simplify(r, [...(simplify as unknown as { rules: unknown[] }).rules, ...REGLES_PROPRES] as never))
  } catch {
    try {
      return vue(simplify(math(n)))
    } catch {
      return n
    }
  }
}

function deriveeBrute(n: Noeud): Noeud {
  return vue(derivative(math(n) as MathNode, 'x', { simplify: false }))
}

/** f' en arbre (null si mathjs échoue). */
export function deriver(f: Noeud): Noeud | null {
  try {
    if (!contientX(f)) return cst(0)
    const pp = deriveePuissancePoly(f)
    if (pp) return marquerImplicites(pp)
    const rat = deriveeRationnelle(f)
    if (rat) return marquerImplicites(rat)
    const { g, restaurer } = preparer(f)
    const s = sansParentheses(g)
    let d: Noeud
    if (s.type === 'OperatorNode' && s.fn === 'divide' && s.args && contientX(s.args[1])) {
      const [u, v] = s.args
      const num = simplifier(moins(fois(deriveeBrute(u), v), fois(u, deriveeBrute(v))))
      const vv = sansParentheses(v)
      const den =
        vv.type === 'OperatorNode' && vv.fn === 'pow' && vv.args && vv.args[1].type === 'ConstantNode'
          ? puissance(vv.args[0], cst(2 * Number(vv.args[1].value)))
          : puissance(v, cst(2))
      let haut = sansParentheses(simplifier(finir(num)))
      let bas = den
      if (!contientX(haut) && valeurConstante(haut) === 0) return cst(0)
      // (a/b)/v² → a/(b·v²)
      if (haut.type === 'OperatorNode' && haut.fn === 'divide' && haut.args) {
        bas = fois(haut.args[1], den)
        haut = haut.args[0]
      }
      return marquerImplicites(restaurer(divise(haut, bas)))
    } else {
      d = simplifier(deriveeBrute(g))
    }
    return marquerImplicites(restaurer(simplifier(finir(d))))
  } catch {
    return null
  }
}

/** Dérivée seconde, sans mise en forme (usage numérique). */
export function deriverBrut(f: Noeud): Noeud | null {
  try {
    const { g, restaurer } = preparer(f)
    return restaurer(vue(derivative(math(g) as MathNode, 'x', { simplify: false })))
  } catch {
    return null
  }
}

/** -(c·y·z) → (-c)·y·z quand le produit commence par une constante, sinon null. */
function pousserMoins(n: Noeud): Noeud | null {
  if (n.type === 'ConstantNode') return oppose(n)
  if (n.type === 'OperatorNode' && n.fn === 'multiply' && n.args?.length === 2) {
    const g = pousserMoins(sansParentheses(n.args[0]))
    return g ? fois(g, n.args[1], n.implicit === true || n.args[0].type === 'ConstantNode') : null
  }
  return null
}

/** 3·x → 3x en LaTeX : produit constante × non-constante marqué implicite. */
export function marquerImplicites(n: Noeud): Noeud {
  return transformer(n, (k) => {
    // -(c·y) → (-c)·y
    if (k.type === 'OperatorNode' && k.fn === 'unaryMinus' && k.args) {
      const p = pousserMoins(sansParentheses(k.args[0]))
      if (p) return p
    }
    if (k.type === 'OperatorNode' && k.fn === 'multiply' && k.args?.length === 2 && !k.implicit) {
      const [a, b] = k.args
      const bb = sansParentheses(b)
      if (a.type === 'ConstantNode' && bb.type !== 'ConstantNode' && !(bb.type === 'OperatorNode' && bb.fn === 'unaryMinus'))
        return fois(a, b, true)
      if (a.type === 'SymbolNode' && a.name === 'x' && bb.type === 'FunctionNode') return fois(a, b, true)
    }
    return k
  })
}
