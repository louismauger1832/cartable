/**
 * Bloc « Actualités » de l'Accueil (jalon J6) : contrat figé par l'engineer, LECTURE SEULE.
 * Remplace la tuile Cloud. Aucune notification système (décision de Louis) : seulement ce bloc.
 * Sources : École Directe (nouvelle note, changement d'emploi du temps) et Gmail (professeur absent : ces annonces
 * arrivent par mail, pas par l'emploi du temps).
 */
import type { PageId } from './types'

export const CANAUX_ACTUALITES = {
  lister: 'actualites:lister',
  marquerLues: 'actualites:marquer-lues',
  changement: 'actualites:changement'
} as const

export type TypeActualite = 'note' | 'edt' | 'prof_absent'

export interface Actualite {
  /** Stable : la même actualité garde le même id d'une actualisation à l'autre (pas de doublon). */
  id: string
  type: TypeActualite
  source: 'ecoledirecte' | 'gmail'
  /** Ex. « Nouvelle note en Mathématiques : 15,5/20 », « Cours d'anglais annulé jeudi 10 h », « M. X absent vendredi ». */
  titre: string
  detail: string | null
  /** Moment de l'événement ou de sa découverte (ISO). */
  date: string
  /** Où aller au clic : une page de la fenêtre principale, ou la fenêtre École Directe. */
  cible: { page: PageId; idMail?: string } | { outil: 'ecole-directe' } | null
  lue: boolean
}

export interface ApiActualites {
  /** Les plus récentes d'abord (60 au plus, 30 jours au plus). */
  lister(): Promise<Actualite[]>
  /** Marque lues les actualités données (toutes si `ids` est absent). */
  marquerLues(ids?: string[]): Promise<Actualite[]>
  surChangement(rappel: (liste: Actualite[]) => void): () => void
}
