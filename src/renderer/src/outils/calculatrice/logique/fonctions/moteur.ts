import type { Comparaison, Etude, Expression, Integrale, Lecture, Relation } from './contrat'
import { echantillonnerFx } from './echantillon'
import { comparer as comparerMembres } from './equations'
import { etudierArbre } from './etude'
import { arbreDe, expressionDe } from './expression'
import { integrerArbre } from './integrale'
import { lireArbre } from './lecture'

/**
 * Moteur de fonctions (jalon J5a) : logique pure, hors ligne (mathjs + calcul numérique), testée avec vitest.
 * Découpage : lecture.ts (saisie), compilation.ts (évaluation rapide), derivation.ts, domaine.ts, racines.ts,
 * limites.ts, etude.ts (tableau de variations, échecs), integrale.ts, echantillon.ts, equations.ts.
 */

/** Lit une saisie à la française (« 3x² + ln(x) », virgule décimale…) ; erreur lisible avec la position. */
export function lire(saisie: string): Lecture {
  const r = lireArbre(saisie)
  if (!r.ok)
    return r.position === undefined ? { ok: false, erreur: r.erreur } : { ok: false, erreur: r.erreur, position: r.position }
  try {
    return { ok: true, f: expressionDe(r.noeud) }
  } catch {
    return { ok: false, erreur: 'Expression non prise en charge.' }
  }
}

/** Étude complète : ensemble de définition, dérivée, racines, limites, tableau de variations, échecs. */
export function etudier(f: Expression): Etude {
  return etudierArbre(f, arbreDe(f))
}

/** Intégrale de a à b (Gauss-Kronrod adaptatif), refusée si f n'est pas définie sur [a ; b]. */
export function integrer(f: Expression, a: number, b: number): Integrale {
  return integrerArbre(f, arbreDe(f), a, b)
}

/**
 * Équation (2 ou 3 membres, relation '=') ou inéquation (2 membres) entre fonctions, sur leur domaine commun.
 * Ne lève jamais d'exception (voir equations.ts).
 */
export function comparer(membres: Expression[], relation: Relation): Comparaison {
  return comparerMembres(membres, relation)
}

/** Points du graphe : [x0, y0, x1, y1, …] sur n points ; y = NaN marque une coupure (hors domaine, asymptote). */
export function echantillonner(f: Expression, xMin: number, xMax: number, n: number): Float64Array {
  return echantillonnerFx(f.evaluer, xMin, xMax, n)
}
