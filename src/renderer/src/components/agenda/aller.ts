import type { PageId } from '../../../../shared/types'

/**
 * Navigation interne au rendu (T1) : les tuiles de l'Accueil mènent à leur page sans passer par le processus
 * principal (aucune API ajoutée). La barre latérale, qui connaît `surPage` et le panneau serveur, écoute ces demandes.
 * « serveur » ouvre le panneau de détail du serveur (ou les Paramètres s'il n'est pas configuré).
 */
export type Destination = PageId | 'serveur'

const EVENEMENT = 'cartable:aller'

export function aller(destination: Destination): void {
  window.dispatchEvent(new CustomEvent<Destination>(EVENEMENT, { detail: destination }))
}

export function surAller(rappel: (destination: Destination) => void): () => void {
  const ecouteur = (e: Event): void => rappel((e as CustomEvent<Destination>).detail)
  window.addEventListener(EVENEMENT, ecouteur)
  return () => window.removeEventListener(EVENEMENT, ecouteur)
}

