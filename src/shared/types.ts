import type { ApiServeur } from './serveur'
import type { ApiGoogle } from './google'
import type { ApiCours } from './cours'
import type { ApiGmail } from './gmail'
import type { ApiAgenda } from './agenda'
import type { ApiDrive } from './drive'
import type { ApiConnecteurs } from './connecteurs'
import type { ApiNextcloud } from './nextcloud'
import type { ApiCaptures } from './captures'
import type { ApiWolfram } from './wolfram'
import type { ApiEcoleDirecte } from './ecoledirecte'
import type { ApiActualites } from './actualites'
import type { ApiClaude } from './claude'
import type { ApiRecherche } from './recherche'
/** Types partagés entre le principal, le preload et le rendu. */

export type PageId = 'accueil' | 'cours' | 'gmail' | 'agenda' | 'drive' | 'parametres'

export type OutilId = 'calculatrice' | 'ecole-directe' | 'claude-code'

export type EtatServeur = 'ok' | 'alerte' | 'hors_tension' | 'hors_reseau' | 'inconnu'

export interface InfosApp {
  nom: string
  version: string
  electron: string
  chrome: string
  empaquetee: boolean
  /** Compteur de fréquence de dev affiché (variable d'environnement CARTABLE_FPS=1). */
  compteurFps: boolean
}

/**
 * Curseur maison (point + anneau à ressort + halo).
 * « auto » : actif, sauf si Windows demande de réduire les animations (désactivé d'office).
 * « oui » / « non » : choix explicite fait dans les Paramètres.
 */
export type ChoixCurseur = 'auto' | 'oui' | 'non'

export interface Reglages {
  curseurAnime: ChoixCurseur
}

export const REGLAGES_DEFAUT: Reglages = {
  curseurAnime: 'auto'
}

/** Le curseur maison est-il affiché ? */
export function curseurActif(reglages: Reglages, mouvementReduit: boolean): boolean {
  if (reglages.curseurAnime === 'auto') return !mouvementReduit
  return reglages.curseurAnime === 'oui'
}

export type PhaseMaj =
  | 'desactivee' // en développement
  | 'inactive' // rien de lancé pour l'instant
  | 'verification'
  | 'a_jour'
  | 'disponible' // trouvée, téléchargement imminent
  | 'telechargement'
  | 'prete' // téléchargée, prête à installer
  | 'erreur'

export interface EtatMaj {
  phase: PhaseMaj
  /** Version proposée (si une mise à jour existe). */
  version?: string
  /** Progression du téléchargement, de 0 à 100. */
  progression?: number
  /** Message lisible (erreur ou précision). */
  message?: string
  /** Horodatage ISO de la dernière vérification terminée. */
  derniereVerification?: string
}

/** API exposée au rendu par le preload, sous `window.cartable`. */
export interface CartableApi {
  fenetre: {
    reduire(): void
    basculerAgrandir(): void
    fermer(): void
    estAgrandie(): Promise<boolean>
    surChangementAgrandie(rappel: (agrandie: boolean) => void): () => void
  }
  outils: {
    ouvrir(id: OutilId): Promise<void>
  }
  app: {
    infos(): Promise<InfosApp>
  }
  maj: {
    etat(): Promise<EtatMaj>
    verifier(): Promise<EtatMaj>
    installer(): Promise<void>
    surChangement(rappel: (etat: EtatMaj) => void): () => void
  }
  reglages: {
    lire(): Promise<Reglages>
    ecrire(partiel: Partial<Reglages>): Promise<Reglages>
    surChangement(rappel: (reglages: Reglages) => void): () => void
  }
  navigation: {
    surAller(rappel: (page: PageId) => void): () => void
  }
  /** Encart serveur (jalon J2). */
  serveur: ApiServeur
  /** Classroom, Gmail, lecteur PDF (jalon J3). */
  google: ApiGoogle
  /** Classroom natif (J3b-2). */
  cours: ApiCours
  /** Gmail natif (J3b-2). */
  gmail: ApiGmail
  /** Agenda, évaluations, accueil (J3b-2). */
  agenda: ApiAgenda
  /** Drive (J3b-2). */
  drive: ApiDrive
  /** Onglet Connecteurs : connexion Google par API (jalon J3b-1). */
  connecteurs: ApiConnecteurs
  /** Cloud : le Nextcloud de Louis (J3c). */
  nextcloud: ApiNextcloud
  /** Capture d'une zone du lecteur PDF en fenêtre flottante (P1). */
  captures: ApiCaptures
  /** Wolfram|Alpha en secours de la calculatrice (J5a). */
  wolfram: ApiWolfram
  /** École Directe (J6). */
  ecoleDirecte: ApiEcoleDirecte
  /** Bloc Actualités de l'Accueil (J6). */
  actualites: ApiActualites
  /** Claude professeur (J7). */
  claude: ApiClaude
  /** Recherche globale, Ctrl K. */
  recherche: ApiRecherche
}
