import {
  ConstantNode,
  FunctionNode,
  OperatorNode,
  ParenthesisNode,
  SymbolNode,
  type MathNode
} from 'mathjs'

/**
 * Accès simplifié aux arbres mathjs : constructeurs non génériques et lecture des champs sans
 * la gymnastique des types de mathjs. Toute la logique du moteur passe par ces aides.
 */

/** Vue lâche d'un nœud mathjs (on ne lit que ces champs). */
export interface Noeud {
  type: string
  op?: string
  fn?: string | { name: string }
  args?: Noeud[]
  value?: unknown
  name?: string
  content?: Noeud
  implicit?: boolean
}

type CtorOp = new (op: string, fn: string, args: MathNode[], implicit?: boolean) => MathNode
type CtorFn = new (fn: string | MathNode, args: MathNode[]) => MathNode
type CtorCst = new (v: number) => MathNode
type CtorSym = new (nom: string) => MathNode
type CtorPar = new (contenu: MathNode) => MathNode

const Op = OperatorNode as unknown as CtorOp
const Fn = FunctionNode as unknown as CtorFn
const Cst = ConstantNode as unknown as CtorCst
const Sym = SymbolNode as unknown as CtorSym
const Par = ParenthesisNode as unknown as CtorPar

export const vue = (m: MathNode): Noeud => m as unknown as Noeud
export const math = (n: Noeud): MathNode => n as unknown as MathNode

export const cst = (v: number): Noeud =>
  v < 0 ? vue(new Op('-', 'unaryMinus', [new Cst(-v)])) : vue(new Cst(v))
export const sym = (nom: string): Noeud => vue(new Sym(nom))
export const fonction = (nom: string, ...args: Noeud[]): Noeud => vue(new Fn(new Sym(nom), args.map(math)))
export const paren = (n: Noeud): Noeud => vue(new Par(math(n)))

const SYMBOLES_OP: Record<string, string> = {
  add: '+',
  subtract: '-',
  multiply: '*',
  divide: '/',
  pow: '^',
  unaryMinus: '-',
  unaryPlus: '+'
}

export const op = (fn: string, args: Noeud[], implicite = false): Noeud =>
  vue(new Op(SYMBOLES_OP[fn], fn, args.map(math), implicite))

export const plus = (a: Noeud, b: Noeud): Noeud => op('add', [a, b])
export const moins = (a: Noeud, b: Noeud): Noeud => op('subtract', [a, b])
export const fois = (a: Noeud, b: Noeud, implicite = false): Noeud => op('multiply', [a, b], implicite)
export const divise = (a: Noeud, b: Noeud): Noeud => op('divide', [a, b])
export const puissance = (a: Noeud, b: Noeud): Noeud => op('pow', [a, b])
export const oppose = (a: Noeud): Noeud => op('unaryMinus', [a])

/** Nom de la fonction d'un FunctionNode (« log », « sqrt »…). */
export function nomFonction(n: Noeud): string {
  if (typeof n.fn === 'string') return n.fn
  return n.fn?.name ?? ''
}

/** Retire les ParenthesisNode. */
export function sansParentheses(n: Noeud): Noeud {
  let c = n
  while (c.type === 'ParenthesisNode' && c.content) c = c.content
  return c
}

/** Vrai si l'arbre contient la variable x. */
export function contientX(n: Noeud): boolean {
  switch (n.type) {
    case 'SymbolNode':
      return n.name === 'x'
    case 'ParenthesisNode':
      return n.content ? contientX(n.content) : false
    case 'OperatorNode':
    case 'FunctionNode':
      return (n.args ?? []).some(contientX)
    default:
      return false
  }
}

const TRIGO = new Set(['sin', 'cos', 'tan', 'sec', 'csc', 'cot'])

/** Vrai si l'arbre contient une fonction trigonométrique (périodique) dépendant de x. */
export function contientTrigo(n: Noeud): boolean {
  switch (n.type) {
    case 'ParenthesisNode':
      return n.content ? contientTrigo(n.content) : false
    case 'OperatorNode':
      return (n.args ?? []).some(contientTrigo)
    case 'FunctionNode':
      if (TRIGO.has(nomFonction(n)) && contientX(n)) return true
      return (n.args ?? []).some(contientTrigo)
    default:
      return false
  }
}

/** Valeur numérique d'un nœud constant (sans x), NaN sinon. */
export function valeurConstante(n: Noeud): number {
  if (contientX(n)) return NaN
  try {
    return Number((math(n) as unknown as { evaluate: (s: object) => unknown }).evaluate({ ln10: Math.LN10 }))
  } catch {
    return NaN
  }
}

/** Applique `f` de bas en haut et reconstruit l'arbre. */
export function transformer(n: Noeud, f: (n: Noeud) => Noeud): Noeud {
  const c = n
  if (c.type === 'ParenthesisNode' && c.content) return f(paren(transformer(c.content, f)))
  if (c.type === 'OperatorNode' && c.args)
    return f(op(c.fn as string, c.args.map((a) => transformer(a, f)), c.implicit === true))
  if (c.type === 'FunctionNode' && c.args) return f(fonction(nomFonction(c), ...c.args.map((a) => transformer(a, f))))
  return f(c)
}

/** Nombre de nœuds de l'arbre (garde-fou avant les calculs symboliques coûteux). */
export function taille(n: Noeud): number {
  let s = 1
  if (n.content) s += taille(n.content)
  if (n.args) for (const a of n.args) s += taille(a)
  return s
}