/**
 * Cours (Classroom natif, J3b-2 A) : types, canaux IPC et petites fonctions pures partagées par le principal, le
 * preload et le rendu. Toutes les requêtes Google partent du principal ; le rendu ne reçoit que ces données mises en
 * forme (jamais de jeton).
 *
 * Cache lisible par les autres modules (ex. Accueil, cadre « À suivre ») : `userData/<FICHIER_CACHE_COURS>`, au format
 * `CacheCours`. L'état d'un devoir dépend de l'heure : le calculer avec `etatDuRendu(devoir, Date.now())`.
 */
import type { ErreurAffichee } from './connecteurs'
import type { ReponseListe } from './drive'

export const CANAUX_COURS = {
  etat: 'cours:etat',
  donnees: 'cours:donnees',
  actualiser: 'cours:actualiser',
  ouvrirDrive: 'cours:ouvrir-drive',
  ouvrirLien: 'cours:ouvrir-lien',
  listerDossier: 'cours:lister-dossier',
  ouvrirDriveNavigateur: 'cours:ouvrir-drive-navigateur',
  allerConnecteurs: 'cours:aller-connecteurs',
  changementEtat: 'cours:changement-etat',
  changementDonnees: 'cours:changement-donnees',
  choix: 'cours:choix',
  choisir: 'cours:choisir',
  changementChoix: 'cours:changement-choix'
} as const

/** Fichier de cache dans userData (une seule copie, celle du dernier compte connecté). */
export const FICHIER_CACHE_COURS = 'cours-cache.chiffre'
/** 2 : professeurs des matières et pièces jointes « dossier » (J3d). Un cache d'une autre version est ignoré. */
export const VERSION_CACHE_COURS = 2

// ---------- Données mises en forme ----------

export interface Matiere {
  id: string
  nom: string
  /** Section Classroom (ex. « Terminale 3 »), si renseignée. */
  section: string | null
  /** Couleur stable de la matière (hex), gardée d'une actualisation à l'autre. */
  couleur: string
  /** Page de la classe sur classroom.google.com. */
  lien: string | null
  /** Noms des professeurs, le propriétaire du cours d'abord. Vide si l'accès est refusé ou bloqué par le lycée. */
  professeurs: string[]
}

export type TypePieceJointe = 'drive' | 'dossier' | 'youtube' | 'lien' | 'formulaire'

export interface PieceJointe {
  type: TypePieceJointe
  titre: string
  /** Adresse à ouvrir dans le navigateur. */
  url: string
  /** Identifiant du fichier ou du dossier Drive (types « drive » et « dossier » seulement). */
  driveId?: string
}

/** Statut brut du rendu Classroom (studentSubmissions.state). */
export type StatutRendu = 'nouveau' | 'rendu' | 'retourne' | 'repris'

export interface RenduDevoir {
  statut: StatutRendu
  /** Google a marqué le rendu « en retard » (champ `late`). */
  enRetard: boolean
  /** Note attribuée (assignedGrade), visible quand le travail est retourné. */
  note: number | null
  piecesJointes: PieceJointe[]
  lien: string | null
}

export type GenreDevoir = 'devoir' | 'question' | 'qcm'

export interface Devoir {
  id: string
  matiereId: string
  titre: string
  description: string
  /** Échéance (ms depuis 1970), ou null si « Sans date limite ». */
  echeance: number | null
  /** L'échéance porte une heure précise. */
  echeanceHeure: boolean
  creation: number
  miseAJour: number
  genre: GenreDevoir
  /** Note maximale (maxPoints), null si non noté. */
  points: number | null
  themeId: string | null
  piecesJointes: PieceJointe[]
  lien: string | null
  rendu: RenduDevoir | null
}

export interface Support {
  id: string
  matiereId: string
  titre: string
  description: string
  themeId: string | null
  creation: number
  miseAJour: number
  piecesJointes: PieceJointe[]
  lien: string | null
}

/** Rubrique (« topic ») de Classroom. */
export interface Theme {
  id: string
  matiereId: string
  nom: string
  /** Position dans la réponse de l'API (l'API ne dit pas à quoi cet ordre correspond). */
  ordre: number
}

export interface DonneesCours {
  matieres: Matiere[]
  devoirs: Devoir[]
  supports: Support[]
  themes: Theme[]
}

export interface CacheCours {
  version: typeof VERSION_CACHE_COURS
  /** Adresse du compte Google d'où viennent les données. */
  compte: string | null
  misAJour: number
  donnees: DonneesCours
  /** Couleur attribuée à chaque matière (indice dans la palette), pour qu'elle ne change jamais. */
  couleurs: Record<string, number>
}

// ---------- État du module ----------

export interface EtatCours {
  /** Compte Google utilisable (sinon : état vide « Connecte ton compte Google »). */
  connecte: boolean
  /** Phase Google en erreur (jeton expiré…) : on affiche le cache avec un bandeau « Reconnecte Google ». */
  reconnexion: boolean
  compte: string | null
  actualisation: boolean
  /** Date des données affichées (ms), null si aucune. */
  misAJour: number | null
  aDesDonnees: boolean
  /** Dernière actualisation échouée (les données affichées sont celles du cache). */
  erreur: ErreurAffichee | null
  /** Échecs partiels (une matière ou une catégorie non mise à jour). */
  avertissements: string[]
}

export type ResultatOuvertureDrive =
  | { ok: true }
  /** La pièce jointe est en fait un dossier Drive : `dossierId` se déplie avec `listerDossier`. */
  | { ok: false; raison: 'dossier'; dossierId: string; message: string }
  | { ok: false; raison: 'pas-pdf' | 'trop-gros' | 'inconnu' | 'erreur'; message: string }

/** Partie « cours » de window.cartable. */
export interface ApiCours {
  etat(): Promise<EtatCours | null>
  donnees(): Promise<DonneesCours | null>
  /** `force` : actualise même si les données sont récentes (bouton Actualiser). */
  actualiser(force: boolean): Promise<EtatCours | null>
  /** Ouvre une pièce jointe Drive dans le lecteur PDF de la page Cours. */
  ouvrirDrive(driveId: string): Promise<ResultatOuvertureDrive | null>
  /** Ouvre dans le navigateur une adresse présente dans les données Classroom (les autres sont refusées). */
  ouvrirLien(url: string): Promise<boolean>
  /** Contenu d'un dossier Drive joint dans Classroom, ou d'un de ses sous-dossiers (lecture seule). */
  listerDossier(dossierId: string): Promise<ReponseListe | null>
  /** Ouvre dans le navigateur un fichier ou un sous-dossier d'un dossier joint dans Classroom. */
  ouvrirDriveNavigateur(driveId: string): Promise<boolean>
  /** Va dans Paramètres (section Connecteurs en tête). */
  allerConnecteurs(): void
  surEtat(rappel: (etat: EtatCours) => void): () => void
  surDonnees(rappel: (donnees: DonneesCours | null) => void): () => void
  /** Devoirs choisis par Louis comme « à rendre » (clés `cleDevoir`). Les autres ne comptent nulle part. */
  choix(): Promise<string[] | null>
  choisir(matiereId: string, id: string, oui: boolean): Promise<string[] | null>
  surChoix(rappel: (choix: string[]) => void): () => void
}

// ---------- Fonctions pures partagées ----------

/** Clé d'un devoir dans la sélection de Louis (les identifiants de devoir ne sont uniques que par matière). */
export const cleDevoir = (d: Pick<Devoir, 'matiereId' | 'id'>): string => `${d.matiereId}/${d.id}`

export type EtatRendu = 'a_faire' | 'en_retard' | 'rendu' | 'note'

/**
 * État affiché d'un devoir, à l'instant `maintenant` :
 * - noté : retourné avec une note ;
 * - rendu : remis (ou retourné sans note) ;
 * - en retard : pas remis et échéance passée (ou marqué en retard par Google) ;
 * - à faire : le reste.
 */
export function etatDuRendu(d: Pick<Devoir, 'echeance' | 'rendu'>, maintenant: number): EtatRendu {
  const r = d.rendu
  if (r && r.statut === 'retourne' && r.note !== null) return 'note'
  if (r && (r.statut === 'rendu' || r.statut === 'retourne')) return 'rendu'
  if (d.echeance !== null && d.echeance < maintenant) return 'en_retard'
  if (r?.enRetard) return 'en_retard'
  return 'a_faire'
}

/** Nombre à la française : 15.5 → « 15,5 », 12 → « 12 ». */
export function nombreFr(n: number): string {
  const arrondi = Math.round(n * 100) / 100
  return String(arrondi).replace('.', ',')
}

/** « 15/20 », « 15,5/20 » ou « 15 » sans barème. */
export function formaterNote(note: number, points: number | null): string {
  return points !== null && points > 0 ? `${nombreFr(note)}/${nombreFr(points)}` : nombreFr(note)
}

export function libelleEtat(etat: EtatRendu, d: Pick<Devoir, 'rendu' | 'points'>): string {
  switch (etat) {
    case 'a_faire':
      return 'À faire'
    case 'en_retard':
      return 'En retard'
    case 'rendu':
      if (d.rendu?.statut === 'retourne') return 'Retourné'
      return d.rendu?.enRetard ? 'Rendu en retard' : 'Rendu'
    case 'note':
      return d.rendu?.note != null ? `Noté · ${formaterNote(d.rendu.note, d.points)}` : 'Noté'
  }
}

/** « Mme Dupont », « Mme Dupont et 1 autre », « Mme Dupont et 2 autres » ; null si aucun nom n'est connu. */
export function libelleProfesseurs(noms: readonly string[]): string | null {
  if (noms.length === 0) return null
  const autres = noms.length - 1
  return autres === 0 ? noms[0] : `${noms[0]} et ${autres} autre${autres > 1 ? 's' : ''}`
}

/** Morceau de texte : texte simple ou adresse web cliquable. */
export type MorceauTexte = { lien: false; texte: string } | { lien: true; texte: string; url: string }

const MOTIF_LIEN = /\bhttps?:\/\/[^\s<>"'«»]+/gi
/**
 * Retire la ponctuation de fin de phrase collée à une adresse. Une parenthèse fermante reste si l'adresse en
 * contient une ouvrante correspondante (liens Wikipédia…).
 */
function nettoyerFinLien(url: string): string {
  let u = url
  for (;;) {
    const c = u.at(-1)
    if (c === undefined) return u
    if ('.,;:!?]}'.includes(c)) {
      u = u.slice(0, -1)
      continue
    }
    if (c === ')' && (u.match(/\(/g)?.length ?? 0) < (u.match(/\)/g)?.length ?? 0)) {
      u = u.slice(0, -1)
      continue
    }
    return u
  }
}

/** Découpe un texte (description Classroom) en morceaux, en repérant les adresses http(s). */
export function decouperLiens(texte: string): MorceauTexte[] {
  const morceaux: MorceauTexte[] = []
  let dernier = 0
  for (const m of texte.matchAll(MOTIF_LIEN)) {
    const debut = m.index ?? 0
    const url = nettoyerFinLien(m[0])
    if (url.length < 11) continue
    if (debut > dernier) morceaux.push({ lien: false, texte: texte.slice(dernier, debut) })
    morceaux.push({ lien: true, texte: url, url })
    dernier = debut + url.length
  }
  if (dernier < texte.length) morceaux.push({ lien: false, texte: texte.slice(dernier) })
  return morceaux
}

/** Adresses http(s) d'un texte. */
export function extraireLiens(texte: string): string[] {
  return decouperLiens(texte).flatMap((m) => (m.lien ? [m.url] : []))
}
