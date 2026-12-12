/** Drive (J3b-2 D) : types et canaux IPC. Périmètre du travailleur D. Lecture seule : rien n'est modifié sur Drive. */
import type { ErreurAffichee } from './connecteurs'

export const CANAUX_DRIVE = {
  cache: 'drive:cache',
  lister: 'drive:lister',
  ouvrir: 'drive:ouvrir',
  ouvrirNavigateur: 'drive:ouvrir-navigateur',
  ouvrirConnecteurs: 'drive:ouvrir-connecteurs'
} as const

/** Type MIME d'un raccourci Drive (petite flèche sur l'icône). */
export const MIME_RACCOURCI_DRIVE = 'application/vnd.google-apps.shortcut'

/** Les trois entrées de la colonne de gauche. */
export type EspaceDrive = 'mon-drive' | 'partages' | 'recents'
export const ESPACES_DRIVE: readonly EspaceDrive[] = ['mon-drive', 'partages', 'recents']

export function estEspaceDrive(v: unknown): v is EspaceDrive {
  return v === 'mon-drive' || v === 'partages' || v === 'recents'
}

/** Famille de fichier (icône, libellé, ouverture). */
export type TypeFichier =
  | 'dossier'
  | 'pdf'
  | 'document'
  | 'tableur'
  | 'presentation'
  | 'dessin'
  | 'formulaire'
  | 'image'
  | 'video'
  | 'audio'
  | 'archive'
  | 'texte'
  | 'raccourci'
  | 'autre'

export interface FichierDrive {
  id: string
  nom: string
  mimeType: string
  type: TypeFichier
  /** Date affichée et triée (ISO) : modification, ou dernière ouverture par toi dans Récents. */
  date: string | null
  /** Taille en octets (null pour les documents Google et les dossiers). */
  taille: number | null
  /** Nom du propriétaire (premier), si connu. */
  proprietaire: string | null
  /** S'ouvre dans le lecteur de Cartable (PDF, ou document Google exporté en PDF). */
  lisible: boolean
  /** Raccourci vers un dossier : on y entre comme dans un dossier (id de la cible). */
  dossierCible: string | null
}

/** Ce que l'explorateur demande : un espace, un dossier (null = racine de l'espace), une recherche globale par nom. */
export interface DemandeListe {
  espace: EspaceDrive
  dossier: string | null
  /** Non vide : recherche dans tout le Drive (le dossier est ignoré). */
  recherche: string
}

export interface ListeDrive {
  fichiers: FichierDrive[]
  /** Date du dernier rafraîchissement réussi (ISO). */
  misAJour: string
  /** Faux si le dossier contient plus d'éléments que la limite chargée (1 000). */
  complet: boolean
}

export type ReponseListe = { ok: true; liste: ListeDrive } | { ok: false; erreur: ErreurAffichee }

/** Résultat d'un clic : ouvert dans le lecteur, à ouvrir dans le navigateur, échec (message affiché par le lecteur), ou remplacé par une ouverture plus récente. */
export type ResultatOuverture = 'pdf' | 'pas-pdf' | 'erreur' | 'remplacee'

/** Partie « drive » de window.cartable. */
export interface ApiDrive {
  /** Liste gardée en cache local (affichage instantané), ou null. */
  cache(demande: DemandeListe): Promise<ListeDrive | null>
  /** Liste à jour depuis Google (et mise en cache). */
  lister(demande: DemandeListe): Promise<ReponseListe | null>
  /** Ouvre le fichier dans le lecteur de la page Drive (PDF, ou Docs/Sheets/Slides exporté en PDF). */
  ouvrir(id: string): Promise<ResultatOuverture | null>
  /** Ouvre le fichier ou le dossier dans le navigateur par défaut. */
  ouvrirNavigateur(id: string): void
  /** Va à Paramètres (onglet Connecteurs) pour connecter Google. */
  ouvrirConnecteurs(): void
}
