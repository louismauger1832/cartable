/**
 * Claude « professeur » (jalon J7) : contrat figé par l'engineer, LECTURE SEULE pour les travailleurs.
 * Le processus principal (src/main/claude/) pilote la commande `claude` installée sur le PC (abonnement de Louis) en mode
 * non interactif (`-p`, flux JSON en entrée et en sortie), avec des outils de LECTURE seulement (lire, chercher, web) et
 * une consigne de professeur. Il travaille dans `Documents\Cartable Claude`. Aucun terminal.
 */

export const CANAUX_CLAUDE = {
  etat: 'claude:etat',
  lister: 'claude:lister',
  ouvrir: 'claude:ouvrir',
  nouvelle: 'claude:nouvelle',
  envoyer: 'claude:envoyer',
  arreter: 'claude:arreter',
  supprimer: 'claude:supprimer',
  expliquerZone: 'claude:expliquer-zone',
  seConnecter: 'claude:se-connecter',
  evenement: 'claude:evenement',
  changement: 'claude:changement'
} as const

/** Erreur affichable ; `code` : code stable `CAR-8xx` de src/shared/codes.ts. */
export interface ErreurClaude {
  code: string
  titre: string
  detail?: string
}

export interface EtatClaude {
  /** La commande `claude` est trouvée et répond. */
  disponible: boolean
  version: string | null
  /** Dossier de travail (affiché à Louis). */
  dossier: string
  erreur: ErreurClaude | null
  /** Conversation dont une réponse est en cours, sinon null. */
  enCours: string | null
  /** La session de `claude` a expiré : Louis doit se reconnecter (`claude auth login`, tapé par lui). */
  besoinConnexion: boolean
}

/** Ce que Louis joint à un message : une image (zone de PDF, PNG) ou un fichier glissé (copié dans le dossier). */
export type PieceJointe =
  | { type: 'image'; png: Uint8Array; nom: string }
  | { type: 'fichier'; chemin: string }

export interface OutilUtilise {
  /** Nom lisible (« Lecture d'un fichier », « Recherche web »…). */
  libelle: string
  /** Détail court sans donnée sensible (nom de fichier, requête). */
  detail: string | null
}

export interface MessageClaude {
  id: string
  role: 'eleve' | 'claude'
  /** Markdown (formules en $…$ / $$…$$ pour KaTeX). */
  texte: string
  /** Vignettes des images jointes (data: URL, PNG réduit). */
  images: string[]
  /** Fichiers joints (noms seulement). */
  fichiers: string[]
  outils: OutilUtilise[]
  etat: 'en_cours' | 'fini' | 'arrete' | 'erreur'
  erreur: ErreurClaude | null
  /** ISO. */
  date: string
}

export interface ResumeConversation {
  id: string
  titre: string
  /** ISO de la dernière activité. */
  maj: string
}

export interface Conversation extends ResumeConversation {
  messages: MessageClaude[]
}

/**
 * Événements de flux (une réponse en cours) : `morceau` ajoute du texte au message de Claude, `outil` signale un outil
 * utilisé, `fin` donne le message complet, `erreur` l'arrête.
 */
export type EvenementClaude =
  | { type: 'debut'; conversation: string; message: MessageClaude }
  | { type: 'morceau'; conversation: string; message: string; texte: string }
  | { type: 'outil'; conversation: string; message: string; outil: OutilUtilise }
  | { type: 'fin'; conversation: string; message: MessageClaude }
  | { type: 'erreur'; conversation: string; message: string; erreur: ErreurClaude }

export type Resultat = { ok: true } | { ok: false; erreur: ErreurClaude }

/** Partie « claude » de window.cartable (fenêtre principale et fenêtres outils). */
export interface ApiClaude {
  etat(): Promise<EtatClaude>
  lister(): Promise<ResumeConversation[]>
  ouvrir(id: string): Promise<Conversation | null>
  nouvelle(): Promise<Conversation>
  /** Envoie un message ; la réponse arrive par `surEvenement`. */
  envoyer(conversation: string, texte: string, pieces: PieceJointe[]): Promise<Resultat>
  arreter(conversation: string): Promise<void>
  supprimer(id: string): Promise<ResumeConversation[]>
  /**
   * Depuis le lecteur PDF : ouvre la fenêtre Claude, crée une conversation avec l'image de la zone et lance l'explication
   * (« Explique-moi ce qu'il y a dans cette zone… »). `document` et `page` servent de contexte.
   */
  expliquerZone(png: Uint8Array, contexte: { document: string; page: number }): Promise<Resultat>
  /** Ouvre une fenêtre de terminal qui lance `claude auth login` (Louis s'y connecte lui-même). */
  seConnecter(): Promise<void>
  /** Chemin d'un fichier glissé dans la fenêtre (webUtils.getPathForFile, fait dans le preload). */
  cheminFichier(fichier: File): string
  surEvenement(rappel: (e: EvenementClaude) => void): () => void
  surChangement(rappel: (etat: EtatClaude) => void): () => void
}
