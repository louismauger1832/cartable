import { useEffect, useSyncExternalStore } from 'react'

/**
 * Une vue web Google (WebContentsView) est TOUJOURS dessinée au-dessus du DOM de la fenêtre. Tout élément du DOM qui
 * doit passer par-dessus (panneau, menu, boîte de dialogue) demande donc un « recouvrement » le temps d'être ouvert :
 * la vue est alors gelée (remplacée par son image) puis rendue à la fermeture.
 *
 *   const liberer = demanderRecouvrement()   // à l'ouverture
 *   liberer()                                // à la fermeture (sans effet si appelé deux fois)
 *
 * Ou, dans un composant : `useRecouvrementTantQue(ouvert)`.
 */
let compte = 0
const abonnes = new Set<() => void>()

function prevenir(): void {
  for (const a of abonnes) a()
}

export function demanderRecouvrement(): () => void {
  compte++
  prevenir()
  let libere = false
  return () => {
    if (libere) return
    libere = true
    compte = Math.max(0, compte - 1)
    prevenir()
  }
}

function abonner(rappel: () => void): () => void {
  abonnes.add(rappel)
  return () => abonnes.delete(rappel)
}

/** Vrai quand au moins un élément du DOM doit passer au-dessus des vues web. */
export function useRecouvrement(): boolean {
  return useSyncExternalStore(abonner, () => compte > 0)
}

/** Demande un recouvrement tant que `actif` est vrai (panneau ouvert, menu déroulé…). */
export function useRecouvrementTantQue(actif: boolean): void {
  useEffect(() => (actif ? demanderRecouvrement() : undefined), [actif])
}
