/**
 * Contrat du moteur de suites (jalon J5b), figé par l'engineer : LECTURE SEULE pour les travailleurs.
 * Le moteur (`moteur.ts`) l'implémente ; l'interface (`../../suites/**`) ne dépend que de ces types.
 * Il réutilise la lecture et le calcul des fonctions (J5a) ; écart constaté → le noter dans la demande de vérification.
 */
import type { Valeur } from '../fonctions/contrat'

/**
 * Ce que l'utilisateur tape :
 * - explicite : uₙ = expression en n (ex. « 3n² − 1 », « 2^n / n »), à partir de n0 ;
 * - récurrente : uₙ₊₁ = expression en u (uₙ) et éventuellement n (ex. « 0,5u + 3 », « u/(1+u) », « u + n »),
 *   avec le premier terme u0 (expression constante : « 2 », « 1/3 », « sqrt(2) ») au rang n0.
 */
export type Definition =
  | { type: 'explicite'; expression: string; n0: number }
  | { type: 'recurrente'; expression: string; premier: string; n0: number }

/** Une suite lue et compilée. `terme(n)` rend NaN si le terme n'existe pas (hors domaine, débordement). */
export interface Suite {
  type: Definition['type']
  n0: number
  /** LaTeX de la définition : « u_n = … » ou « u_{n+1} = … ; u_{0} = … ». */
  tex: string
  /** Récurrente : la fonction f telle que uₙ₊₁ = f(uₙ), si elle ne dépend pas de n (sinon null). Sert à la toile. */
  f: ((x: number) => number) | null
  terme(n: number): number
}

export type LectureSuite =
  | { ok: true; s: Suite }
  | { ok: false; erreur: string; champ: 'expression' | 'premier'; position?: number }

export interface Terme {
  n: number
  valeur: number
}

/** Nature reconnue : la raison est exacte en LaTeX quand elle l'est (sinon commence par `\approx `). */
export type Nature =
  | { type: 'arithmetique'; raison: number; raisonTex: string }
  | { type: 'geometrique'; raison: number; raisonTex: string }
  | { type: 'autre' }

export type Sens = 'croissante' | 'decroissante' | 'constante' | 'non monotone' | 'inconnu'

export interface EchecSuite {
  point: 'nature' | 'sens' | 'limite' | 'termes'
  raison: string
  questionWolfram: string
}

export interface EtudeSuite {
  /** Termes de n0 à n0 + nombre − 1 (NaN conservés : le terme n'existe pas). */
  termes: Terme[]
  nature: Nature
  /** `aPartirDe` : rang à partir duquel le sens est établi (sinon n0). `certain: false` si estimé sur les termes calculés. */
  sens: { valeur: Sens; aPartirDe: number; certain: boolean }
  /** Limite quand n → +∞ (même type `Valeur` que les fonctions). `certain: false` si seulement estimée. */
  limite: { valeur: Valeur; tex: string; certain: boolean }
  /** Récurrente uₙ₊₁ = f(uₙ) : solutions de f(x) = x (limites possibles), exactes ou `\approx`. */
  pointsFixes: { valeurs: number[]; tex: string[] }
  echecs: EchecSuite[]
}
