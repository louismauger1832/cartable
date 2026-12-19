/**
 * Onglet Connecteurs (jalon J3b-1) : types et canaux IPC partagés par le principal, le preload et le rendu.
 * Aucun jeton ni secret ne passe ici : le rendu ne voit que l'état (phase, adresse du compte, erreur lisible).
 */

export const CANAUX_CONNECTEURS = {
  googleEtat: 'connecteurs:google:etat',
  googleImporterClient: 'connecteurs:google:importer-client',
  googleOublierClient: 'connecteurs:google:oublier-client',
  googleConnecter: 'connecteurs:google:connecter',
  googleAnnuler: 'connecteurs:google:annuler',
  googleDeconnecter: 'connecteurs:google:deconnecter',
  googleTester: 'connecteurs:google:tester',
  googleChangement: 'connecteurs:google:changement'
} as const

/**
 * - `non_configure` : aucun fichier client importé ;
 * - `deconnecte` : fichier client présent, pas de jeton ;
 * - `connexion` : page de consentement ouverte dans le navigateur, Cartable attend le retour ;
 * - `connecte` : jeton de rafraîchissement enregistré (chiffré) ;
 * - `erreur` : dernière tentative en échec (voir `erreur`), jeton absent ou inutilisable.
 */
export type PhaseGoogle = 'non_configure' | 'deconnecte' | 'connexion' | 'connecte' | 'erreur'

/** Causes d'erreur Google remontées au rendu et aux modules suivants (Cours, Gmail, Agenda, Drive). */
export type CodeErreurGoogle =
  | 'non_configure' // aucun fichier client
  | 'non_connecte' // aucun jeton
  | 'refus' // l'utilisateur a refusé sur la page Google
  | 'blocage_admin' // l'administrateur Google du lycée bloque l'appli
  | 'testeur_manquant' // appli en mode test, compte absent des testeurs
  | 'client_invalide' // fichier client refusé (mauvais type, supprimé…)
  | 'portee' // portée refusée ou invalide
  | 'reconnexion' // jeton de rafraîchissement expiré ou révoqué
  | 'echange' // échange du code impossible
  | 'delai' // pas de retour du navigateur dans le délai
  | 'annule' // connexion annulée dans Cartable
  | 'reseau' // Google injoignable
  | 'api_desactivee' // API non activée dans le projet Google Cloud
  | 'api_bloquee_admin' // service désactivé par l'administrateur pour ce compte
  | 'permission' // 403 autre
  | 'quota' // 429
  | 'chiffrement' // safeStorage indisponible
  | 'http' // autre réponse HTTP
  | 'inconnue'

export interface ErreurAffichee {
  code: CodeErreurGoogle
  titre: string
  detail?: string
}

export interface EtatGoogle {
  phase: PhaseGoogle
  /** Adresse du compte connecté (ou du dernier compte connu en cas d'erreur). */
  compte: string | null
  /** Identifiant du projet Google Cloud du fichier client importé (pas secret), pour l'affichage. */
  projet: string | null
  erreur: ErreurAffichee | null
  /** Autorisations décochées par l'utilisateur sur la page Google (libellés lisibles). */
  porteesManquantes: string[]
  /** safeStorage disponible (sinon la connexion ne peut pas être gardée). */
  chiffrementDisponible: boolean
}

export const ETAT_GOOGLE_VIDE: EtatGoogle = {
  phase: 'non_configure',
  compte: null,
  projet: null,
  erreur: null,
  porteesManquantes: [],
  chiffrementDisponible: true
}

/** Résultat d'une commande (importer, connecter…) : l'état à jour, plus un message si elle a échoué. */
export interface ResultatGoogle {
  ok: boolean
  etat: EtatGoogle
  erreur?: ErreurAffichee
}

/** Bouton « Tester » : appel `classroom.googleapis.com/v1/courses?pageSize=5`. */
export interface ResultatTestGoogle {
  ok: boolean
  titre: string
  detail?: string
  /** Nombre de classes renvoyées (au plus 5). */
  nombre?: number
  ms?: number
  /** Code stable du résultat (`CAR-2xx`), J5c. */
  code?: string
}

/** Partie « connecteurs » de window.cartable. */
export interface ApiConnecteurs {
  google: {
    etat(): Promise<EtatGoogle | null>
    /** Ouvre le sélecteur de fichier (processus principal) ; le contenu du fichier ne passe jamais par le rendu. */
    importerClient(): Promise<ResultatGoogle | null>
    oublierClient(): Promise<ResultatGoogle | null>
    /** Ouvre la page de consentement dans le navigateur et attend le retour (5 min au plus). */
    connecter(): Promise<ResultatGoogle | null>
    annuler(): Promise<void>
    deconnecter(): Promise<ResultatGoogle | null>
    tester(): Promise<ResultatTestGoogle | null>
    surChangement(rappel: (etat: EtatGoogle) => void): () => void
  }
}
