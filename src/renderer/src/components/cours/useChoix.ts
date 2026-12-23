import { useSyncExternalStore } from 'react'
import { cleDevoir, type Devoir } from '../../../../shared/cours'

/**
 * Devoirs que Louis a choisis comme « à rendre » : une seule copie pour toutes les lignes et les compteurs, tenue à
 * jour par le principal (clic ici, ou sélection reçue de l'autre PC).
 */
let choix: ReadonlySet<string> = new Set()
const abonnes = new Set<() => void>()
let demarre = false

function poser(liste: readonly string[] | null): void {
  if (!liste) return
  choix = new Set(liste)
  for (const a of abonnes) a()
}

function abonner(rappel: () => void): () => void {
  if (!demarre) {
    demarre = true
    window.cartable.cours.surChoix(poser)
    void window.cartable.cours.choix().then(poser)
  }
  abonnes.add(rappel)
  return () => abonnes.delete(rappel)
}

export const useChoix = (): ReadonlySet<string> => useSyncExternalStore(abonner, () => choix)

export const useEstChoisi = (d: Devoir): boolean => useSyncExternalStore(abonner, () => choix.has(cleDevoir(d)))

/** Affiché tout de suite ; si l'enregistrement échoue, on revient à ce qui est réellement gardé. */
export function choisirDevoir(d: Devoir, oui: boolean): void {
  const suivant = new Set(choix)
  if (oui) suivant.add(cleDevoir(d))
  else suivant.delete(cleDevoir(d))
  poser([...suivant])
  window.cartable.cours
    .choisir(d.matiereId, d.id, oui)
    .then(poser)
    .catch(() => window.cartable.cours.choix().then(poser))
}
