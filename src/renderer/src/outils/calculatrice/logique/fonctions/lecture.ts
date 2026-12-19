import { cst, divise, fois, fonction, moins, oppose, plus, puissance, sym, type Noeud } from './noeuds'

/**
 * Lecture d'une saisie « à la française » en arbre mathjs.
 * Accepte : 3x, 2(x+1), x², x⁻¹, √x, √(x+1), ∛x, virgule décimale, ln (népérien), log (base 10), exp, e, pi/π,
 * abs(…) et |…|, sin cos tan (radians), arcsin/arccos/arctan, ^, ×, ÷, ·, −, crochets comme parenthèses.
 * `position` des erreurs : indice (à partir de 0) du caractère fautif dans la saisie d'origine.
 */

export type ResultatLecture = { ok: true; noeud: Noeud } | { ok: false; erreur: string; position?: number }

/**
 * Options de lecture (ajout J5b, suites) : lettres acceptées comme variables (symboles de même nom dans l'arbre) et
 * messages qui nomment la variable. Par défaut : la variable x des fonctions (comportement de J5a inchangé).
 * `ⁿ` (exposant n) est accepté quand `n` est une variable.
 */
export interface OptionsLecture {
  variables: string[]
  /** Fin du message pour une lettre inconnue : « la variable s'écrit x ». */
  aide: string
  /** Message pour une saisie vide : « Écris une expression en x ». */
  vide: string
  /** Message pour un « = » : « Pas de « = » : écris seulement l'expression de f(x) ». */
  egal: string
}

const OPTIONS_X: OptionsLecture = {
  variables: ['x'],
  aide: "la variable s'écrit x",
  vide: 'Écris une expression en x',
  egal: 'Pas de « = » : écris seulement l\'expression de f(x)'
}

type Jeton =
  | { t: 'nombre'; v: number; p: number; brut: string }
  | { t: 'x'; nom: string; p: number; brut: string }
  | { t: 'e' | 'pi'; p: number; brut: string }
  | { t: 'exposantVar'; nom: string; p: number; brut: string }
  | { t: 'fonction'; nom: string; p: number; brut: string }
  | { t: 'op'; op: '+' | '-' | '*' | '/' | '^'; p: number; brut: string }
  | { t: '(' | ')' | '|' | 'racine' | 'racine3'; p: number; brut: string }
  | { t: 'exposant'; v: number; p: number; brut: string }
  | { t: 'fin'; p: number; brut: string }

/** Mots reconnus → nom mathjs de la fonction. */
const FONCTIONS: Record<string, string> = {
  ln: 'log',
  log: 'log10',
  exp: 'exp',
  sqrt: 'sqrt',
  racine: 'sqrt',
  rac: 'sqrt',
  abs: 'abs',
  sin: 'sin',
  cos: 'cos',
  tan: 'tan',
  arcsin: 'asin',
  asin: 'asin',
  arccos: 'acos',
  acos: 'acos',
  arctan: 'atan',
  atan: 'atan',
  sinh: 'sinh',
  cosh: 'cosh',
  tanh: 'tanh',
  cbrt: 'cbrt'
}

const motsCache = new Map<string, string[]>()
/** Mots reconnus (fonctions, constantes, variables), du plus long au plus court. */
function mots(variables: string[]): string[] {
  const cle = variables.join(',')
  let m = motsCache.get(cle)
  if (!m) {
    m = [...Object.keys(FONCTIONS), 'pi', 'π', ...variables, 'e'].sort((a, b) => b.length - a.length)
    motsCache.set(cle, m)
  }
  return m
}

const EXPOSANTS: Record<string, string> = {
  '⁰': '0',
  '¹': '1',
  '²': '2',
  '³': '3',
  '⁴': '4',
  '⁵': '5',
  '⁶': '6',
  '⁷': '7',
  '⁸': '8',
  '⁹': '9',
  '⁻': '-'
}

const NOMS_LISIBLES: Record<string, string> = {
  log: 'ln',
  log10: 'log',
  sqrt: 'racine',
  asin: 'arcsin',
  acos: 'arccos',
  atan: 'arctan'
}

class ErreurLecture extends Error {
  constructor(
    message: string,
    readonly position: number
  ) {
    super(message)
  }
}

const echec = (message: string, position: number): never => {
  throw new ErreurLecture(`${message} (caractère ${position + 1})`, position)
}

function decouper(s: string, o: OptionsLecture): Jeton[] {
  const jetons: Jeton[] = []
  const MOTS = mots(o.variables)
  let i = 0
  while (i < s.length) {
    const c = s[i]
    if (/\s/.test(c)) {
      i++
      continue
    }
    if (c === 'ⁿ') {
      if (!o.variables.includes('n')) echec(`« ${c} » inconnu : ${o.aide}`, i)
      jetons.push({ t: 'exposantVar', nom: 'n', p: i, brut: c })
      i++
      continue
    }
    if (/[0-9]/.test(c) || ((c === ',' || c === '.') && /[0-9]/.test(s[i + 1] ?? ''))) {
      const debut = i
      let texte = ''
      let virgule = false
      while (i < s.length && (/[0-9]/.test(s[i]) || s[i] === ',' || s[i] === '.')) {
        if (s[i] === ',' || s[i] === '.') {
          if (virgule) echec(`Nombre mal écrit « ${s.slice(debut, i + 1)} » : une seule virgule par nombre`, i)
          if (!/[0-9]/.test(s[i + 1] ?? '')) echec('Virgule sans chiffre après', i)
          virgule = true
          texte += '.'
        } else texte += s[i]
        i++
      }
      jetons.push({ t: 'nombre', v: Number(texte), p: debut, brut: s.slice(debut, i) })
      continue
    }
    if (c in EXPOSANTS) {
      const debut = i
      let texte = ''
      while (i < s.length && s[i] in EXPOSANTS) texte += EXPOSANTS[s[i++]]
      const v = Number(texte)
      if (!Number.isFinite(v) || texte === '-') echec('Exposant mal écrit', debut)
      jetons.push({ t: 'exposant', v, p: debut, brut: s.slice(debut, i) })
      continue
    }
    if (/[a-zA-Zπ]/.test(c)) {
      const debut = i
      while (i < s.length && /[a-zA-Zπ]/.test(s[i])) i++
      const mot = s.slice(debut, i).toLowerCase()
      let k = 0
      while (k < mot.length) {
        const trouve = MOTS.find((m) => mot.startsWith(m, k))
        if (!trouve) {
          const lettre = mot[k]
          echec(
            /[a-z]/.test(lettre)
              ? `« ${s[debut + k]} » inconnu : ${o.aide}`
              : `Caractère « ${s[debut + k]} » inconnu`,
            debut + k
          )
        }
        const t = trouve as string
        const p = debut + k
        const brut = s.slice(p, p + t.length)
        if (o.variables.includes(t)) jetons.push({ t: 'x', nom: t, p, brut })
        else if (t === 'e') jetons.push({ t: 'e', p, brut })
        else if (t === 'pi' || t === 'π') jetons.push({ t: 'pi', p, brut })
        else jetons.push({ t: 'fonction', nom: FONCTIONS[t], p, brut })
        k += t.length
      }
      continue
    }
    const p = i
    i++
    switch (c) {
      case '+':
        jetons.push({ t: 'op', op: '+', p, brut: c })
        break
      case '-':
      case '−':
      case '–':
        jetons.push({ t: 'op', op: '-', p, brut: c })
        break
      case '*':
      case '×':
      case '·':
      case '∗':
      case '•':
        jetons.push({ t: 'op', op: '*', p, brut: c })
        break
      case '/':
      case '÷':
      case ':':
        jetons.push({ t: 'op', op: '/', p, brut: c })
        break
      case '^':
        jetons.push({ t: 'op', op: '^', p, brut: c })
        break
      case '(':
      case '[':
      case '{':
        jetons.push({ t: '(', p, brut: c })
        break
      case ')':
      case ']':
      case '}':
        jetons.push({ t: ')', p, brut: c })
        break
      case '|':
        jetons.push({ t: '|', p, brut: c })
        break
      case '√':
        jetons.push({ t: 'racine', p, brut: c })
        break
      case '∛':
        jetons.push({ t: 'racine3', p, brut: c })
        break
      case ',':
        echec('Virgule inattendue : la virgule sert aux nombres décimaux (2,5)', p)
        break
      case '=':
        echec(o.egal, p)
        break
      default:
        echec(`Caractère « ${c} » inconnu`, p)
    }
  }
  jetons.push({ t: 'fin', p: s.length, brut: '' })
  return jetons
}

class Analyseur {
  private i = 0
  private abs = 0

  constructor(
    private readonly j: Jeton[],
    private readonly o: OptionsLecture
  ) {}

  private get courant(): Jeton {
    return this.j[this.i]
  }

  analyser(): Noeud {
    const n = this.expression()
    const c = this.courant
    if (c.t !== 'fin') {
      if (c.t === ')') echec('Parenthèse fermante en trop', c.p)
      if (c.t === '|') echec('Barre de valeur absolue en trop', c.p)
      echec(`« ${c.brut} » inattendu`, c.p)
    }
    return n
  }

  private expression(): Noeud {
    let g = this.terme()
    for (;;) {
      const c = this.courant
      if (c.t === 'op' && (c.op === '+' || c.op === '-')) {
        this.i++
        const d = this.terme()
        g = c.op === '+' ? plus(g, d) : moins(g, d)
      } else return g
    }
  }

  private commencePrimaire(c: Jeton): boolean {
    return (
      c.t === 'nombre' ||
      c.t === 'x' ||
      c.t === 'e' ||
      c.t === 'pi' ||
      c.t === 'fonction' ||
      c.t === '(' ||
      c.t === 'racine' ||
      c.t === 'racine3' ||
      (c.t === '|' && this.abs === 0)
    )
  }

  private terme(): Noeud {
    let g = this.unaire()
    for (;;) {
      const c = this.courant
      if (c.t === 'op' && (c.op === '*' || c.op === '/')) {
        this.i++
        const d = this.unaire()
        g = c.op === '*' ? fois(g, d) : divise(g, d)
      } else if (this.commencePrimaire(c)) {
        if (c.t === 'nombre') echec(`Il manque un opérateur avant « ${c.brut} »`, c.p)
        const d = this.puissance()
        g = fois(g, d, true)
      } else return g
    }
  }

  private unaire(): Noeud {
    const c = this.courant
    if (c.t === 'op' && c.op === '-') {
      this.i++
      return oppose(this.unaire())
    }
    if (c.t === 'op' && c.op === '+') {
      this.i++
      return this.unaire()
    }
    return this.puissance()
  }

  private puissance(): Noeud {
    const base = this.postfixe()
    const c = this.courant
    if (c.t === 'op' && c.op === '^') {
      this.i++
      const exp = this.unaire()
      // e^u est lu comme exp(u) : dérivée et LaTeX plus propres.
      if (base.type === 'SymbolNode' && base.name === 'e') return fonction('exp', exp)
      return puissance(base, exp)
    }
    return base
  }

  private postfixe(): Noeud {
    let n = this.primaire()
    for (;;) {
      const c = this.courant
      if (c.t === 'exposant') n = puissance(n, cst(c.v))
      else if (c.t === 'exposantVar') n = puissance(n, sym(c.nom))
      else return n
      this.i++
    }
  }

  private manque(apres: Jeton): never {
    const c = this.courant
    if (c.t === 'fin') return echec(`Expression incomplète : il manque un terme après « ${apres.brut} »`, apres.p)
    return echec(`Il manque un terme avant « ${c.brut} »`, c.p)
  }

  private entreParentheses(): Noeud {
    const ouvre = this.courant
    this.i++
    if (this.courant.t === ')') echec('Parenthèses vides', this.courant.p)
    const abs = this.abs
    this.abs = 0
    const n = this.expression()
    this.abs = abs
    if (this.courant.t !== ')') {
      if (this.courant.t === 'fin') echec('Parenthèse non refermée', ouvre.p)
      echec(`« ${this.courant.brut} » inattendu`, this.courant.p)
    }
    this.i++
    return n
  }

  private argument(f: Jeton): Noeud {
    const c = this.courant
    if (c.t === '(') return this.entreParentheses()
    if (!this.commencePrimaire(c)) {
      echec(`Il manque ce à quoi s'applique « ${f.brut} »`, f.p)
    }
    return f.t === 'fonction' ? this.puissance() : this.postfixe()
  }

  private primaire(): Noeud {
    const c = this.courant
    switch (c.t) {
      case 'nombre':
        this.i++
        return cst(c.v)
      case 'x':
        this.i++
        return sym(c.nom)
      case 'e':
        this.i++
        return sym('e')
      case 'pi':
        this.i++
        return sym('pi')
      case '(':
        return this.entreParentheses()
      case '|': {
        this.i++
        if (this.courant.t === '|') echec('Valeur absolue vide', c.p)
        this.abs++
        const n = this.expression()
        this.abs--
        if (this.courant.t !== '|') {
          if (this.courant.t === 'fin') echec('Valeur absolue non refermée : il manque « | »', c.p)
          echec(`« ${this.courant.brut} » inattendu`, this.courant.p)
        }
        this.i++
        return fonction('abs', n)
      }
      case 'racine':
      case 'racine3': {
        this.i++
        const arg = this.argument(c)
        return fonction(c.t === 'racine' ? 'sqrt' : 'cbrt', arg)
      }
      case 'fonction': {
        this.i++
        // sin²x = (sin x)² : l'exposant collé au nom porte sur le résultat.
        let exp: number | null = null
        if (this.courant.t === 'exposant') {
          exp = (this.courant as { v: number }).v
          this.i++
        }
        const arg = this.argument(c)
        const n = fonction(c.nom, arg)
        return exp === null ? n : puissance(n, cst(exp))
      }
      case 'fin': {
        const prec = this.j[this.i - 1]
        if (!prec) return echec(this.o.vide, 0)
        return this.manque(prec)
      }
      case ')':
        return echec(this.i === 0 ? 'Parenthèse fermante en trop' : 'Il manque un terme avant « ) »', c.p)
      case '|':
        return echec('Il manque un terme avant « | »', c.p)
      case 'exposant':
      case 'exposantVar':
        return echec('Exposant sans rien avant', c.p)
      case 'op':
        if (c.op === '^') return echec('Il manque la base avant « ^ »', c.p)
        return echec(`Il manque un terme avant « ${c.brut} »`, c.p)
    }
  }
}

export function lireArbre(saisie: string, options: OptionsLecture = OPTIONS_X): ResultatLecture {
  if (saisie.trim() === '') return { ok: false, erreur: `${options.vide}.`, position: 0 }
  if (saisie.length > 500) return { ok: false, erreur: 'Expression trop longue (500 caractères au plus).', position: 500 }
  try {
    const jetons = decouper(saisie, options)
    return { ok: true, noeud: new Analyseur(jetons, options).analyser() }
  } catch (e) {
    if (e instanceof ErreurLecture) return { ok: false, erreur: e.message + '.', position: e.position }
    return { ok: false, erreur: 'Expression illisible.' }
  }
}

/** Nom tel que l'élève l'écrit (pour les messages). */
export const nomLisible = (nomMathjs: string): string => NOMS_LISIBLES[nomMathjs] ?? nomMathjs
