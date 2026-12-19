import type { Definition, EtudeSuite, LectureSuite, Suite } from './contrat'

/**
 * Moteur de suites (jalon J5b) : signatures du contrat, à écrire par le travailleur « moteur ».
 * Logique pure, hors ligne (réutilise la lecture et le calcul de ../fonctions), testée avec vitest.
 */

/** Lit une définition (explicite en n, ou récurrente en u et n avec son premier terme). Erreur lisible avec le champ. */
export function lireSuite(definition: Definition): LectureSuite {
  void definition
  throw new Error('à écrire')
}

/** Calcule `nombre` termes à partir de n0, reconnaît la nature, estime le sens et la limite, cherche les points fixes. */
export function etudierSuite(s: Suite, nombre: number): EtudeSuite {
  void s
  void nombre
  throw new Error('à écrire')
}

/**
 * Toile d'araignée d'une récurrente uₙ₊₁ = f(uₙ) (s.f non nul) : segments [x0,y0,x1,y1,…] en partant de (u0 ; 0),
 * verticale vers la courbe, horizontale vers y = x, sur `pas` étapes. Vide si s.f est nul.
 */
export function toile(s: Suite, pas: number): Float64Array {
  void s
  void pas
  throw new Error('à écrire')
}
