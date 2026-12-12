/** Lecteur PDF commun (J3, étendu en J3b) et vues web Classroom/Gmail de J3 : types et canaux IPC. Périmètre : travailleur D (types PDF). */

/**
 * Page où s'affiche le lecteur PDF commun (J3b) : Cours (classroom), Gmail (gmail), Drive (drive).
 * Chaque page a son propre lecteur (PDF ouvert, mode, plein écran).
 */
export type VueGoogle = 'classroom' | 'gmail' | 'drive'
export const VUES_GOOGLE: readonly VueGoogle[] = ['classroom', 'gmail', 'drive']

export function estVueGoogle(v: unknown): v is VueGoogle {
  return v === 'classroom' || v === 'gmail' || v === 'drive'
}

/** Compte dont les documents sont affichés ; undefined : aucun. */
export type CompteSuivi = string | null | undefined

/**
 * Suit le compte Google connecté (logique pure, testée). `change` est vrai quand les documents du compte précédent ne
 * doivent plus rester affichés ni sur le disque : déconnexion, ou connexion d'un autre compte. Une erreur passagère ou
 * une reconnexion en cours ne change rien.
 */
export function suivreCompte(avant: CompteSuivi, etat: { phase: string; compte: string | null }): { compte: CompteSuivi; change: boolean } {
  if (etat.phase === 'deconnecte' || etat.phase === 'non_configure') return { compte: undefined, change: avant !== undefined }
  if (etat.phase === 'connecte') return { compte: etat.compte, change: avant !== undefined && avant !== etat.compte }
  return { compte: avant, change: false }
}

/**
 * Vues web de J3 (WebContentsView) : Classroom et Gmail seulement (plus affichées par les pages en J3b, gardées
 * compilables jusqu'au nettoyage de l'engineer). L'IPC des vues web n'accepte que celles-ci.
 */
export type VueWeb = 'classroom' | 'gmail'
export const VUES_WEB: readonly VueWeb[] = ['classroom', 'gmail']

export function estVueWeb(v: unknown): v is VueWeb {
  return v === 'classroom' || v === 'gmail'
}

/** Rectangle en pixels CSS de la fenêtre (= DIP Electron, zoom du rendu à 1). */
export interface RectangleVue {
  x: number
  y: number
  width: number
  height: number
}

/**
 * Phase d'une vue web :
 * - inactive : jamais chargée ;
 * - chargement : premier chargement en cours (la vue reste cachée, le rendu montre un squelette) ;
 * - prete : affichable ;
 * - erreur : échec réseau du cadre principal (message + Réessayer) ;
 * - refus : Google refuse la connexion depuis l'appli (repli navigateur).
 */
export type PhaseVue = 'inactive' | 'chargement' | 'prete' | 'erreur' | 'refus'

export interface EtatVue {
  vue: VueGoogle
  phase: PhaseVue
  url: string
  titre: string
  /** Une navigation est en cours (barre de progression fine). */
  enCours: boolean
  peutReculer: boolean
  peutAvancer: boolean
  /** Message lisible en cas d'erreur. */
  erreur?: string
}

export type ActionNavigation = 'retour' | 'avant' | 'recharger' | 'accueil'

export interface EtatCompte {
  /** Un cookie de session Google existe dans persist:google. */
  connecte: boolean
  /** Adresse lue dans le titre de Gmail, si connue. */
  compte: string | null
}

/** PDF prêt pour le lecteur (téléchargé, exporté ou reçu en octets), enregistré dans le dossier temporaire de l'appli. */
export interface PdfOuvert {
  /** Identifiant opaque (jamais un chemin) à passer à lirePdf. */
  id: string
  nom: string
  /** Clé stable du fichier pour les surlignages (« drive:<id> » ou « sha256:<empreinte> »). */
  cle: string
  /** Page où le lecteur s'ouvre (Cours, Gmail ou Drive). */
  origine: VueGoogle
  taille: number
  /** Adresse d'origine (Drive), pour « Ouvrir dans le navigateur ». */
  source: string
}

/** Progression de l'ouverture d'un PDF (chargement, puis erreur éventuelle) : affichée par le lecteur de la page. */
export interface TelechargementPdf {
  origine: VueGoogle
  etape: 'debut' | 'fin' | 'erreur'
  message?: string
}

/** Surlignage de l'utilisateur : plage de caractères dans le texte d'une page (index 0). */
export interface Surlignage {
  page: number
  debut: number
  fin: number
}

export const URL_CLASSROOM = 'https://classroom.google.com/'
export const URL_GMAIL = 'https://mail.google.com/mail/u/0/#inbox'
export const URL_DRIVE = 'https://drive.google.com/drive/my-drive'
export const URL_CONNEXION_GOOGLE = 'https://accounts.google.com/ServiceLogin?continue=https%3A%2F%2Fclassroom.google.com%2F'

export const CANAUX_GOOGLE = {
  // Vues web
  disposer: 'google:disposer',
  etats: 'google:etats',
  etatChangement: 'google:etat-changement',
  naviguer: 'google:naviguer',
  reessayer: 'google:reessayer',
  capturer: 'google:capturer',
  ouvrirDansNavigateur: 'google:ouvrir-navigateur',
  connexionNavigateur: 'google:connexion-navigateur',
  // Gmail
  nonLus: 'google:non-lus',
  nonLusChangement: 'google:non-lus-changement',
  // Compte
  compte: 'google:compte',
  compteChangement: 'google:compte-changement',
  deconnecter: 'google:deconnecter',
  // Lecteur PDF
  pdfOuvert: 'google:pdf-ouvert',
  pdfTelechargement: 'google:pdf-telechargement',
  pdfLire: 'google:pdf-lire',
  pdfOuvrirSource: 'google:pdf-ouvrir-source',
  surlignagesLire: 'google:surlignages-lire',
  surlignagesEcrire: 'google:surlignages-ecrire',
  pleinEcran: 'google:plein-ecran',
  pleinEcranChangement: 'google:plein-ecran-changement'
} as const

/** Partie « google » de window.cartable. */
export interface ApiGoogle {
  /** Place la vue dans la zone donnée (pixels CSS de la fenêtre) ou la cache (null). Crée et charge la vue au besoin. */
  disposer(vue: VueWeb, rect: RectangleVue | null): void
  etats(): Promise<Record<VueWeb, EtatVue> | null>
  surEtat(rappel: (etat: EtatVue) => void): () => void
  naviguer(vue: VueWeb, action: ActionNavigation): void
  /** Après une erreur ou un refus : recharge la dernière adresse (ou l'accueil). */
  reessayer(vue: VueWeb): void
  /** Image JPEG (data URL) de la vue visible : sert à « geler » la vue sous la barre latérale dépliée. */
  capturer(vue: VueWeb): Promise<string | null>
  /** Ouvre l'adresse courante de la vue dans le navigateur par défaut. */
  ouvrirDansNavigateur(vue: VueWeb): void
  /** Repli : ouvre la page de connexion Google dans le navigateur par défaut. */
  connexionNavigateur(): void

  nonLus(): Promise<number | null>
  /** Nombre de non-lus Gmail (null = inconnu). À brancher sur l'onglet Gmail de la barre latérale. */
  surNonLus(rappel: (n: number | null) => void): () => void

  compte(): Promise<EtatCompte | null>
  surCompte(rappel: (etat: EtatCompte) => void): () => void
  /** Vide la session persist:google (cookies, stockage, cache) puis recharge les vues. */
  deconnecter(): Promise<boolean>

  surPdf(rappel: (pdf: PdfOuvert) => void): () => void
  surTelechargementPdf(rappel: (t: TelechargementPdf) => void): () => void
  lirePdf(id: string): Promise<Uint8Array | null>
  ouvrirSourcePdf(id: string): void
  lireSurlignages(cle: string): Promise<Surlignage[]>
  ecrireSurlignages(cle: string, liste: Surlignage[]): Promise<boolean>
  /** Plein écran de la fenêtre principale (lecteur PDF) ; surPleinEcran prévient quand la fenêtre en sort. */
  surPleinEcran(rappel: (actif: boolean) => void): () => void
  pleinEcran(actif: boolean): void
}
