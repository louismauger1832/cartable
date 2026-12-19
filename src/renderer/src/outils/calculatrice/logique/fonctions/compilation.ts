import { nomFonction, type Noeud } from './noeuds'

/**
 * Compile un arbre mathjs en fermeture JavaScript `x => number`, sans `eval` (CSP du rendu) et sans allocation par
 * appel : c'est ce qui tourne à chaque redessin du graphe. Hors domaine → NaN, jamais d'exception : 1/0, ln 0, 0^-1,
 * √(−1) donnent NaN ; un dépassement de capacité donne ±Infinity. Attention : une valeur interdite qui n'est pas un
 * flottant exact (π/2 pour tan, π pour 1/sin) n'est jamais atteinte : tan(π/2) vaut ≈ 1,6e16, fini. Les coupures du graphe
 * à ces asymptotes viennent d'echantillon.ts, pas d'ici.
 */
export type Fx = (x: number) => number

export class ErreurCompilation extends Error {}

const puissanceReelle = (a: number, b: number): number => {
  if (a === 0 && b < 0) return NaN
  return Math.pow(a, b)
}

function unaire(nom: string): ((u: number) => number) | null {
  switch (nom) {
    case 'log':
      return (u) => (u > 0 ? Math.log(u) : NaN)
    case 'log10':
      return (u) => (u > 0 ? Math.log10(u) : NaN)
    case 'log2':
      return (u) => (u > 0 ? Math.log2(u) : NaN)
    case 'exp':
      return Math.exp
    case 'sqrt':
      return (u) => (u >= 0 ? Math.sqrt(u) : NaN)
    case 'cbrt':
      return Math.cbrt
    case 'abs':
      return Math.abs
    case 'sign':
      return Math.sign
    case 'sin':
      return Math.sin
    case 'cos':
      return Math.cos
    case 'tan':
      // c === 0 n'arrive pour aucun flottant u proche de π/2 + kπ : tan y est grand mais fini (voir l'en-tête).
      return (u) => {
        const c = Math.cos(u)
        return c === 0 ? NaN : Math.sin(u) / c
      }
    case 'sec':
      return (u) => {
        const c = Math.cos(u)
        return c === 0 ? NaN : 1 / c
      }
    case 'csc':
      return (u) => {
        const s = Math.sin(u)
        return s === 0 ? NaN : 1 / s
      }
    case 'cot':
      return (u) => {
        const s = Math.sin(u)
        return s === 0 ? NaN : Math.cos(u) / s
      }
    case 'asin':
      return (u) => (u >= -1 && u <= 1 ? Math.asin(u) : NaN)
    case 'acos':
      return (u) => (u >= -1 && u <= 1 ? Math.acos(u) : NaN)
    case 'atan':
      return Math.atan
    case 'sinh':
      return Math.sinh
    case 'cosh':
      return Math.cosh
    case 'tanh':
      return Math.tanh
    default:
      return null
  }
}

/**
 * Symboles supplémentaires (ajout J5b, suites) : nom → lecture de sa valeur courante (ex. le rang n d'une récurrente
 * uₙ₊₁ = f(uₙ, n), où x tient lieu de uₙ). Sans eux, seul x est une variable.
 */
export type Symboles = Record<string, () => number>

export function compiler(n: Noeud, symboles?: Symboles): Fx {
  return compilerAvec(n, symboles ?? null)
}

function compilerAvec(n: Noeud, symboles: Symboles | null): Fx {
  const compiler = (m: Noeud): Fx => compilerAvec(m, symboles)
  switch (n.type) {
    case 'ConstantNode': {
      const v = Number(n.value)
      return () => v
    }
    case 'SymbolNode': {
      if (n.name === 'x') return (x) => x
      const lu = symboles && n.name !== undefined && Object.prototype.hasOwnProperty.call(symboles, n.name) ? symboles[n.name] : null
      if (lu) return () => lu()
      if (n.name === 'e') return () => Math.E
      if (n.name === 'pi') return () => Math.PI
      if (n.name === 'ln10') return () => Math.LN10
      throw new ErreurCompilation(`Symbole inconnu : ${n.name}`)
    }
    case 'ParenthesisNode':
      return compiler(n.content as Noeud)
    case 'OperatorNode': {
      const args = (n.args ?? []).map(compiler)
      const [a, b] = args
      switch (n.fn) {
        case 'add':
          if (args.length === 2) return (x) => a(x) + b(x)
          return (x) => {
            let s = 0
            for (let i = 0; i < args.length; i++) s += args[i](x)
            return s
          }
        case 'subtract':
          return (x) => a(x) - b(x)
        case 'multiply':
          if (args.length === 2) return (x) => a(x) * b(x)
          return (x) => {
            let p = 1
            for (let i = 0; i < args.length; i++) p *= args[i](x)
            return p
          }
        case 'divide':
          return (x) => {
            const d = b(x)
            return d === 0 ? NaN : a(x) / d
          }
        case 'unaryMinus':
          return (x) => -a(x)
        case 'unaryPlus':
          return a
        case 'pow': {
          const e = n.args?.[1]
          if (e && e.type === 'ConstantNode') {
            const k = Number(e.value)
            if (k === 2)
              return (x) => {
                const u = a(x)
                return u * u
              }
            if (k === 3)
              return (x) => {
                const u = a(x)
                return u * u * u
              }
            return (x) => puissanceReelle(a(x), k)
          }
          return (x) => puissanceReelle(a(x), b(x))
        }
        default:
          throw new ErreurCompilation(`Opérateur non géré : ${n.op}`)
      }
    }
    case 'FunctionNode': {
      const nom = nomFonction(n)
      const args = (n.args ?? []).map(compiler)
      if (nom === 'log' && args.length === 2) {
        const [u, b] = args
        return (x) => {
          const v = u(x)
          const w = b(x)
          return v > 0 && w > 0 && w !== 1 ? Math.log(v) / Math.log(w) : NaN
        }
      }
      if (nom === 'nthRoot' && args.length === 2) {
        const [u, k] = args
        return (x) => {
          const v = u(x)
          const r = k(x)
          if (v < 0 && Math.abs(r % 2) === 1) return -Math.pow(-v, 1 / r)
          return v >= 0 ? Math.pow(v, 1 / r) : NaN
        }
      }
      const f = unaire(nom)
      if (!f || args.length !== 1) throw new ErreurCompilation(`Fonction non gérée : ${nom}`)
      const a = args[0]
      return (x) => f(a(x))
    }
    default:
      throw new ErreurCompilation(`Nœud non géré : ${n.type}`)
  }
}
