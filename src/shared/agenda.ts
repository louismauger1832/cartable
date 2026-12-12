import type { ErreurAffichee } from './connecteurs'

/**
 * Agenda, évaluations et Accueil (J3b-2 C) : types, canaux IPC et logique pure partagée par le principal et le rendu
 * (dates en heure de Paris, validation de la saisie, J-n, cadre « À suivre »). Testé dans src/main/agenda/*.test.ts.
 *
 * Les dates « civiles » (un jour, sans heure) sont des chaînes `AAAA-MM-JJ` : pas de fuseau, pas de décalage d'un jour.
 * Les instants venant de Google (RFC 3339) sont convertis en jour + heure de Paris.
 */

export const CANAUX_AGENDA = {
  etat: 'agenda:etat',
  actualiser: 'agenda:actualiser',
  periode: 'agenda:periode',
  ajouter: 'agenda:ajouter',
  modifier: 'agenda:modifier',
  supprimer: 'agenda:supprimer',
  ouvrirPage: 'agenda:ouvrir-page',
  ouvrirGoogleAgenda: 'agenda:ouvrir-google-agenda',
  changement: 'agenda:changement'
} as const

export const FUSEAU = 'Europe/Paris'
export const NOM_AGENDA_EVALUATIONS = 'Évaluations (Cartable)'
export const DESCRIPTION_EVALUATION = 'Ajouté par Cartable'
/** Fenêtre du cadre « À suivre » (jours, aujourd'hui compris). */
export const JOURS_A_SUIVRE = 14
export const MATIERE_MAX = 60
export const INTITULE_MAX = 120

// ---------- Types ----------

/** Évaluation = événement journée entière de l'agenda « Évaluations (Cartable) ». */
export interface Evaluation {
  /** Identifiant de l'événement Google. */
  id: string
  date: string
  matiere: string
  intitule: string
}

/** Événement de l'agenda principal (lecture seule), déjà mis en forme pour l'affichage. */
export interface EvenementAgenda {
  id: string
  titre: string
  /** Premier jour (AAAA-MM-JJ, heure de Paris). */
  debut: string
  /** Dernier jour inclus (AAAA-MM-JJ). */
  fin: string
  journeeEntiere: boolean
  /** « HH:MM » (heure de Paris), si l'événement n'est pas sur la journée entière. */
  heureDebut?: string
  heureFin?: string
  lieu?: string
}

/** Devoir Classroom à rendre (lu dans le cache du module Cours, s'il existe). */
export interface DevoirASuivre {
  id: string
  titre: string
  matiere: string
  /** Jour d'échéance (AAAA-MM-JJ, heure de Paris). */
  echeance: string
  heure?: string
  lien?: string
}

/** Saisie de la boîte « Nouvelle évaluation ». */
export interface SaisieEvaluation {
  matiere: string
  date: string
  intitule: string
}

export type ConnexionAgenda = 'connecte' | 'a_connecter' | 'reconnecter'

export interface EtatAgenda {
  connexion: ConnexionAgenda
  /** Compte Google connecté (affichage seulement). */
  compte: string | null
  /** Évaluations connues (de 60 jours en arrière à 1 an en avant), triées par date. */
  evaluations: Evaluation[]
  /** Noms des classes Classroom actives (liste des matières), triés. */
  matieres: string[]
  /** Événements de l'agenda principal gardés en cache, et la période qu'ils couvrent. */
  evenements: EvenementAgenda[]
  fenetre: { debut: string; fin: string } | null
  /** Devoirs Classroom à rendre (null : cache du module Cours absent ou illisible). */
  devoirs: DevoirASuivre[] | null
  /** Horodatage ISO du dernier rafraîchissement réussi. */
  majLe: string | null
  actualisation: boolean
  erreur: ErreurAffichee | null
}

export const ETAT_AGENDA_VIDE: EtatAgenda = {
  connexion: 'a_connecter',
  compte: null,
  evaluations: [],
  matieres: [],
  evenements: [],
  fenetre: null,
  devoirs: null,
  majLe: null,
  actualisation: false,
  erreur: null
}

export interface ResultatAgenda {
  ok: boolean
  /** Précision à afficher après une réussite (ex. : un nouvel agenda dédié a dû être créé). */
  info?: string
  erreur?: ErreurAffichee
  /** Erreurs de saisie par champ (validation refaite par le principal). */
  champs?: ErreursSaisie
}

export interface PeriodeAgenda {
  debut: string
  fin: string
  evenements: EvenementAgenda[]
  /** Réponse issue du cache (Google injoignable) : peut être incomplète. */
  horsLigne: boolean
  erreur?: ErreurAffichee
}

/** Partie « agenda » de window.cartable. */
export interface ApiAgenda {
  etat(): Promise<EtatAgenda | null>
  /** Rafraîchit depuis Google (`force` = false : seulement si le cache a plus de 2 minutes). */
  actualiser(force: boolean): Promise<EtatAgenda | null>
  /** Événements de l'agenda principal sur une période (cache si elle est couverte, sinon Google). */
  periode(debut: string, fin: string): Promise<PeriodeAgenda | null>
  ajouter(saisie: SaisieEvaluation): Promise<ResultatAgenda | null>
  modifier(id: string, saisie: SaisieEvaluation): Promise<ResultatAgenda | null>
  supprimer(id: string): Promise<ResultatAgenda | null>
  /** Va à une page de Cartable (Paramètres pour se connecter ; Agenda ou Cours depuis l'Accueil). */
  ouvrirPage(page: 'parametres' | 'agenda' | 'cours'): Promise<void>
  /** Ouvre Google Agenda (vue Planning) dans le navigateur. */
  ouvrirGoogleAgenda(): Promise<void>
  surChangement(rappel: (etat: EtatAgenda) => void): () => void
}

// ---------- Dates (heure de Paris) ----------

const RE_DATE = /^(\d{4})-(\d{2})-(\d{2})$/

/** `AAAA-MM-JJ` valide (jour réel du calendrier) ? */
export function estDateCivile(valeur: unknown): valeur is string {
  if (typeof valeur !== 'string') return false
  const m = RE_DATE.exec(valeur)
  if (!m) return false
  const [a, mo, j] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const d = new Date(Date.UTC(a, mo - 1, j))
  return d.getUTCFullYear() === a && d.getUTCMonth() === mo - 1 && d.getUTCDate() === j
}

function versUtc(date: string): Date {
  const [a, m, j] = date.split('-').map(Number)
  return new Date(Date.UTC(a!, m! - 1, j!))
}

function depuisUtc(d: Date): string {
  return d.toISOString().slice(0, 10)
}

export function ajouterJours(date: string, n: number): string {
  const d = versUtc(date)
  d.setUTCDate(d.getUTCDate() + n)
  return depuisUtc(d)
}

/** Nombre de jours de `de` à `a` (positif si `a` est après). */
export function ecartJours(de: string, a: string): number {
  return Math.round((versUtc(a).getTime() - versUtc(de).getTime()) / 86_400_000)
}

/** 0 = lundi … 6 = dimanche. */
export function jourSemaine(date: string): number {
  return (versUtc(date).getUTCDay() + 6) % 7
}

export function debutSemaine(date: string): string {
  return ajouterJours(date, -jourSemaine(date))
}

export function debutMois(date: string): string {
  return `${date.slice(0, 8)}01`
}

export function ajouterMois(date: string, n: number): string {
  const d = versUtc(debutMois(date))
  d.setUTCMonth(d.getUTCMonth() + n)
  return depuisUtc(d)
}

export function finMois(date: string): string {
  return ajouterJours(ajouterMois(date, 1), -1)
}

const formatParis = new Intl.DateTimeFormat('en-CA', {
  timeZone: FUSEAU,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23'
})

/** Jour et heure de Paris d'un instant. */
export function partiesParis(instant: Date): { date: string; heure: string } {
  const p: Record<string, string> = {}
  for (const x of formatParis.formatToParts(instant)) p[x.type] = x.value
  return { date: `${p['year']}-${p['month']}-${p['day']}`, heure: `${p['hour']}:${p['minute']}` }
}

export function aujourdhuiParis(maintenant: Date = new Date()): string {
  return partiesParis(maintenant).date
}

const fmtLong = new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
const fmtSansAnnee = new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' })
const fmtCourt = new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' })
const fmtMois = new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', month: 'long', year: 'numeric' })
const fmtJourMois = new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', day: 'numeric', month: 'long' })
const fmtJourSem = new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', weekday: 'short' })

const majuscule = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1)

/** « vendredi 11 décembre 2026 » (sans l'année si `annee` est faux). */
export function dateLongue(date: string, annee = true): string {
  return (annee ? fmtLong : fmtSansAnnee).format(versUtc(date))
}

/** « ven. 11 déc. » */
export function dateCourte(date: string): string {
  return fmtCourt.format(versUtc(date))
}

/** « Décembre 2026 » */
export function titreMois(date: string): string {
  return majuscule(fmtMois.format(versUtc(date)))
}

/** « lun. » */
export function nomJourCourt(date: string): string {
  return fmtJourSem.format(versUtc(date))
}

/** « Semaine du 7 au 13 décembre 2026 », « Semaine du 28 décembre 2026 au 3 janvier 2027 ». */
export function titreSemaine(lundi: string): string {
  const dimanche = ajouterJours(lundi, 6)
  const [a1, m1] = [lundi.slice(0, 4), lundi.slice(5, 7)]
  const [a2, m2] = [dimanche.slice(0, 4), dimanche.slice(5, 7)]
  const j1 = Number(lundi.slice(8, 10))
  const fin = `${fmtJourMois.format(versUtc(dimanche))} ${a2}`
  if (a1 !== a2) return `Semaine du ${fmtJourMois.format(versUtc(lundi))} ${a1} au ${fin}`
  if (m1 !== m2) return `Semaine du ${fmtJourMois.format(versUtc(lundi))} au ${fin}`
  return `Semaine du ${j1} au ${fin}`
}

/** Écart en jours et libellé « J-n » d'une échéance. */
export function libelleEcheance(date: string, aujourdhui: string): { jours: number; texte: string } {
  const jours = ecartJours(aujourdhui, date)
  if (jours === 0) return { jours, texte: 'Aujourd’hui' }
  if (jours === 1) return { jours, texte: 'Demain' }
  if (jours > 1) return { jours, texte: `J-${jours}` }
  if (jours === -1) return { jours, texte: 'Hier' }
  return { jours, texte: `Il y a ${-jours} j` }
}

/** « à l'instant », « il y a 3 min », « il y a 2 h », « il y a 4 j ». */
export function depuisQuand(iso: string, maintenant: Date = new Date()): string {
  const ms = maintenant.getTime() - new Date(iso).getTime()
  if (!Number.isFinite(ms)) return ''
  const min = Math.floor(ms / 60_000)
  if (min < 1) return 'à l’instant'
  if (min < 60) return `il y a ${min} min`
  const h = Math.floor(min / 60)
  if (h < 24) return `il y a ${h} h`
  return `il y a ${Math.floor(h / 24)} j`
}

/** « Bonjour » ou « Bonsoir » (à partir de 18 h, heure de Paris). */
export function salutation(maintenant: Date = new Date()): string {
  const h = Number(partiesParis(maintenant).heure.slice(0, 2))
  return h >= 18 || h < 4 ? 'Bonsoir' : 'Bonjour'
}

// ---------- Saisie d'une évaluation ----------

export type ErreursSaisie = Partial<Record<keyof SaisieEvaluation, string>>

export type ResultatValidation = { ok: true; saisie: SaisieEvaluation } | { ok: false; erreurs: ErreursSaisie }

/** Espaces normalisés ; les crochets sont retirés de la matière (ils délimitent la matière dans le titre). */
function nettoyer(texte: unknown): string {
  return typeof texte === 'string' ? texte.replace(/\s+/g, ' ').trim() : ''
}

/**
 * Validation de la boîte « Nouvelle évaluation » (rendu pour le retour immédiat, principal pour la sécurité).
 * Date acceptée : d'un an en arrière à deux ans en avant (une faute de frappe sur l'année est refusée).
 */
export function validerSaisie(brute: unknown, aujourdhui: string): ResultatValidation {
  const b = (typeof brute === 'object' && brute !== null ? brute : {}) as Record<string, unknown>
  const matiere = nettoyer(b['matiere']).replace(/[[\]]/g, '').trim()
  const intitule = nettoyer(b['intitule'])
  const date = typeof b['date'] === 'string' ? b['date'].trim() : ''
  const erreurs: ErreursSaisie = {}

  if (!matiere) erreurs.matiere = 'Choisis la matière.'
  else if (matiere.length > MATIERE_MAX) erreurs.matiere = `${MATIERE_MAX} caractères au plus.`

  if (!date) erreurs.date = 'Choisis la date.'
  else if (!estDateCivile(date)) erreurs.date = 'Date invalide.'
  else if (ecartJours(aujourdhui, date) < -366) erreurs.date = 'Date trop ancienne.'
  else if (ecartJours(aujourdhui, date) > 731) erreurs.date = 'Date trop lointaine (vérifie l’année).'

  if (!intitule) erreurs.intitule = 'Écris l’intitulé.'
  else if (intitule.length > INTITULE_MAX) erreurs.intitule = `${INTITULE_MAX} caractères au plus.`

  if (Object.keys(erreurs).length) return { ok: false, erreurs }
  return { ok: true, saisie: { matiere, date, intitule } }
}

/** Titre de l'événement Google : « [Matière] Intitulé ». */
export function titreEvaluation(matiere: string, intitule: string): string {
  return `[${matiere}] ${intitule}`
}

/** Lit « [Matière] Intitulé » ; un titre sans crochets donne une matière vide. */
export function lireTitreEvaluation(titre: string): { matiere: string; intitule: string } {
  const m = /^\s*\[([^\]]*)\]\s*(.*)$/s.exec(titre)
  if (!m) return { matiere: '', intitule: titre.trim() }
  return { matiere: m[1]!.trim(), intitule: m[2]!.trim() }
}

export function trierEvaluations(liste: readonly Evaluation[]): Evaluation[] {
  return [...liste].sort(
    (a, b) => a.date.localeCompare(b.date) || a.matiere.localeCompare(b.matiere, 'fr') || a.intitule.localeCompare(b.intitule, 'fr')
  )
}

// ---------- Cadre « À suivre » ----------

export type ElementASuivre =
  | { type: 'evaluation'; id: string; date: string; matiere: string; intitule: string; jours: number; echeance: string }
  | { type: 'devoir'; id: string; date: string; matiere: string; intitule: string; jours: number; echeance: string; heure?: string; lien?: string }

/**
 * Évaluations et devoirs d'aujourd'hui à aujourd'hui + (jours - 1), triés par date puis évaluations d'abord
 * (une évaluation pèse plus qu'un devoir le même jour), puis par heure et matière.
 */
export function construireASuivre(
  evaluations: readonly Evaluation[],
  devoirs: readonly DevoirASuivre[] | null,
  aujourdhui: string,
  jours = JOURS_A_SUIVRE
): ElementASuivre[] {
  const dernier = ajouterJours(aujourdhui, jours - 1)
  const dedans = (d: string): boolean => d >= aujourdhui && d <= dernier
  const elements: ElementASuivre[] = []
  for (const e of evaluations) {
    if (!dedans(e.date)) continue
    const l = libelleEcheance(e.date, aujourdhui)
    elements.push({ type: 'evaluation', id: e.id, date: e.date, matiere: e.matiere, intitule: e.intitule, jours: l.jours, echeance: l.texte })
  }
  for (const d of devoirs ?? []) {
    if (!dedans(d.echeance)) continue
    const l = libelleEcheance(d.echeance, aujourdhui)
    elements.push({
      type: 'devoir',
      id: d.id,
      date: d.echeance,
      matiere: d.matiere,
      intitule: d.titre,
      jours: l.jours,
      echeance: l.texte,
      ...(d.heure ? { heure: d.heure } : {}),
      ...(d.lien ? { lien: d.lien } : {})
    })
  }
  const rang = (e: ElementASuivre): number => (e.type === 'evaluation' ? 0 : 1)
  const heure = (e: ElementASuivre): string => (e.type === 'devoir' ? (e.heure ?? '99:99') : '')
  return elements.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      rang(a) - rang(b) ||
      heure(a).localeCompare(heure(b)) ||
      a.matiere.localeCompare(b.matiere, 'fr') ||
      a.intitule.localeCompare(b.intitule, 'fr')
  )
}
