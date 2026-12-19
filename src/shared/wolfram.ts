/**
 * Wolfram|Alpha en secours de la calculatrice (jalon J5a) : contrat figé par l'engineer, LECTURE SEULE.
 * La clé (AppID) ne revient jamais au rendu : il ne voit que l'état. Toute requête part du processus principal.
 */

export const CANAUX_WOLFRAM = {
  etat: 'wolfram:etat',
  enregistrer: 'wolfram:enregistrer',
  oublier: 'wolfram:oublier',
  tester: 'wolfram:tester',
  demander: 'wolfram:demander',
  changement: 'wolfram:changement'
} as const

/** Offre gratuite de Wolfram|Alpha : 2000 requêtes par mois. */
export const LIMITE_MOIS_WOLFRAM = 2000

export interface EtatWolfram {
  /** Une clé est enregistrée (chiffrée). */
  configure: boolean
  /** safeStorage disponible (sinon la clé ne peut pas être gardée). */
  chiffrementDisponible: boolean
  /** Requêtes envoyées ce mois-ci depuis ce PC (compteur local). */
  requetesCeMois: number
  limiteMois: typeof LIMITE_MOIS_WOLFRAM
}

export interface PodWolfram {
  titre: string
  texte: string
  /** Image du pod en data: URL, téléchargée par le principal. */
  image?: string
}

export type ReponseWolfram =
  | { ok: true; pods: PodWolfram[]; lien: string }
  /** `code` : code stable de l'échec (`CAR-4xx`, J5c), facultatif ; l'outil calculatrice peut l'afficher avec CodeErreur. */
  | { ok: false; erreur: string; lien: string; code?: string }

export interface ResultatTestWolfram {
  ok: boolean
  titre: string
  detail?: string
  /** Code stable du résultat (`CAR-4xx`), J5c. */
  code?: string
}

/** Partie « wolfram » de window.cartable (fenêtre principale et fenêtres outils). */
export interface ApiWolfram {
  etat(): Promise<EtatWolfram>
  /** Enregistre la clé (chiffrée) ; la clé ne transite qu'une fois, du rendu vers le principal. */
  enregistrer(cle: string): Promise<EtatWolfram>
  oublier(): Promise<EtatWolfram>
  tester(): Promise<ResultatTestWolfram>
  /** Question en anglais, 300 caractères au plus. */
  demander(question: string): Promise<ReponseWolfram>
  surChangement(rappel: (etat: EtatWolfram) => void): () => void
}
