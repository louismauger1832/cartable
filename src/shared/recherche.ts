/**
 * Recherche globale (Ctrl K) : Gmail et Nextcloud cherchent côté principal (leurs API) ; Cours, Drive et conversations
 * Claude passent par leurs propres API. Rien n'est gardé : chaque frappe (après une courte pause) relance la recherche.
 */
import type { ResumeFil } from './gmail'

export const CANAUX_RECHERCHE = {
  gmail: 'recherche:gmail',
  nextcloud: 'recherche:nextcloud'
} as const

/** Fichier du Nextcloud trouvé ; `id` s'ouvre comme dans la liste du Cloud. */
export interface TrouveCloud {
  id: string
  nom: string
  dossier: boolean
  pdf: boolean
  /** Chemin complet dans le Nextcloud (affiché en petit). */
  chemin: string
}

export interface ApiRecherche {
  /** Fils Gmail (syntaxe de recherche de Gmail) ; liste vide si Gmail n'est pas connecté. */
  gmail(texte: string): Promise<ResumeFil[]>
  nextcloud(texte: string): Promise<TrouveCloud[]>
}
