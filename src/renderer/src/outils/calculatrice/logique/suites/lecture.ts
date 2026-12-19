import type { Definition, LectureSuite, Suite } from './contrat'
import { compiler, type Fx } from '../fonctions/compilation'
import { versTex, versTexte } from '../fonctions/ecriture'
import { lireArbre, type OptionsLecture } from '../fonctions/lecture'
import { fonction, sym, transformer, type Noeud } from '../fonctions/noeuds'

/**
 * Lecture d'une suite (J5b) : réutilise la lecture à la française de J5a avec les variables n (explicite) ou u et n
 * (récurrente). uₙ, u_n, u_{n}, u(n) et « un » collé valent u ; un préfixe « uₙ = », « uₙ₊₁ = », « u0 = » est
 * accepté. Les marques retirées sont remplacées par des espaces : les positions d'erreur restent celles de la saisie.
 */

/** Ce que le moteur garde d'une suite lue (registre faible Suite → Info). */
export interface Info {
  def: Definition
  /** Arbre tel que lu (symboles n, et u pour une récurrente). */
  arbre: Noeud
  /** Même arbre avec la variable principale renommée x (n pour l'explicite, u pour la récurrente) : outils de J5a. */
  arbreX: Noeud
  /** Récurrente : uₙ₊₁ dépend aussi de n. */
  avecN: boolean
  /** Récurrente : premier terme (fini) et son arbre. */
  u0: number
  premier: Noeud | null
  /** Valeur brute du terme : ±Infinity conservé (débordement), NaN si inexistant ou rang invalide. */
  brut(n: number): number
  /** Explicite : x ↦ u(x) ; récurrente sans n : f. */
  F: Fx
}

export const infos = new WeakMap<Suite, Info>()

/** Rang maximal calculé pour une récurrente (au-delà : NaN, pour ne pas figer la fenêtre). */
export const RANG_MAX = 100_000

const espaces = (k: number): string => ' '.repeat(k)

/** Remplace chaque correspondance par `garde` suivi d'espaces (même longueur). */
function masquer(s: string, re: RegExp, garde = ''): string {
  return s.replace(re, (m) => garde + espaces(m.length - garde.length))
}

const INDICE_N = String.raw`(?:_\s*\{\s*n\s*\}|_\s*\(\s*n\s*\)|_\s*n|ₙ|\(\s*n\s*\))`
const INDICE_N1 = String.raw`(?:_\s*\{\s*n\s*\+\s*1\s*\}|_\s*\(\s*n\s*\+\s*1\s*\)|_\s*n\s*\+\s*1|ₙ₊₁|\(\s*n\s*\+\s*1\s*\))`
const PREFIXE_EXPLICITE = new RegExp(String.raw`^\s*u\s*${INDICE_N}?\s*=`)
const PREFIXE_RECURRENTE = new RegExp(String.raw`^\s*u\s*${INDICE_N1}\s*=`)
const PREFIXE_PREMIER = /^\s*u\s*(?:_\s*\{\s*\d+\s*\}|_\s*\(\s*\d+\s*\)|_?\s*\d+|[₀-₉]+|\(\s*\d+\s*\))\s*=/
const UN = new RegExp(String.raw`u\s*${INDICE_N}|un(?![a-zA-Zπ])`, 'g')

const OPT_EXPLICITE: OptionsLecture = {
  variables: ['n'],
  aide: "la variable s'écrit n",
  vide: 'Écris uₙ en fonction de n',
  egal: 'Pas de « = » ici : écris seulement l\'expression de uₙ en fonction de n'
}
const OPT_RECURRENTE: OptionsLecture = {
  variables: ['u', 'n'],
  aide: 'écris u pour uₙ, et n pour le rang',
  vide: 'Écris uₙ₊₁ en fonction de u (pour uₙ) et éventuellement de n',
  egal: 'Pas de « = » ici : écris seulement l\'expression de uₙ₊₁'
}
const OPT_PREMIER: OptionsLecture = {
  variables: [],
  aide: 'le premier terme est un nombre (sans variable)',
  vide: 'Écris le premier terme (un nombre : 2, 1/3, √2…)',
  egal: 'Pas de « = » ici : écris seulement la valeur du premier terme'
}

/** Remplace le symbole `de` par le nœud `vers` (copie). */
export function renommer(n: Noeud, de: string, vers: () => Noeud): Noeud {
  return transformer(n, (k) => (k.type === 'SymbolNode' && k.name === de ? vers() : k))
}

export function contientSymbole(n: Noeud, nom: string): boolean {
  if (n.type === 'SymbolNode') return n.name === nom
  if (n.content) return contientSymbole(n.content, nom)
  return (n.args ?? []).some((a) => contientSymbole(a, nom))
}

/** Texte anglais (Wolfram|Alpha) de la définition : « 3 n + 2 » ou « a(n+1) = 0.5 a(n) + 3, a(0) = 1 ». */
export function texteWolfram(info: Info): string {
  if (info.def.type === 'explicite') return versTexte(info.arbre)
  const f = versTexte(renommer(info.arbre, 'u', () => fonction('a', sym('n'))))
  const p = info.premier ? versTexte(info.premier) : String(info.u0)
  return `a(n+1) = ${f}, a(${info.def.n0}) = ${p}`
}

type Refus = Extract<LectureSuite, { ok: false }>

const refus = (erreur: string, champ: Refus['champ'], position?: number): Refus =>
  position === undefined ? { ok: false, erreur, champ } : { ok: false, erreur, champ, position }

function lireInterne(def: Definition): LectureSuite {
  const n0 = def.n0
  if (!Number.isInteger(n0) || n0 < 0 || n0 > 1_000_000)
    return refus(
      'Le rang de départ n0 doit être un entier entre 0 et 1 000 000.',
      def.type === 'explicite' ? 'expression' : 'premier'
    )
  const saisie = typeof def.expression === 'string' ? def.expression : ''

  if (def.type === 'explicite') {
    const r = lireArbre(masquer(saisie, PREFIXE_EXPLICITE), OPT_EXPLICITE)
    if (!r.ok) return refus(r.erreur, 'expression', r.position)
    const arbreX = renommer(r.noeud, 'n', () => sym('x'))
    let F: Fx
    try {
      F = compiler(arbreX)
    } catch {
      return refus('Expression non prise en charge.', 'expression')
    }
    const brut = (n: number): number => (Number.isInteger(n) && n >= n0 ? F(n) : NaN)
    const s: Suite = {
      type: 'explicite',
      n0,
      tex: `u_n = ${versTex(r.noeud)}`,
      f: null,
      terme: (n) => {
        const v = brut(n)
        return Number.isFinite(v) ? v : NaN
      }
    }
    infos.set(s, { def, arbre: r.noeud, arbreX, avecN: false, u0: NaN, premier: null, brut, F })
    return { ok: true, s }
  }

  // Récurrente
  const r = lireArbre(masquer(masquer(saisie, PREFIXE_RECURRENTE), UN, 'u'), OPT_RECURRENTE)
  if (!r.ok) return refus(r.erreur, 'expression', r.position)
  const p = lireArbre(masquer(typeof def.premier === 'string' ? def.premier : '', PREFIXE_PREMIER), OPT_PREMIER)
  if (!p.ok) return refus(p.erreur, 'premier', p.position)
  const avecN = contientSymbole(r.noeud, 'n')
  const arbreX = renommer(r.noeud, 'u', () => sym('x'))
  let rang = n0
  let F: Fx
  let u0: number
  try {
    F = compiler(arbreX, { n: () => rang })
    u0 = compiler(p.noeud)(0)
  } catch {
    return refus('Expression non prise en charge.', 'expression')
  }
  if (Number.isNaN(u0)) return refus("Le premier terme n'existe pas (division par 0, racine d'un nombre négatif…).", 'premier')
  if (!Number.isFinite(u0)) return refus('Le premier terme est trop grand pour être calculé.', 'premier')

  // Termes déjà calculés (brut, de n0 à n0 + cache.length − 1) : un terme se calcule une seule fois.
  const cache: number[] = [u0]
  const brut = (n: number): number => {
    if (!Number.isInteger(n) || n < n0 || n - n0 > RANG_MAX) return NaN
    const i = n - n0
    while (cache.length <= i) {
      const k = cache.length - 1
      const u = cache[k]
      rang = n0 + k
      cache.push(Number.isFinite(u) ? F(u) : NaN)
    }
    return cache[i]
  }
  const uTex = renommer(r.noeud, 'u', () => sym('u_n'))
  const s: Suite = {
    type: 'recurrente',
    n0,
    tex: `u_{n+1} = ${versTex(uTex).replace(/u\\_n/g, 'u_n')} ; u_{${n0}} = ${versTex(p.noeud)}`,
    f: avecN ? null : (x: number) => F(x),
    terme: (n) => {
      const v = brut(n)
      return Number.isFinite(v) ? v : NaN
    }
  }
  infos.set(s, { def, arbre: r.noeud, arbreX, avecN, u0, premier: p.noeud, brut, F })
  return { ok: true, s }
}

/** Lit une définition ; ne lève jamais d'exception. */
export function lireSuiteInterne(def: Definition): LectureSuite {
  try {
    if (!def || (def.type !== 'explicite' && def.type !== 'recurrente'))
      return refus('Définition inconnue : explicite ou récurrente.', 'expression')
    return lireInterne(def)
  } catch {
    return refus('Définition illisible.', 'expression')
  }
}
