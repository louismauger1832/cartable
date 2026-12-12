import type { PhaseGoogle } from '../../shared/connecteurs'

/**
 * Garde du cache de Cours (logique pure, testée) : les données d'un compte ne survivent ni à la déconnexion ni à un
 * changement de compte, et une actualisation commencée avant l'un ou l'autre ne doit rien enregistrer.
 */

export interface SituationGoogle {
  phase: PhaseGoogle
  compte: string | null
}

/**
 * Faut-il effacer le cache (fichier, mémoire, liste blanche) ?
 * - déconnexion ou fichier client oublié (`deconnecte`, `non_configure`) ;
 * - autre compte que celui des données en cache (les deux adresses connues et différentes).
 * Une erreur passagère (`erreur`, `connexion`) ne l'efface pas : le cache reste affiché avec un bandeau.
 */
export function doitEffacerCache(g: SituationGoogle, compteDuCache: string | null): boolean {
  if (g.phase === 'deconnecte' || g.phase === 'non_configure') return true
  return g.compte !== null && compteDuCache !== null && g.compte !== compteDuCache
}

/** Jeton pris au début d'une actualisation. */
export interface JetonActualisation {
  generation: number
  compte: string | null
}

/**
 * Le résultat d'une actualisation peut-il être enregistré (mémoire et disque) ? Seulement si Google est toujours
 * connecté, au même compte, et qu'aucun effacement n'a eu lieu entre-temps (génération inchangée).
 */
export function resultatAcceptable(jeton: JetonActualisation, generationActuelle: number, g: SituationGoogle): boolean {
  return g.phase === 'connecte' && jeton.generation === generationActuelle && g.compte === jeton.compte
}
