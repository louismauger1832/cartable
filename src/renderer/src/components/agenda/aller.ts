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

/**
 * Ouvrir un mail précis dans l'onglet Gmail (clic sur une actualité « professeur absent », J6). L'onglet Gmail doit
 * écouter `surOuvrirMail` pour ouvrir le fil (branchement hors du périmètre Accueil : demandé dans la vérification J6).
 * Le dernier id demandé est gardé, au cas où la page Gmail se monte après l'événement.
 */
const EVENEMENT_MAIL = 'cartable:ouvrir-mail'
let mailDemande: string | null = null

export function ouvrirMail(filId: string): void {
  mailDemande = filId
  aller('gmail')
  window.dispatchEvent(new CustomEvent<string>(EVENEMENT_MAIL, { detail: filId }))
}

/** Prend (et oublie) le mail demandé avant le montage de la page Gmail. */
export function prendreMailDemande(): string | null {
  const id = mailDemande
  mailDemande = null
  return id
}

export function surOuvrirMail(rappel: (filId: string) => void): () => void {
  const ecouteur = (e: Event): void => {
    mailDemande = null
    rappel((e as CustomEvent<string>).detail)
  }
  window.addEventListener(EVENEMENT_MAIL, ecouteur)
  return () => window.removeEventListener(EVENEMENT_MAIL, ecouteur)
}
