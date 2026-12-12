import type { ErreurAffichee } from './connecteurs'

/**
 * Gmail natif (J3b-2 B) : types et canaux IPC partagés par le principal, le preload et le rendu.
 * Toutes les requêtes à l'API Gmail partent du processus principal ; le rendu ne reçoit que des données mises en
 * forme et du HTML déjà ASSAINI (jamais de jeton).
 */

export const CANAUX_GMAIL = {
  etat: 'gmail:etat',
  etatChangement: 'gmail:etat-changement',
  dossiers: 'gmail:dossiers',
  dossiersChangement: 'gmail:dossiers-changement',
  fils: 'gmail:fils',
  plus: 'gmail:plus',
  filsChangement: 'gmail:fils-changement',
  lireFil: 'gmail:lire-fil',
  marquer: 'gmail:marquer',
  afficherImages: 'gmail:afficher-images',
  ouvrirPieceJointe: 'gmail:ouvrir-piece-jointe',
  enregistrerPieceJointe: 'gmail:enregistrer-piece-jointe',
  ouvrirLien: 'gmail:ouvrir-lien',
  ouvrirDansGmail: 'gmail:ouvrir-dans-gmail',
  actualiser: 'gmail:actualiser',
  allerConnecteurs: 'gmail:aller-connecteurs',
  nonLus: 'gmail:non-lus',
  nonLusChangement: 'gmail:non-lus-changement'
} as const

/** Identifiant du dossier « Boîte de réception » (libellé système Gmail). */
export const BOITE_RECEPTION = 'INBOX'

/**
 * - `connecte` : Google connecté, données fraîches ou en cache ;
 * - `reconnexion` : la connexion Google est en erreur (jeton expiré…) : le cache reste affiché avec un bandeau ;
 * - `non_connecte` : aucun compte Google connecté : état vide « Connecte ton compte Google ».
 */
export type ConnexionGmail = 'connecte' | 'reconnexion' | 'non_connecte'

export interface EtatGmail {
  connexion: ConnexionGmail
  /** Adresse du compte connecté (affichage). */
  compte: string | null
  /** Dernier rafraîchissement réussi (ms depuis 1970), null si jamais. */
  majA: number | null
  /** Un rafraîchissement est en cours. */
  enCours: boolean
  /** Dernière erreur de rafraîchissement (Google injoignable, quota…). */
  erreur: ErreurAffichee | null
}

/** Dossier de la colonne de gauche : un libellé Gmail (« Prof/Sous-dossier » = enfant de « Prof »). */
export interface Dossier {
  /** Identifiant du libellé ; null pour un parent qui n'existe pas comme libellé (« Prof » de « Prof/Sous »). */
  id: string | null
  /** Dernier segment du nom (« Sous-dossier »). */
  nom: string
  /** Nom complet (« Prof/Sous-dossier ») : clé stable pour l'état déplié. */
  chemin: string
  /** Fils non lus portant ce libellé. */
  nonLus: number
  /** Non-lus de ce dossier et de tous ses sous-dossiers. */
  nonLusTotal: number
  enfants: Dossier[]
}

export interface ArbreGmail {
  boiteNonLus: number
  libelles: Dossier[]
}

export interface Personne {
  nom: string
  adresse: string
}

/** Ligne de la liste des fils. */
export interface ResumeFil {
  id: string
  /** Expéditeurs lisibles (« Mme Martin, moi »). */
  expediteurs: string
  objet: string
  extrait: string
  /** Date du dernier message (ms). */
  date: number
  nonLu: boolean
  pieceJointe: boolean
  nbMessages: number
  /** historyId du fil : sert à ne pas recharger un fil qui n'a pas changé. */
  version: string
}

export interface ListeFils {
  dossierId: string
  fils: ResumeFil[]
  /** Il reste des fils à charger (« Charger plus »). */
  suivante: boolean
  majA: number | null
}

export interface PieceJointe {
  /** Identifiant de la partie MIME (« 1 », « 2.1 ») : stable, contrairement à l'attachmentId de Gmail. */
  partId: string
  nom: string
  type: string
  taille: number
  pdf: boolean
}

export interface MessageLu {
  id: string
  de: Personne
  a: Personne[]
  cc: Personne[]
  date: number
  extrait: string
  nonLu: boolean
  /** HTML assaini (aucun script, aucun style dangereux, images distantes bloquées sauf demande). */
  html: string
  /** Fond du corps : clair pour un mail HTML (conçu pour un fond blanc), sombre pour un mail texte. */
  fond: 'clair' | 'sombre'
  /** Nombre d'images distantes bloquées (bouton « Afficher les images » si > 0). */
  imagesBloquees: number
  piecesJointes: PieceJointe[]
}

export interface FilLu {
  id: string
  objet: string
  messages: MessageLu[]
}

export type ResultatLecture =
  | { ok: true; fil: FilLu; /** Lu depuis le cache local (Google injoignable). */ horsLigne: boolean }
  | { ok: false; erreur: ErreurAffichee }

export type ResultatPieceJointe = { ok: true } | { ok: false; message: string }

/** Partie « gmail » de window.cartable. */
export interface ApiGmail {
  etat(): Promise<EtatGmail | null>
  surEtat(rappel: (etat: EtatGmail) => void): () => void
  dossiers(): Promise<ArbreGmail | null>
  surDossiers(rappel: (arbre: ArbreGmail) => void): () => void
  /** Liste en cache tout de suite ; le principal la rafraîchit ensuite et prévient par surFils. */
  fils(dossierId: string): Promise<ListeFils | null>
  /** Page suivante du dossier. */
  plus(dossierId: string): Promise<ListeFils | null>
  surFils(rappel: (liste: ListeFils) => void): () => void
  /** Lit un fil et le marque comme lu. */
  lireFil(filId: string): Promise<ResultatLecture | null>
  marquer(filId: string, lu: boolean): Promise<boolean>
  /** Télécharge les images distantes d'un message (processus principal) : renvoie le HTML assaini avec les images. */
  afficherImages(filId: string, messageId: string): Promise<string | null>
  /** Pièce jointe PDF → lecteur PDF de la page Gmail. */
  ouvrirPieceJointe(messageId: string, partId: string): Promise<ResultatPieceJointe | null>
  /** Enregistre une pièce jointe (boîte « Enregistrer sous »). */
  enregistrerPieceJointe(messageId: string, partId: string): Promise<ResultatPieceJointe | null>
  /** Lien d'un mail : ouvert dans le navigateur par défaut (http, https, mailto seulement). */
  ouvrirLien(url: string): void
  /** Ouvre le fil (ou la boîte de réception) dans Gmail sur le web. */
  ouvrirDansGmail(filId: string | null): void
  actualiser(): Promise<void>
  /** Affiche Paramètres → Connecteurs. */
  allerConnecteurs(): void
  /** Fils non lus de la boîte de réception (null = inconnu : pas connecté ou pas encore chargé). */
  nonLus(): Promise<number | null>
  /** Pastille de l'onglet Gmail de la barre latérale. */
  surNonLus(rappel: (n: number | null) => void): () => void
}
