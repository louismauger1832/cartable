import type { Etude, Expression, Integrale, Lecture } from './contrat'

/**
 * Moteur de fonctions (jalon J5a) : signatures du contrat, à écrire par le travailleur « moteur ».
 * Logique pure, hors ligne (mathjs + calcul numérique), testée avec vitest.
 */

/** Lit une saisie à la française (« 3x² + ln(x) », virgule décimale…) ; erreur lisible avec la position. */
export function lire(saisie: string): Lecture {
  void saisie
  throw new Error('à écrire')
}

/** Étude complète : ensemble de définition, dérivée, racines, limites, tableau de variations, échecs. */
export function etudier(f: Expression): Etude {
  void f
  throw new Error('à écrire')
}

/** Intégrale de a à b (Gauss-Kronrod adaptatif), refusée si f n'est pas définie sur [a ; b]. */
export function integrer(f: Expression, a: number, b: number): Integrale {
  void f
  void a
  void b
  throw new Error('à écrire')
}

/** Points du graphe : [x0, y0, x1, y1, …] sur n points ; y = NaN marque une coupure (hors domaine, asymptote). */
export function echantillonner(f: Expression, xMin: number, xMax: number, n: number): Float64Array {
  void f
  void xMin
  void xMax
  void n
  throw new Error('à écrire')
}
