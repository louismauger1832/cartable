import { parse } from 'mathjs'
import type { Expression } from './contrat'
import { compiler } from './compilation'
import { versTex, versTexte } from './ecriture'
import { vue, type Noeud } from './noeuds'

/**
 * Registre faible Expression → arbre mathjs. Une Expression rendue par `lire` garde son arbre ; une Expression
 * venue d'ailleurs est relue depuis son `texte` (syntaxe mathjs).
 */
const arbres = new WeakMap<Expression, Noeud>()

/** Construit une Expression à partir d'un arbre (utilisé aussi pour f'). */
export function expressionDe(arbre: Noeud): Expression {
  const evaluer = compiler(arbre)
  const e: Expression = { texte: versTexte(arbre), tex: versTex(arbre), evaluer }
  arbres.set(e, arbre)
  return e
}

/** Arbre d'une Expression (registre, sinon relecture de `texte`), null si illisible. */
export function arbreDe(f: Expression): Noeud | null {
  const a = arbres.get(f)
  if (a) return a
  try {
    const n = vue(parse(f.texte))
    compiler(n) // vérifie que tout est géré
    arbres.set(f, n)
    return n
  } catch {
    return null
  }
}
