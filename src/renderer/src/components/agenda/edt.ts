import type { CoursED } from '../../../../shared/ecoledirecte'
import { teinteDe } from '../gmail/format'

/**
 * Emploi du temps École Directe dans l'Accueil et l'Agenda (J6), logique pure testée par edt.test.ts.
 * « EDT calé avec l'agenda » (Louis) : un cours de Google Agenda à la même heure et de même matière qu'un cours
 * École Directe n'est pas affiché deux fois (le cours École Directe, plus précis, le remplace).
 */

/** « 08:00 » depuis « 2026-12-21T08:00:00 » ; '' si la forme est inattendue. */
export function heureDe(iso: string): string {
  const m = /T(\d{2}):(\d{2})/.exec(iso)
  return m ? `${m[1]}:${m[2]}` : ''
}

/** Jour (AAAA-MM-JJ) d'un début ISO local. */
export const jourDe = (iso: string): string => iso.slice(0, 10)

/** Cours d'un jour, par heure de début. */
export function coursDuJour(cours: readonly CoursED[] | null | undefined, jour: string): CoursED[] {
  return (cours ?? []).filter((c) => jourDe(c.debut) === jour).sort((a, b) => a.debut.localeCompare(b.debut) || a.matiere.localeCompare(b.matiere, 'fr'))
}

function normaliser(t: string): string {
  return t
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/** Même matière, à peu près (les deux noms font au moins 3 caractères utiles) : « Maths » et « MATHEMATIQUES », « Physique-chimie » et « PHYSIQUE CHIMIE ». */
export function memeMatiere(a: string, b: string): boolean {
  const x = normaliser(a)
  const y = normaliser(b)
  // Trop court pour comparer (« A », « TP ») : « A » est contenu dans presque tout, on ne masque rien.
  if (x.length < 3 || y.length < 3) return false
  if (x.includes(y) || y.includes(x)) return true
  return x.length >= 4 && y.length >= 4 && x.slice(0, 4) === y.slice(0, 4)
}

/** Un événement Google (titre, heure de début) qui double un cours École Directe du même jour. */
export function doubleUnCours(titre: string, heureDebut: string | undefined, cours: readonly CoursED[]): boolean {
  if (!heureDebut) return false
  return cours.some((c) => heureDe(c.debut) === heureDebut && memeMatiere(titre, c.matiere))
}

/** Couleur de la matière : celle d'École Directe si elle est valide, sinon une teinte stable du thème. */
export function couleurCours(c: Pick<CoursED, 'couleur' | 'matiere'>): string {
  return c.couleur && /^#[0-9a-f]{6}$/i.test(c.couleur) ? c.couleur : teinteDe(c.matiere)
}

/** « Salle B12 · M. X », sans les morceaux absents. */
export function detailCours(c: Pick<CoursED, 'salle' | 'professeur'>): string | null {
  const d = [c.salle ? (/^salle\b/i.test(c.salle) ? c.salle : `Salle ${c.salle}`) : null, c.professeur].filter(Boolean).join(' · ')
  return d || null
}

/** État lisible : « Annulé », « Modifié » ou null. */
export function etatCours(c: Pick<CoursED, 'annule' | 'modifie'>): 'Annulé' | 'Modifié' | null {
  return c.annule ? 'Annulé' : c.modifie ? 'Modifié' : null
}
