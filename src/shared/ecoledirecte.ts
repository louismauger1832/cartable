/**
 * École Directe (jalon J6) : contrat figé par l'engineer, LECTURE SEULE pour les travailleurs.
 * Toute requête part du processus principal (src/main/ecoledirecte/, bibliothèque @blockshub/blocksdirecte enfermée
 * dans ce module). Identifiant, mot de passe, jeton et clés de double authentification ne reviennent JAMAIS au rendu.
 * Dates : chaînes ISO 8601 (« 2026-12-21T08:00:00 » en heure locale pour l'emploi du temps, « 2026-12-21 » pour un jour).
 */

export const CANAUX_ED = {
  etat: 'ed:etat',
  connecter: 'ed:connecter',
  repondre: 'ed:repondre',
  annuler: 'ed:annuler',
  deconnecter: 'ed:deconnecter',
  actualiser: 'ed:actualiser',
  donnees: 'ed:donnees',
  edt: 'ed:edt',
  changement: 'ed:changement'
} as const

/**
 * - `non_configure` : aucun identifiant enregistré ;
 * - `connexion` : connexion en cours ;
 * - `double_auth` : École Directe pose sa question de sécurité (voir `question`) ;
 * - `connecte` : session valide (ou reconnexion automatique possible avec les identifiants chiffrés) ;
 * - `erreur` : dernière tentative en échec (voir `erreur`).
 */
export type PhaseED = 'non_configure' | 'connexion' | 'double_auth' | 'connecte' | 'erreur'

export interface QuestionDoubleAuth {
  question: string
  propositions: string[]
}

/** Erreur affichable : `code` est un code stable `CAR-6xx` de src/shared/codes.ts (J5c). */
export interface ErreurED {
  code: string
  titre: string
  detail?: string
}

export interface EtatED {
  phase: PhaseED
  /** Élève connecté (prénom nom), sa classe ; null si non connecté. */
  compte: { nom: string; classe: string | null; etablissement: string | null } | null
  question: QuestionDoubleAuth | null
  erreur: ErreurED | null
  /** Dernière actualisation réussie (ISO), null si jamais. */
  derniereMaj: string | null
  /** Une actualisation est en cours. */
  enCours: boolean
  chiffrementDisponible: boolean
}

export interface NoteED {
  id: string
  codeMatiere: string
  matiere: string
  devoir: string
  /** Jour de l'évaluation (AAAA-MM-JJ). */
  date: string
  /** Valeur numérique sur `sur`, null si non numérique (« Abs », « Disp », « NE »…). */
  valeur: number | null
  /** Texte tel qu'École Directe l'affiche (« 15,5 », « Abs »). */
  texte: string
  sur: number
  coef: number
  moyenneClasse: number | null
  min: number | null
  max: number | null
  /** Identifiant de la période (`PeriodeED.id`). */
  periode: string
  nonSignificative: boolean
}

export interface MoyenneMatiereED {
  codeMatiere: string
  matiere: string
  periode: string
  eleve: number | null
  classe: number | null
  min: number | null
  max: number | null
  coef: number
  professeurs: string[]
}

export interface PeriodeED {
  id: string
  nom: string
  debut: string
  fin: string
  moyenneGenerale: number | null
  moyenneClasse: number | null
  cloturee: boolean
}

export interface CoursED {
  id: string
  /** Début et fin en heure locale (ISO sans fuseau). */
  debut: string
  fin: string
  matiere: string
  codeMatiere: string
  professeur: string | null
  salle: string | null
  /** Couleur de la matière donnée par École Directe (#rrggbb), si présente. */
  couleur: string | null
  annule: boolean
  /** Cours déplacé, changé de salle ou de professeur. */
  modifie: boolean
  type: 'cours' | 'permanence' | 'autre'
}

export interface EvenementVieScolaireED {
  id: string
  type: 'absence' | 'retard' | 'sanction' | 'encouragement' | 'autre'
  /** Jour (AAAA-MM-JJ). */
  date: string
  libelle: string
  /** null si la notion ne s'applique pas (sanction, encouragement). */
  justifie: boolean | null
  motif: string | null
  /** Durée telle qu'École Directe la donne (« 00:10 », « 1 demi-journée »), si donnée. */
  duree: string | null
  /** Heures de début et de fin (« 08:00 », « 08:10 ») d'une absence ou d'un retard, si École Directe les donne. */
  heureDebut?: string | null
  heureFin?: string | null
}

/** Dernières données connues (cache chiffré sur le PC, lisible sans réseau). */
export interface DonneesED {
  notes: NoteED[]
  moyennes: MoyenneMatiereED[]
  periodes: PeriodeED[]
  /** Emploi du temps de la semaine courante et de la suivante. */
  edt: CoursED[]
  vieScolaire: EvenementVieScolaireED[]
  /** Moment de la récupération (ISO). */
  majLe: string
  /** Rubriques qu'École Directe n'a pas pu donner cette fois (réponse illisible), affichées dans le bandeau. */
  manquantes?: string[]
}

export type ResultatED = { ok: true; donnees: DonneesED } | { ok: false; erreur: ErreurED }

/** Partie « ecoleDirecte » de window.cartable (fenêtre principale et fenêtres outils). */
export interface ApiEcoleDirecte {
  etat(): Promise<EtatED>
  /** Enregistre les identifiants (chiffrés) et se connecte ; peut aboutir en `double_auth`. */
  connecter(identifiant: string, motDePasse: string): Promise<EtatED>
  /** Réponse à la question de double authentification (une des `propositions`). */
  repondre(reponse: string): Promise<EtatED>
  annuler(): Promise<EtatED>
  /** Oublie identifiants, jeton, clés et cache. */
  deconnecter(): Promise<EtatED>
  /** Va chercher les données (à l'ouverture de la fenêtre et au clic « Actualiser » seulement). */
  actualiser(): Promise<ResultatED>
  /** Dernières données en cache, sans réseau (null si aucune). */
  donnees(): Promise<DonneesED | null>
  /** Emploi du temps entre deux jours (AAAA-MM-JJ, inclus), pour l'Agenda ; réseau si hors du cache. */
  edt(debut: string, fin: string): Promise<CoursED[] | null>
  surChangement(rappel: (etat: EtatED) => void): () => void
}
