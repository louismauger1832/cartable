/**
 * Contrat du moteur de fonctions (jalon J5a), figé par l'engineer : LECTURE SEULE pour les travailleurs.
 * Le moteur (`moteur.ts`) l'implémente ; l'interface (`../../fonctions/**`) ne dépend que de ces types.
 * Écart constaté → le noter dans la demande de vérification, l'engineer tranche.
 */

/** Abscisse d'un nœud : un nombre, ou l'une des bornes infinies. */
export type Abscisse = number | '-inf' | '+inf'

/** Valeur ou limite : un nombre, une limite infinie, pas de limite (oscillation), ou résultat non établi. */
export type Valeur = number | '+inf' | '-inf' | 'aucune' | 'inconnue'

/** Une expression de x lue et compilée. `evaluer` rend NaN hors du domaine (jamais d'exception). */
export interface Expression {
  /** Forme normalisée lisible (ex. « x^2 * log(x) »). */
  texte: string
  /** LaTeX pour l'aperçu KaTeX. */
  tex: string
  evaluer(x: number): number
}

export type Lecture = { ok: true; f: Expression } | { ok: false; erreur: string; position?: number }

export interface Intervalle {
  de: Abscisse
  a: Abscisse
  deInclus: boolean
  aInclus: boolean
}

/**
 * Nœud du tableau de variations : borne de Df, valeur interdite (`interdit`, doubles barres) ou extremum.
 * `gauche` / `droite` : limites à gauche et à droite ; `valeur` : f(x) si x est dans Df, sinon 'aucune'.
 */
export interface NoeudVariation {
  x: Abscisse
  xTex: string
  interdit: boolean
  gauche: Valeur
  droite: Valeur
  valeur: Valeur
}

/**
 * Entre deux nœuds consécutifs : signe de f' et sens de variation de f.
 * `signe: '0'` + `sens: 'constante'` : f constante sur le tronçon (verdict v1, écart 2).
 * `horsDf: true` : le tronçon est un trou de Df (ex. ]−1 ; 1[ pour √(x²−1)) ; signe et sens n'y ont pas de sens et
 * l'interface le hachure (verdict v1, écart 1).
 */
export interface Troncon {
  signe: '+' | '-' | '0'
  sens: 'monte' | 'descend' | 'constante'
  horsDf?: true
}

export type Point = 'definition' | 'derivee' | 'racines' | 'limites' | 'variations' | 'integrale'

/** Ce que le calcul local n'a pas su établir avec certitude ; l'interface propose alors Wolfram|Alpha. */
export interface Echec {
  point: Point
  /** Raison lisible, en français, tutoiement. */
  raison: string
  /** Question en anglais, prête à envoyer à Wolfram|Alpha (ex. « domain of x^2 ln(x) »). */
  questionWolfram: string
}

export interface Etude {
  definition: { intervalles: Intervalle[]; tex: string; certain: boolean }
  derivee: Expression | null
  racines: { valeurs: number[]; tex: string[]; complet: boolean }
  /** `troncons.length === noeuds.length - 1`. */
  variations: { noeuds: NoeudVariation[]; troncons: Troncon[] }
  echecs: Echec[]
}

export type Integrale =
  | { ok: true; valeur: number; erreur: number }
  | { ok: false; raison: string; questionWolfram: string }
