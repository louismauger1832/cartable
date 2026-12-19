/**
 * Logique pure d'affichage de l'onglet Suites (J5b) : lecture protégée des saisies, rangs, table des termes, nature,
 * sens, limite et points fixes en texte / LaTeX. Ne dépend que des types du contrat (le lecteur du moteur est passé en
 * paramètre) : testée avec vitest sans le moteur.
 */
import type { Definition, EchecSuite, EtudeSuite, LectureSuite, Nature, Sens, Suite, Terme } from '../logique/suites/contrat'
import type { Valeur } from '../logique/fonctions/contrat'
import { formaterNombre, messageErreur, texNombre, texValeur } from '../fonctions/affichage'
import { lireNombre } from '../fonctions/vue'

export type Mode = Definition['type']

/** Ce qui est tapé dans les champs (textes bruts). */
export interface Saisies {
  expression: string
  premier: string
  n0: string
}

export type Champ = 'expression' | 'premier' | 'n0'

/** Lecture vue par l'interface. */
export type LectureVueSuite =
  | { etat: 'vide' }
  | { etat: 'ok'; s: Suite; tex: string }
  | { etat: 'erreur'; champ: Champ; message: string; position?: number }

export const RANG_MAX = 1_000_000
export const TERMES_DEFAUT = 10
export const TERMES_MAX = 100

/** Rang de départ n₀ : entier de 0 à 10⁶ ; vide → 0 (défaut). null si illisible. */
export function lireRang(texte: string): number | null {
  if (texte.trim() === '') return 0
  const n = lireNombre(texte)
  if (n === null || !Number.isInteger(n) || n < 0 || n > RANG_MAX) return null
  return n
}

/** Nombre de termes (1 à 100, 10 par défaut si vide). `erreur` si la saisie est illisible ou hors bornes (valeur ramenée). */
export function lireNombreTermes(texte: string): { valeur: number; erreur?: string } {
  if (texte.trim() === '') return { valeur: TERMES_DEFAUT }
  const n = lireNombre(texte)
  if (n === null || !Number.isInteger(n)) return { valeur: TERMES_DEFAUT, erreur: `Saisis un nombre entier de termes (1 à ${TERMES_MAX}).` }
  if (n < 1) return { valeur: 1, erreur: 'Au moins 1 terme.' }
  if (n > TERMES_MAX) return { valeur: TERMES_MAX, erreur: `${TERMES_MAX} termes au plus.` }
  return { valeur: n }
}

/**
 * Lecture d'une définition, protégée : `lire` (le moteur) peut lever ; on rend toujours un message propre, rattaché
 * au champ fautif (n₀ est vérifié ici, avant le moteur).
 */
export function lireDefinition(mode: Mode, saisies: Saisies, lire: (d: Definition) => LectureSuite): LectureVueSuite {
  if (saisies.expression.trim() === '') return { etat: 'vide' }
  const n0 = lireRang(saisies.n0)
  if (n0 === null) return { etat: 'erreur', champ: 'n0', message: `Le rang de départ n₀ doit être un entier de 0 à ${RANG_MAX.toLocaleString('fr-FR')}.` }
  if (mode === 'recurrente' && saisies.premier.trim() === '') return { etat: 'erreur', champ: 'premier', message: 'Saisis le premier terme (« 1 », « 1/3 », « sqrt(2) »…).' }
  const d: Definition =
    mode === 'explicite' ? { type: 'explicite', expression: saisies.expression, n0 } : { type: 'recurrente', expression: saisies.expression, premier: saisies.premier, n0 }
  try {
    const l = lire(d)
    if (l.ok) return { etat: 'ok', s: l.s, tex: l.s.tex }
    return { etat: 'erreur', champ: l.champ, message: l.erreur, position: l.position }
  } catch (e) {
    return { etat: 'erreur', champ: 'expression', message: messageErreur(e) }
  }
}

/** Indice en chiffres souscrits : 12 → « ₁₂ » (u₁₂). */
export function indice(n: number): string {
  return String(n)
    .split('')
    .map((c) => (c === '-' ? '₋' : '₀₁₂₃₄₅₆₇₈₉'[Number(c)] ?? c))
    .join('')
}

// ---------- Termes ----------

/** Termes de secours (le moteur d'étude a levé) : s.terme(n) protégé, NaN si le terme n'existe pas. */
export function termesSecours(s: Suite, nombre: number): Terme[] {
  const liste: Terme[] = []
  for (let k = 0; k < nombre; k++) {
    const n = s.n0 + k
    let valeur: number
    try {
      valeur = s.terme(n)
    } catch {
      valeur = NaN
    }
    liste.push({ n, valeur: Number.isFinite(valeur) ? valeur : NaN })
  }
  return liste
}

/** Valeur d'un terme dans la table : entier exact, sinon arrondi (6 chiffres) ; « — » si le terme n'existe pas. */
export function formaterTerme(v: number): string {
  if (!Number.isFinite(v)) return '—'
  if (Number.isInteger(v) && Math.abs(v) < 1e15) return v === 0 ? '0' : String(v).replace('-', '−')
  return formaterNombre(v, 6)
}

/** Le terme affiché est-il arrondi (pour le signaler) ? */
export function estArrondi(v: number): boolean {
  if (!Number.isFinite(v)) return false
  if (Number.isInteger(v) && Math.abs(v) < 1e15) return false
  return formaterTerme(v) !== String(v).replace('.', ',').replace('-', '−')
}

/** Nombre pour le presse-papiers (tableur à la française) : virgule décimale, 12 chiffres, vide si inexistant. */
export function nombreCopie(v: number): string {
  if (!Number.isFinite(v)) return ''
  if (Number.isInteger(v) && Math.abs(v) < 1e15) return String(v)
  return String(Number(v.toPrecision(12))).replace('.', ',')
}

/** Table copiée : deux colonnes séparées par une tabulation, avec l'en-tête « n » / « u(n) ». */
export function texteTable(termes: Terme[]): string {
  return ['n\tu(n)', ...termes.map((t) => `${t.n}\t${nombreCopie(t.valeur)}`)].join('\n')
}

// ---------- Étude ----------

/** « r = 3 » ou « q \approx 0{,}5 » : le moteur rend la raison exacte, ou commençant par `\approx `. */
export function texRaison(lettre: 'r' | 'q', raisonTex: string, raison: number): string {
  const t = raisonTex.trim()
  if (t === '') return `${lettre} = ${texNombre(raison)}`
  if (t.startsWith('\\approx')) return `${lettre} ${t}`
  return `${lettre} = ${t}`
}

export function texteNature(nature: Nature): string {
  if (nature.type === 'arithmetique') return 'Arithmétique'
  if (nature.type === 'geometrique') return 'Géométrique'
  return 'Ni arithmétique ni géométrique'
}

/** Sens de variation en clair, avec le rang à partir duquel il est établi s'il est après n₀. */
export function texteSens(sens: { valeur: Sens; aPartirDe: number }, n0: number): string {
  const base: Record<Sens, string> = {
    croissante: 'Croissante',
    decroissante: 'Décroissante',
    constante: 'Constante',
    'non monotone': 'Ni croissante ni décroissante',
    inconnu: 'Sens de variation non établi'
  }
  const texte = base[sens.valeur]
  const monotone = sens.valeur === 'croissante' || sens.valeur === 'decroissante' || sens.valeur === 'constante'
  if (monotone && Number.isFinite(sens.aPartirDe) && sens.aPartirDe > n0) return `${texte} à partir du rang ${sens.aPartirDe}`
  return texte
}

/**
 * Ligne de limite en LaTeX. Le `tex` du moteur est la valeur (« 6 », « +\infty ») ; s'il contient déjà « \lim », il
 * est repris tel quel. Sans limite ou limite non établie : null (texte en clair à la place).
 */
export function texLimite(limite: { valeur: Valeur; tex: string }): string | null {
  if (limite.valeur === 'aucune' || limite.valeur === 'inconnue') return null
  const t = limite.tex.trim()
  if (/\\lim/.test(t)) return t
  const lim = '\\lim\\limits_{n \\to +\\infty} u_n'
  if (t === '') return `${lim} = ${texValeur(limite.valeur)}`
  if (t.startsWith('\\approx')) return `${lim} ${t}`
  return `${lim} = ${t}`
}

export function texteSansLimite(valeur: Valeur): string | null {
  if (valeur === 'aucune') return 'La suite n’a pas de limite.'
  if (valeur === 'inconnue') return 'Limite non établie.'
  return null
}

/** Ligne d'un point fixe : « \ell = 6 », « \ell_{2} = \sqrt{2} » (+ valeur approchée à côté), « \ell \approx 0{,}739 ». */
export function texPointFixe(i: number, total: number, tex: string | undefined, v: number): { tex: string; approx?: string } {
  const nom = total > 1 ? `\\ell_{${i + 1}}` : '\\ell'
  const t = (tex ?? '').trim()
  if (t.startsWith('\\approx')) return { tex: `${nom} ${t}` }
  if (t === '' || t === texNombre(v)) return { tex: `${nom} = ${texNombre(v)}` }
  return { tex: `${nom} = ${t}`, approx: formaterNombre(v) }
}

/** Limite numérique finie (pour la tracer en pointillé sur le nuage) ; null sinon. */
export function limiteFinie(valeur: Valeur): number | null {
  return typeof valeur === 'number' && Number.isFinite(valeur) ? valeur : null
}

export function echecsDe(etude: EtudeSuite | null, point: EchecSuite['point']): EchecSuite[] {
  return etude ? etude.echecs.filter((e) => e.point === point) : []
}
