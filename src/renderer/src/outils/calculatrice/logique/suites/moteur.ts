import type { Definition, EtudeSuite, LectureSuite, Suite } from './contrat'
import { etudierSuiteInterne, texLimite } from './etude'
import { lireSuiteInterne } from './lecture'

/**
 * Moteur de suites (jalon J5b) : logique pure, hors ligne (réutilise la lecture et le calcul de ../fonctions), testée
 * avec vitest. Découpage : lecture.ts (saisie, compilation, termes), etude.ts (nature, sens, limite, points fixes),
 * estimation.ts (estimations sur les termes). Aucune fonction ne lève d'exception.
 */

/** Lit une définition (explicite en n, ou récurrente en u et n avec son premier terme). Erreur lisible avec le champ. */
export function lireSuite(definition: Definition): LectureSuite {
  return lireSuiteInterne(definition)
}

/** Calcule `nombre` termes à partir de n0, reconnaît la nature, estime le sens et la limite, cherche les points fixes. */
export function etudierSuite(s: Suite, nombre: number): EtudeSuite {
  try {
    return etudierSuiteInterne(s, nombre)
  } catch {
    return {
      termes: [],
      nature: { type: 'autre' },
      sens: { valeur: 'inconnu', aPartirDe: s?.n0 ?? 0, certain: false },
      limite: { valeur: 'inconnue', tex: texLimite('inconnue'), certain: false },
      pointsFixes: { valeurs: [], tex: [] },
      echecs: [{ point: 'termes', raison: "L'étude de la suite a échoué.", questionWolfram: s?.tex ?? '' }]
    }
  }
}

/** Étapes de la toile au plus. */
const PAS_MAX = 10_000

/**
 * Toile d'araignée d'une récurrente uₙ₊₁ = f(uₙ) (s.f non nul) : segments [x0,y0,x1,y1,…] en partant de (u0 ; 0),
 * verticale vers la courbe, horizontale vers y = x, sur `pas` étapes. Vide si s.f est nul.
 *
 * Format : ligne brisée (points consécutifs à relier) : (u0 ; 0), (u0 ; u1), (u1 ; u1), (u1 ; u2), (u2 ; u2)…, soit
 * 2 + 4·pas nombres au plus ; elle s'arrête au premier terme non fini (vue sur le même tampon, pas de copie).
 */
export function toile(s: Suite, pas: number): Float64Array {
  try {
    const f = s?.f
    const u0 = s ? s.terme(s.n0) : NaN
    if (!f || !Number.isFinite(u0)) return new Float64Array(0)
    const k = Number.isFinite(pas) ? Math.max(0, Math.min(PAS_MAX, Math.floor(pas))) : 0
    const out = new Float64Array(2 + 4 * k)
    out[0] = u0
    out[1] = 0
    let i = 2
    let x = u0
    for (let e = 0; e < k; e++) {
      const y = f(x)
      if (!Number.isFinite(y)) break
      out[i++] = x
      out[i++] = y
      out[i++] = y
      out[i++] = y
      x = y
    }
    return i === out.length ? out : out.subarray(0, i)
  } catch {
    return new Float64Array(0)
  }
}
