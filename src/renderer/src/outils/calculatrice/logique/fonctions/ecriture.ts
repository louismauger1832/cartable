import { math, nomFonction, sansParentheses, vue, type Noeud } from './noeuds'
import type { MathNode } from 'mathjs'

/**
 * Écriture d'un arbre : texte normalisé (syntaxe mathjs, comprise telle quelle par Wolfram|Alpha : log = ln,
 * log10, exp, sqrt, abs) et LaTeX « à la française » (ln, log, e^{…}, virgule décimale, produits implicites).
 */

/** Nombre décimal en LaTeX à la française : 2{,}5. */
export function nombreTex(v: number): string {
  if (!Number.isFinite(v)) return v > 0 ? '+\\infty' : v < 0 ? '-\\infty' : '?'
  const s = Number.isInteger(v) ? String(v) : String(Number(v.toPrecision(12)))
  if (s.includes('e')) {
    const [m, e] = s.split('e')
    return `${m.replace('.', '{,}')}\\times 10^{${Number(e)}}`
  }
  return s.replace('.', '{,}')
}

/** Valeur approchée en LaTeX, précédée de \approx (convention : une valeur non exacte commence par « \approx »). */
export function approxTex(v: number, chiffres = 6): string {
  const s = String(Number(v.toPrecision(chiffres)))
  return `\\approx ${nombreTex(Number(s))}`
}

interface OptionsTex {
  implicit: 'hide'
  parenthesis: 'auto'
  handler: (n: MathNode, o: OptionsTex) => string | undefined
}

const tex = (n: Noeud | undefined, o: OptionsTex): string => (n ? math(n).toTex(o as never) : '')

function gestionnaire(m: MathNode, o: OptionsTex): string | undefined {
  const n = vue(m)
  if (n.type === 'ConstantNode' && typeof n.value === 'number') return nombreTex(n.value)
  if (n.type === 'SymbolNode' && n.name === 'e') return 'e'
  if (n.type === 'SymbolNode' && n.name === 'ln10') return '\\ln\\left(10\\right)'
  if (n.type === 'FunctionNode') {
    const nom = nomFonction(n)
    const a = n.args?.[0]
    if (nom === 'exp' && a) return `e^{${tex(a, o)}}`
    if (nom === 'log10' && a) return `\\log\\left(${tex(a, o)}\\right)`
    if (nom === 'log' && a && n.args?.length === 1) return `\\ln\\left(${tex(a, o)}\\right)`
    if (nom === 'cbrt' && a) return `\\sqrt[3]{${tex(a, o)}}`
    if (nom === 'asin' && a) return `\\arcsin\\left(${tex(a, o)}\\right)`
    if (nom === 'acos' && a) return `\\arccos\\left(${tex(a, o)}\\right)`
    if (nom === 'atan' && a) return `\\arctan\\left(${tex(a, o)}\\right)`
  }
  if (n.type === 'OperatorNode' && n.fn === 'pow' && n.args) {
    // (exp u)^k s'écrit (e^{u})^k ; (sin x)^2 reste mathjs ; on retire les accolades parasites { x}.
    const [b, e] = n.args
    const base = sansParentheses(b)
    if (base.type === 'SymbolNode') return `${tex(base, o)}^{${tex(sansParentheses(e), o)}}`
    if (base.type === 'FunctionNode' && nomFonction(base) === 'exp')
      return `\\left(${tex(base, o)}\\right)^{${tex(sansParentheses(e), o)}}`
    if (base.type === 'FunctionNode' && ['sin', 'cos', 'tan'].includes(nomFonction(base)) && base.args?.[0]) {
      return `\\${nomFonction(base)}^{${tex(sansParentheses(e), o)}}\\left(${tex(base.args[0], o)}\\right)`
    }
  }
  return undefined
}

const OPTIONS: OptionsTex = { implicit: 'hide', parenthesis: 'auto', handler: gestionnaire }

export function versTex(n: Noeud): string {
  return math(n)
    .toTex(OPTIONS as never)
    .replace(/\{ x\}/g, '{x}')
    .replace(/~\s*/g, ' ')
    .replace(/\\cdot(?=[a-zA-Z])/g, '\\cdot ')
    .trim()
}

/** Texte normalisé (multiplications explicites). */
export function versTexte(n: Noeud): string {
  return math(n).toString({
    implicit: 'show',
    parenthesis: 'auto',
    handler: (m: MathNode) => {
      const k = vue(m)
      return k.type === 'SymbolNode' && k.name === 'ln10' ? 'log(10)' : undefined
    }
  } as never)
}
