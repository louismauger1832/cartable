import {
  DESCRIPTION_EVALUATION,
  FUSEAU,
  ajouterJours,
  estDateCivile,
  lireTitreEvaluation,
  partiesParis,
  titreEvaluation,
  trierEvaluations,
  type EvenementAgenda,
  type Evaluation,
  type SaisieEvaluation
} from '../../shared/agenda'

/**
 * Agenda (J3b-2 C) : mise en forme des réponses de l'API Google Calendar et construction des requêtes
 * (logique pure, testée). Aucun appel réseau ici.
 */

export const API_CALENDAR = 'https://www.googleapis.com/calendar/v3'
export const API_CLASSROOM = 'https://classroom.googleapis.com/v1'

/** Événement tel que renvoyé par Google Calendar (champs utiles seulement). */
export interface EvenementGoogle {
  id?: string
  status?: string
  summary?: string
  location?: string
  start?: { date?: string; dateTime?: string }
  end?: { date?: string; dateTime?: string }
}

export interface ListeEvenementsGoogle {
  items?: EvenementGoogle[]
  nextPageToken?: string
}

export interface CoursGoogle {
  name?: string
  courseState?: string
}

/** Corps d'un événement « évaluation » : journée entière (fin exclusive = lendemain), libre (n'occupe pas). */
export function corpsEvaluation(s: SaisieEvaluation): Record<string, unknown> {
  return {
    summary: titreEvaluation(s.matiere, s.intitule),
    description: DESCRIPTION_EVALUATION,
    start: { date: s.date },
    end: { date: ajouterJours(s.date, 1) },
    transparency: 'transparent'
  }
}

/**
 * Corps du PATCH d'une évaluation : titre et jour. `dateTime: null` efface une heure éventuelle, pour remettre en
 * journée entière un événement passé en horaire dans Google Agenda (sinon date + dateTime donnent un 400).
 */
export function corpsModification(s: SaisieEvaluation): Record<string, unknown> {
  return {
    summary: titreEvaluation(s.matiere, s.intitule),
    start: { date: s.date, dateTime: null },
    end: { date: ajouterJours(s.date, 1), dateTime: null }
  }
}

/** Corps de création de l'agenda dédié. */
export function corpsAgendaEvaluations(nom: string): Record<string, unknown> {
  return {
    summary: nom,
    description: 'Évaluations ajoutées depuis Cartable. Affiche seulement cet agenda en vue Planning pour en avoir la liste.',
    timeZone: FUSEAU
  }
}

/** Événement de l'agenda dédié → évaluation (null s'il est annulé ou n'est pas lisible). */
export function lireEvaluation(ev: EvenementGoogle): Evaluation | null {
  if (!ev.id || ev.status === 'cancelled') return null
  const date = ev.start?.date ?? (ev.start?.dateTime ? partiesParis(new Date(ev.start.dateTime)).date : undefined)
  if (!date || !estDateCivile(date)) return null
  const { matiere, intitule } = lireTitreEvaluation(ev.summary ?? '')
  return { id: ev.id, date, matiere, intitule: intitule || '(sans intitulé)' }
}

export function lireEvaluations(liste: readonly EvenementGoogle[]): Evaluation[] {
  return trierEvaluations(liste.map(lireEvaluation).filter((e): e is Evaluation => e !== null))
}

/**
 * Événement de l'agenda principal → affichage. Journée entière : `end.date` est exclusive (on garde le dernier jour
 * inclus). Avec heure : jour et heure de Paris ; un événement qui finit à minuit pile ne déborde pas sur le lendemain.
 */
export function lireEvenement(ev: EvenementGoogle): EvenementAgenda | null {
  if (!ev.id || ev.status === 'cancelled') return null
  const titre = ev.summary?.trim() || '(sans titre)'
  const lieu = ev.location?.trim() || undefined
  if (ev.start?.date) {
    const debut = ev.start.date
    if (!estDateCivile(debut)) return null
    const finExclue = ev.end?.date && estDateCivile(ev.end.date) ? ev.end.date : ajouterJours(debut, 1)
    const fin = finExclue > debut ? ajouterJours(finExclue, -1) : debut
    return { id: ev.id, titre, debut, fin, journeeEntiere: true, ...(lieu ? { lieu } : {}) }
  }
  if (!ev.start?.dateTime) return null
  const d = new Date(ev.start.dateTime)
  if (Number.isNaN(d.getTime())) return null
  const f = ev.end?.dateTime ? new Date(ev.end.dateTime) : d
  const pd = partiesParis(d)
  const pf = partiesParis(Number.isNaN(f.getTime()) || f < d ? d : f)
  let fin = pf.date
  if (pf.heure === '00:00' && fin > pd.date) fin = ajouterJours(fin, -1)
  return {
    id: ev.id,
    titre,
    debut: pd.date,
    fin,
    journeeEntiere: false,
    heureDebut: pd.heure,
    heureFin: pf.heure,
    ...(lieu ? { lieu } : {})
  }
}

/** Tri d'affichage : par jour, journée entière d'abord, puis par heure, puis par titre. */
export function trierEvenements(liste: readonly EvenementAgenda[]): EvenementAgenda[] {
  return [...liste].sort(
    (a, b) =>
      a.debut.localeCompare(b.debut) ||
      Number(b.journeeEntiere) - Number(a.journeeEntiere) ||
      (a.heureDebut ?? '').localeCompare(b.heureDebut ?? '') ||
      a.titre.localeCompare(b.titre, 'fr')
  )
}

export function lireEvenements(liste: readonly EvenementGoogle[]): EvenementAgenda[] {
  return trierEvenements(liste.map(lireEvenement).filter((e): e is EvenementAgenda => e !== null))
}

/** Événements qui touchent la période [debut, fin] (jours inclus). */
export function filtrerPeriode(liste: readonly EvenementAgenda[], debut: string, fin: string): EvenementAgenda[] {
  return liste.filter((e) => e.fin >= debut && e.debut <= fin)
}

/**
 * URL de lecture des événements d'un agenda sur une période de jours de Paris. Les bornes sont prises large
 * (un jour de marge en UTC de chaque côté) puis l'affichage filtre par jour de Paris : pas de calcul de décalage.
 */
export function urlEvenements(agendaId: string, debut: string, fin: string, pageToken?: string): string {
  const q = new URLSearchParams({
    timeMin: `${ajouterJours(debut, -1)}T00:00:00Z`,
    timeMax: `${ajouterJours(fin, 2)}T00:00:00Z`,
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: '2500',
    timeZone: FUSEAU,
    fields: 'items(id,status,summary,location,start,end),nextPageToken'
  })
  if (pageToken) q.set('pageToken', pageToken)
  return `${API_CALENDAR}/calendars/${encodeURIComponent(agendaId)}/events?${q.toString()}`
}

/** Noms des classes actives, sans doublon, triés à la française. */
export function lireMatieres(cours: readonly CoursGoogle[]): string[] {
  const noms = new Map<string, string>()
  for (const c of cours) {
    if (c.courseState && c.courseState !== 'ACTIVE') continue
    const nom = (c.name ?? '').replace(/[[\]]/g, '').replace(/\s+/g, ' ').trim()
    const cle = nom.toLocaleLowerCase('fr')
    if (nom && !noms.has(cle)) noms.set(cle, nom)
  }
  return [...noms.values()].sort((a, b) => a.localeCompare(b, 'fr', { sensitivity: 'base' }))
}

/** Identifiant d'événement ou d'agenda reçu du rendu : caractères sûrs seulement (encodé dans l'URL ensuite). */
export function identifiantValide(id: unknown): id is string {
  return typeof id === 'string' && /^[A-Za-z0-9_.@-]{1,1024}$/.test(id)
}
