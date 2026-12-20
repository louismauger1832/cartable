import type { DevoirASuivre, EvenementAgenda, Evaluation } from '../../../../shared/agenda'
import type { CoursED } from '../../../../shared/ecoledirecte'
import { couleurCours, coursDuJour, detailCours, doubleUnCours, heureDe } from './edt'

/** Ligne de la tuile « Aujourd'hui » de l'Accueil (T1) : cours de l'agenda principal, évaluations, devoirs à rendre. */
export interface ElementDuJour {
  cle: string
  /** `edt` : cours de l'emploi du temps École Directe (J6). */
  type: 'cours' | 'evaluation' | 'devoir' | 'edt'
  /** « 08:00 », « Journée » ou l'heure limite d'un devoir (« avant 23:59 »). */
  heure: string
  titre: string
  detail: string | null
  /** Cours en ce moment (heure de Paris). */
  enCours: boolean
  /** Cours déjà fini (affiché plus discret). */
  passe: boolean
  /** Cours École Directe : couleur de la matière, annulation, modification. */
  couleur?: string
  annule?: boolean
  modifie?: boolean
}

/**
 * Contenu de la journée, dans l'ordre où Louis le vit : évaluations et devoirs en tête (ce qui compte), puis les cours
 * de la journée entière, puis les cours horaires par heure de début. `heure` : « HH:MM » à Paris, maintenant.
 */
export function elementsDuJour(
  evenements: readonly EvenementAgenda[],
  evaluations: readonly Evaluation[],
  devoirs: readonly DevoirASuivre[] | null,
  aujourdhui: string,
  heure: string,
  coursED: readonly CoursED[] = []
): ElementDuJour[] {
  const tete: ElementDuJour[] = []
  for (const e of evaluations) {
    if (e.date !== aujourdhui) continue
    tete.push({ cle: `e:${e.id}`, type: 'evaluation', heure: 'Évaluation', titre: e.intitule, detail: e.matiere || null, enCours: false, passe: false })
  }
  for (const d of devoirs ?? []) {
    if (d.echeance !== aujourdhui) continue
    tete.push({
      cle: `d:${d.id}`,
      type: 'devoir',
      heure: d.heure ? `avant ${d.heure}` : 'À rendre',
      titre: d.titre,
      detail: d.matiere || null,
      enCours: false,
      passe: false
    })
  }

  const ed = coursDuJour(coursED, aujourdhui)
  const cours = evenements
    .filter((e) => e.debut <= aujourdhui && e.fin >= aujourdhui)
    // EDT calé avec l'agenda : un cours Google qui double un cours École Directe n'est pas montré deux fois.
    .filter((e) => !(e.debut === aujourdhui && !e.journeeEntiere && doubleUnCours(e.titre, e.heureDebut, ed)))
    .map((e): { tri: string; element: ElementDuJour } => {
      const horaire = !e.journeeEntiere && e.heureDebut && e.debut === aujourdhui
      const debut = horaire ? (e.heureDebut as string) : ''
      // Fin le même jour : heure de fin ; sinon (cours sur plusieurs jours) il dure jusqu'à minuit.
      const fin = horaire && e.fin === aujourdhui && e.heureFin ? e.heureFin : '24:00'
      return {
        tri: horaire ? debut : '',
        element: {
          cle: `c:${e.id}:${e.debut}`,
          type: 'cours' as const,
          heure: horaire ? debut : 'Journée',
          titre: e.titre,
          detail: e.lieu ?? null,
          enCours: horaire ? debut <= heure && heure < fin : false,
          passe: horaire ? fin <= heure : false
        }
      }
    })
    .concat(
      ed.map((c): { tri: string; element: ElementDuJour } => {
        const debut = heureDe(c.debut)
        const fin = heureDe(c.fin) || '24:00'
        return {
          tri: debut,
          element: {
            cle: `ed:${c.id}`,
            type: 'edt' as const,
            heure: debut || 'Journée',
            titre: c.matiere,
            detail: detailCours(c),
            // Un cours annulé n'est jamais « en ce moment ».
            enCours: !c.annule && debut !== '' && debut <= heure && heure < fin,
            passe: debut !== '' && fin <= heure,
            couleur: couleurCours(c),
            annule: c.annule,
            modifie: c.modifie
          }
        }
      })
    )
    .sort((a, b) => a.tri.localeCompare(b.tri) || a.element.titre.localeCompare(b.element.titre, 'fr'))
    .map((c) => c.element)

  return [...tete, ...cours]
}
