/**
 * Cloud (Nextcloud de Louis), jalon J3c : types et canaux IPC. Le rendu ne voit que des identifiants opaques, des noms
 * et des états : jamais un chemin, une adresse WebDAV ni un mot de passe.
 * Règle de Louis (12/12/2026) : rien n'est géré automatiquement. Chaque modification du Nextcloud et chaque
 * téléchargement part d'un clic ; seule la vérification (lecture seule) se fait à l'ouverture de la section.
 */
import type { TypeFichier } from './drive'

export const CANAUX_NEXTCLOUD = {
  etat: 'nextcloud:etat',
  connecter: 'nextcloud:connecter',
  annulerConnexion: 'nextcloud:annuler-connexion',
  deconnecter: 'nextcloud:deconnecter',
  tester: 'nextcloud:tester',
  etatChangement: 'nextcloud:etat-changement',

  lister: 'nextcloud:lister',
  ouvrir: 'nextcloud:ouvrir',
  enregistrer: 'nextcloud:enregistrer',
  ouvrirNavigateur: 'nextcloud:ouvrir-navigateur',
  creerDossier: 'nextcloud:creer-dossier',
  renommer: 'nextcloud:renommer',
  deplacer: 'nextcloud:deplacer',
  resoudreConflit: 'nextcloud:resoudre-conflit',
  demanderSuppression: 'nextcloud:demander-suppression',
  supprimer: 'nextcloud:supprimer',

  choisirEtEnvoyer: 'nextcloud:choisir-et-envoyer',
  envoyerDepot: 'nextcloud:envoyer-depot',
  envois: 'nextcloud:envois',
  repondreConflit: 'nextcloud:repondre-conflit',
  annulerEnvoi: 'nextcloud:annuler-envoi',
  reessayerEnvoi: 'nextcloud:reessayer-envoi',
  fermerEnvoi: 'nextcloud:fermer-envoi',
  envoisChangement: 'nextcloud:envois-changement',

  copies: 'nextcloud:copies',
  listerCopies: 'nextcloud:lister-copies',
  verifierCopies: 'nextcloud:verifier-copies',
  ajouterCopie: 'nextcloud:ajouter-copie',
  mettreAJourCopie: 'nextcloud:mettre-a-jour-copie',
  annulerCopie: 'nextcloud:annuler-copie',
  retirerCopie: 'nextcloud:retirer-copie',
  ouvrirCopie: 'nextcloud:ouvrir-copie',
  enregistrerCopie: 'nextcloud:enregistrer-copie',
  copieNavigateur: 'nextcloud:copie-navigateur',
  recommencerCopies: 'nextcloud:recommencer-copies',
  copiesChangement: 'nextcloud:copies-changement',

  allerConnecteurs: 'nextcloud:aller-connecteurs'
} as const

const MO = 1024 * 1024
/** Au-delà, Cartable demande confirmation avant de télécharger. */
export const SEUIL_AVERTISSEMENT = 500 * MO
/** Place totale que les copies hors ligne peuvent prendre sur le PC. */
export const LIMITE_COPIES = 5 * 1024 * MO

// ---------- Erreurs et réponses ----------

export type CodeErreurNextcloud =
  | 'adresse' // adresse saisie refusée
  | 'non_connecte'
  | 'reconnexion' // 401
  | 'injoignable' // serveur éteint, Tailscale coupé, délai dépassé
  | 'certificat' // certificat https non reconnu
  | 'redirection' // le serveur renvoie ailleurs
  | 'origine' // le serveur annonce une autre adresse que celle saisie
  | 'maintenance' // 503
  | 'interdit' // 403
  | 'introuvable' // 404 / 409
  | 'conflit' // nom déjà pris
  | 'modifie' // l'élément a changé depuis l'affichage (412)
  | 'verrouille' // 423
  | 'plein' // 507
  | 'trop_de_demandes' // 429
  | 'trop_gros'
  | 'place' // plus de place sur le PC
  | 'occupe' // une autre opération est en cours
  | 'nom' // nom refusé
  | 'jeton' // confirmation absente, expirée ou déjà utilisée
  | 'reponse' // réponse inattendue : rien de plus n'est fait
  | 'chiffrement'
  | 'disque' // lecture ou écriture impossible sur le PC
  | 'delai' // pas de retour du navigateur
  | 'annule'
  | 'http'
  | 'inconnue'

export interface ErreurNextcloudAffichee {
  code: CodeErreurNextcloud
  titre: string
  detail?: string
}

export type Reponse<T> = { ok: true; valeur: T } | { ok: false; erreur: ErreurNextcloudAffichee }

// ---------- Connexion ----------

/**
 * - `non_configure` : aucune adresse saisie ;
 * - `deconnecte` : adresse connue, pas de mot de passe d'application ;
 * - `attente` : page de connexion ouverte dans le navigateur ;
 * - `injoignable` : compte enregistré, mais le dernier appel n'a pas eu de réponse ;
 * - `a_reconnecter` : mot de passe d'application refusé (401).
 */
export type PhaseNextcloud = 'non_configure' | 'deconnecte' | 'attente' | 'connecte' | 'injoignable' | 'a_reconnecter'

export interface EtatNextcloud {
  phase: PhaseNextcloud
  adresse: string | null
  compte: string | null
  version: string | null
  erreur: ErreurNextcloudAffichee | null
  chiffrementDisponible: boolean
}

export const ETAT_NEXTCLOUD_VIDE: EtatNextcloud = {
  phase: 'non_configure',
  adresse: null,
  compte: null,
  version: null,
  erreur: null,
  chiffrementDisponible: true
}

/** Un compte Nextcloud est enregistré (même si le serveur ne répond pas en ce moment). */
export function compteEnregistre(phase: PhaseNextcloud): boolean {
  return phase === 'connecte' || phase === 'injoignable' || phase === 'a_reconnecter'
}

export interface ResultatConnexion {
  ok: boolean
  etat: EtatNextcloud
  erreur?: ErreurNextcloudAffichee
}

export interface ResultatTestNextcloud {
  ok: boolean
  titre: string
  detail?: string
  ms?: number
  /** Code stable du résultat (`CAR-3xx`), J5c. */
  code?: string
}

// ---------- Filets de sécurité du serveur ----------

/**
 * Ce qui permet de récupérer un fichier supprimé ou écrasé sur le Nextcloud. Le serveur de Louis n'a AUCUNE autre sauvegarde.
 * Faux quand le serveur ne l'annonce pas, ou ne répond pas : rien n'est promis sans preuve.
 */
export interface Filets {
  /** Corbeille (`files.undelete`) : un fichier supprimé y va. */
  corbeille: boolean
  /** Versions (`files.versioning`) : un fichier écrasé par un envoi y garde son ancien contenu. */
  versions: boolean
}

export const SANS_FILETS: Filets = { corbeille: false, versions: false }

// ---------- Parcourir le Nextcloud ----------

export interface ElementCloud {
  id: string
  nom: string
  dossier: boolean
  type: TypeFichier
  taille: number | null
  modifie: string | null
  /** S'ouvre dans le lecteur de Cartable. */
  pdf: boolean
  /** Droits annoncés par le serveur (qui reste seul juge). */
  droits: { modifier: boolean; supprimer: boolean }
  /** Déjà dans « Mes fichiers » (ajouté lui-même, ou dans un dossier ajouté). */
  dansCartable: boolean
}

export interface ListeCloud {
  elements: ElementCloud[]
  /** On peut créer et envoyer dans ce dossier. */
  ecriture: boolean
}

/** Nom déjà pris pendant un renommage ou un déplacement : rien n'a été fait, Louis décide. */
export interface ConflitNom {
  jeton: string
  nom: string
  dossier: boolean
  /** « Remplacer » n'est proposé qu'entre deux fichiers. */
  remplacable: boolean
  filets: Filets
  existant: { dossier: boolean; taille: number | null; modifie: string | null }
  /** Nom qui serait pris avec « Garder les deux ». */
  nomLibre: string
}

/** `note` : précision à montrer à Louis (ancien fichier resté de côté après un remplacement). */
export type ResultatDeplacement = { type: 'fait'; note?: string } | { type: 'conflit'; conflit: ConflitNom }

/** Suppression préparée par le principal : le jeton ne vaut qu'une fois, pour cet élément et cette version. */
export interface DemandeSuppression {
  jeton: string
  nom: string
  dossier: boolean
  taille: number | null
  filets: Filets
  /** Partage reçu ou espace monté : le supprimer en retire l'accès. */
  partage: boolean
}

// ---------- Envois ----------

export type ChoixConflit = 'garder' | 'remplacer' | 'fusionner' | 'ignorer'

export interface QuestionConflit {
  id: string
  nom: string
  dossier: boolean
  choix: ChoixConflit[]
  local: { taille: number | null; modifie: string | null }
  existant: { dossier: boolean; taille: number | null; modifie: string | null }
  nomLibre: string
  filets: Filets
  /** « Remplacer » passe par la mise de côté (l'ancien finit à la corbeille) ; sinon l'ancien contenu est écrasé. */
  miseDeCote: boolean
}

export type PhaseEnvoi = 'attente' | 'preparation' | 'envoi' | 'conflit' | 'termine' | 'echec' | 'annule'

export interface EtatEnvoi {
  id: string
  /** Nom du dossier de destination. */
  destination: string
  phase: PhaseEnvoi
  /** `remplaces` : parmi les `faits`, ceux qui ont pris la place d'un fichier du Nextcloud. */
  fichiers: { faits: number; total: number; ignores: number; remplaces: number }
  octets: { faits: number; total: number }
  enCours: string | null
  question: QuestionConflit | null
  erreur: ErreurNextcloudAffichee | null
  /** Le serveur réunit les morceaux : cette étape ne se coupe pas, « Annuler » attend sa réponse. */
  finalisation: boolean
  /** Parmi les échecs : le serveur n'a pas pu être relu, Louis doit vérifier lui-même. */
  incertains: number
  /** Éléments non envoyés avec la raison (200 premiers), et leur nombre. */
  echecs: Array<{ nom: string; titre: string }>
  nbEchecs: number
  /** Liens et raccourcis système non suivis. */
  liensIgnores: number
  /** Précisions après des remplacements réussis (ancien fichier resté de côté). */
  remarques: string[]
  /** Le dossier d'envoi temporaire n'a pas pu être effacé du Nextcloud. */
  nettoyageImpossible: boolean
}

// ---------- Mes fichiers (copies hors ligne) ----------

/**
 * - `absent` : pas (encore) téléchargé ; `nouvelle-version` : le serveur a une autre version ;
 * - `supprime` : disparu du Nextcloud, la copie reste ; `illisible` : à télécharger à nouveau.
 */
export type EtatCopie = 'a-jour' | 'nouvelle-version' | 'supprime' | 'absent' | 'illisible'

export interface Bilan {
  nouvellesVersions: number
  nouveaux: number
  supprimes: number
  absents: number
  illisibles: number
}

export const BILAN_VIDE: Bilan = { nouvellesVersions: 0, nouveaux: 0, supprimes: 0, absents: 0, illisibles: 0 }

/** Ce que « Mettre à jour » téléchargerait (les éléments disparus du serveur n'en font pas partie). */
export function aTelecharger(b: Bilan): number {
  return b.nouvellesVersions + b.nouveaux + b.absents + b.illisibles
}

export interface ElementCopie {
  id: string
  nom: string
  dossier: boolean
  type: TypeFichier
  taille: number | null
  modifie: string | null
  pdf: boolean
  etat: EtatCopie
  /** Ce qui attend dans ce dossier (tout son contenu). */
  bilan: Bilan
  /** Ajouté par Louis (et non contenu dans un dossier ajouté). */
  racine: boolean
  /** Fichiers lisibles hors ligne dans cet élément. */
  copies: number
  /** Dans le téléchargement en cours. */
  enCours: boolean
  /** Copie d'un élément supprimé dont un autre élément porte maintenant le nom. */
  homonyme: boolean
}

export interface TacheCopies {
  libelle: string
  /** Lecture de la liste des fichiers, avant tout téléchargement. */
  analyse: boolean
  faits: number
  total: number
  octets: number
  octetsTotal: number
  enCours: string | null
}

export interface EtatCopies {
  /** `index-illisible` : la liste des copies ne se déchiffre plus ; `cle-illisible` : copies à télécharger à nouveau. */
  stockage: 'ok' | 'index-illisible' | 'cle-illisible'
  /** Copies d'un autre compte Nextcloud que celui connecté : lisibles, mais ni vérifiées ni complétées. */
  autreCompte: boolean
  octets: number
  elements: number
  /** Change à chaque modification de la liste : le rendu relit alors le dossier affiché. */
  revision: number
  bilan: Bilan
  tache: TacheCopies | null
  verification: { enCours: boolean; derniere: string | null; erreur: ErreurNextcloudAffichee | null }
  /** Résultat de la dernière tâche, s'il faut le dire. */
  erreur: ErreurNextcloudAffichee | null
}

/** `a-confirmer` : rien n'est encore téléchargé, Louis doit accepter la taille. */
export type ResultatTelechargement = { type: 'lance' } | { type: 'rien' } | { type: 'a-confirmer'; jeton: string; taille: number }

/** Partie « nextcloud » de window.cartable. `null` en retour : demande refusée par le principal. */
export interface ApiNextcloud {
  etat(): Promise<EtatNextcloud | null>
  connecter(adresse: string): Promise<ResultatConnexion | null>
  annulerConnexion(): Promise<void>
  deconnecter(): Promise<ResultatConnexion | null>
  tester(): Promise<ResultatTestNextcloud | null>
  surEtat(rappel: (etat: EtatNextcloud) => void): () => void

  /** `null` : racine du compte. */
  lister(dossier: string | null): Promise<Reponse<ListeCloud> | null>
  ouvrir(id: string): Promise<Reponse<null> | null>
  /** « Enregistrer sous… » : faux si Louis a fermé la boîte de dialogue. */
  enregistrer(id: string): Promise<Reponse<boolean> | null>
  ouvrirNavigateur(id: string): void
  creerDossier(parent: string | null, nom: string): Promise<Reponse<null> | null>
  renommer(id: string, nom: string): Promise<Reponse<ResultatDeplacement> | null>
  deplacer(id: string, versDossier: string | null): Promise<Reponse<ResultatDeplacement> | null>
  resoudreConflit(jeton: string, choix: 'garder' | 'remplacer'): Promise<Reponse<ResultatDeplacement> | null>
  demanderSuppression(id: string): Promise<Reponse<DemandeSuppression> | null>
  supprimer(jeton: string): Promise<Reponse<null> | null>

  choisirEtEnvoyer(dossier: string | null, quoi: 'fichiers' | 'dossier'): Promise<Reponse<boolean> | null>
  /** Fichiers et dossiers déposés : le preload en tire les chemins, qui ne reviennent jamais au rendu. */
  envoyerDepot(dossier: string | null, fichiers: File[]): Promise<Reponse<boolean> | null>
  envois(): Promise<EtatEnvoi[] | null>
  repondreConflit(envoi: string, question: string, choix: ChoixConflit, pourTous: boolean): Promise<void>
  annulerEnvoi(envoi: string): Promise<void>
  reessayerEnvoi(envoi: string): Promise<void>
  fermerEnvoi(envoi: string): Promise<void>
  surEnvois(rappel: (envois: EtatEnvoi[]) => void): () => void

  copies(): Promise<EtatCopies | null>
  /** Contenu d'un dossier copié (`null` : les éléments ajoutés). Renvoie null s'il n'existe plus. */
  listerCopies(dossier: string | null): Promise<ElementCopie[] | null>
  /** Compare avec le Nextcloud, en lecture seule ; ne télécharge rien. */
  verifierCopies(): Promise<void>
  ajouterCopie(id: string, jeton?: string): Promise<Reponse<ResultatTelechargement> | null>
  /** `null` : tout mettre à jour. */
  mettreAJourCopie(id: string | null, jeton?: string): Promise<Reponse<ResultatTelechargement> | null>
  annulerCopie(): Promise<void>
  /** Efface la copie de ce PC, et seulement elle. */
  retirerCopie(id: string): Promise<Reponse<null> | null>
  ouvrirCopie(id: string): Promise<Reponse<null> | null>
  enregistrerCopie(id: string): Promise<Reponse<boolean> | null>
  copieNavigateur(id: string): void
  /** Liste des copies illisible : tout effacer de ce PC et repartir de zéro (clic de Louis). */
  recommencerCopies(): Promise<Reponse<null> | null>
  surCopies(rappel: (etat: EtatCopies) => void): () => void

  allerConnecteurs(): void
}
