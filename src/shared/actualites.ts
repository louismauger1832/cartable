/**
 * Bloc « Actualités » de l'Accueil (jalon J6) : contrat figé par l'engineer, LECTURE SEULE.
 * Remplace la tuile Cloud. Aucune notification système (décision de Louis) : seulement ce bloc.
 * Source : École Directe (nouvelle note, changement d'emploi du temps). La détection des professeurs absents dans les
 * mails a été abandonnée (décision de Louis, 20/12/2026).
 */
import type { PageId } from './types'

export const CANAUX_ACTUALITES = {
  lister: 'actualites:lister',
  marquerLues: 'actualites:marquer-lues',
  changement: 'actualites:changement'
} as const

export type TypeActualite = 'note' | 'edt'

export interface Actualite {
  /** Stable : la même actualité garde le même id d'une actualisation à l'autre (pas de doublon). */
  id: string
  type: TypeActualite
  source: 'ecoledirecte'
  /** Ex. « Nouvelle note en Mathématiques : 15,5/20 », « Cours d'anglais annulé jeudi 10 h ». */
  titre: string
  detail: string | null
  /** Moment de l'événement ou de sa découverte (ISO). */
  date: string
  /** Où aller au clic : une page de la fenêtre principale, ou la fenêtre École Directe. */
  cible: { page: PageId } | { outil: 'ecole-directe' } | null
  lue: boolean
}

export interface ApiActualites {
  /** Les plus récentes d'abord (60 au plus, 30 jours au plus). */
  lister(): Promise<Actualite[]>
  /** Marque lues les actualités données (toutes si `ids` est absent). */
  marquerLues(ids?: string[]): Promise<Actualite[]>
  surChangement(rappel: (liste: Actualite[]) => void): () => void
}
