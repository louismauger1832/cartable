import {
  ajouterJours,
  ajouterMois,
  debutMois,
  debutSemaine,
  finMois,
  type EvenementAgenda,
  type Evaluation
} from '../../../../shared/agenda'
import type { CoursED } from '../../../../shared/ecoledirecte'
import { couleurCours, coursDuJour, detailCours, doubleUnCours, heureDe, jourDe } from './edt'

/** Agenda (J3b-2 C) : regroupement par jour pour les vues semaine et mois (logique pure, testée). */

export type Vue = 'semaine' | 'mois'

export interface ElementJour {
  cle: string
  /** `cours` : cours de l'emploi du temps École Directe (couche « Emploi du temps », J6). */
  type: 'evaluation' | 'evenement' | 'cours'
  titre: string
  /** Matière (évaluation seulement). */
  matiere?: string
  journeeEntiere: boolean
  heureDebut?: string
  heureFin?: string
  lieu?: string
  /** Événement sur plusieurs jours : ce jour n'est pas le premier. */
  suite: boolean
  evaluationId?: string
  /** Cours École Directe : couleur de matière, salle et professeur, annulation, modification. */
  couleur?: string
  detail?: string
  annule?: boolean
  modifie?: boolean
}

export interface Jour {
  date: string
  /** Hors du mois affiché (vue mois). */
  horsMois: boolean
  elements: ElementJour[]
}

/** Période affichée : la semaine (lundi → dimanche) ou la grille du mois (semaines complètes). */
export function periodeVue(vue: Vue, reference: string): { debut: string; fin: string } {
  if (vue === 'semaine') {
    const debut = debutSemaine(reference)
    return { debut, fin: ajouterJours(debut, 6) }
  }
  const debut = debutSemaine(debutMois(reference))
  const finGrille = ajouterJours(debutSemaine(finMois(reference)), 6)
  return { debut, fin: finGrille }
}

/** Référence suivante / précédente (une semaine ou un mois). */
export function deplacer(vue: Vue, reference: string, sens: 1 | -1): string {
  return vue === 'semaine' ? ajouterJours(debutSemaine(reference), 7 * sens) : ajouterMois(reference, sens)
}

/** Les jours de la période, avec événements et évaluations de chaque jour, triés pour l'affichage. */
export function construireJours(
  vue: Vue,
  reference: string,
  evenements: readonly EvenementAgenda[],
  evaluations: readonly Evaluation[],
  /** Couche « Emploi du temps » (École Directe) ; absente ou vide : rien n'est ajouté ni retiré. */
  coursED: readonly CoursED[] = []
): Jour[] {
  const { debut, fin } = periodeVue(vue, reference)
  const mois = reference.slice(0, 7)
  const jours: Jour[] = []
  const index = new Map<string, Jour>()
  for (let d = debut; d <= fin; d = ajouterJours(d, 1)) {
    const j: Jour = { date: d, horsMois: vue === 'mois' && d.slice(0, 7) !== mois, elements: [] }
    jours.push(j)
    index.set(d, j)
  }
  for (const e of evaluations) {
    index.get(e.date)?.elements.push({
      cle: `eval:${e.id}`,
      type: 'evaluation',
      titre: e.intitule,
      matiere: e.matiere,
      journeeEntiere: true,
      suite: false,
      evaluationId: e.id
    })
  }
  const edParJour = new Map<string, CoursED[]>()
  for (const c of coursED) {
    const d = jourDe(c.debut)
    if (!index.has(d)) continue
    if (!edParJour.has(d)) edParJour.set(d, coursDuJour(coursED, d))
  }
  for (const [d, liste] of edParJour) {
    for (const c of liste) {
      const element: ElementJour = {
        cle: `ed:${c.id}`,
        type: 'cours',
        titre: c.matiere,
        journeeEntiere: false,
        suite: false,
        couleur: couleurCours(c),
        annule: c.annule,
        modifie: c.modifie
      }
      const hd = heureDe(c.debut)
      const hf = heureDe(c.fin)
      if (hd) element.heureDebut = hd
      if (hf) element.heureFin = hf
      const detail = detailCours(c)
      if (detail) element.detail = detail
      index.get(d)?.elements.push(element)
    }
  }
  for (const e of evenements) {
    // EDT calé avec l'agenda : un cours Google qui double un cours École Directe n'est pas montré deux fois.
    if (!e.journeeEntiere && e.debut === e.fin && doubleUnCours(e.titre, e.heureDebut, edParJour.get(e.debut) ?? [])) continue
    const premier = e.debut < debut ? debut : e.debut
    const dernier = e.fin > fin ? fin : e.fin
    for (let d = premier; d <= dernier; d = ajouterJours(d, 1)) {
      const element: ElementJour = {
        cle: `ev:${e.id}:${d}`,
        type: 'evenement',
        titre: e.titre,
        journeeEntiere: e.journeeEntiere || (d !== e.debut && d !== e.fin),
        suite: d !== e.debut,
        ...(e.lieu ? { lieu: e.lieu } : {})
      }
      // Heures : le début le premier jour, la fin le dernier jour d'un événement à cheval sur minuit.
      if (!e.journeeEntiere && d === e.debut && e.heureDebut) element.heureDebut = e.heureDebut
      if (!e.journeeEntiere && d === e.fin && e.heureFin)element.heureFin = e.heureFin
      index.get(d)?.elements.push(element)
    }
  }
  // Vue mois (3 éléments par case, puis « +n ») : les cours École Directe passent après les événements Google, pour
  // ne jamais les chasser dans « +n ». Vue semaine : tout est mêlé par heure.
  const rang = (x: ElementJour): number =>
    x.type === 'evaluation' ? 0 : x.journeeEntiere ? 1 : vue === 'mois' && x.type === 'cours' ? 3 : 2
  for (const j of jours) {
    j.elements.sort(
      (a, b) =>
        rang(a) - rang(b) ||
        (a.heureDebut ?? '').localeCompare(b.heureDebut ?? '') ||
        (a.matiere ?? '').localeCompare(b.matiere ?? '', 'fr') ||
        a.titre.localeCompare(b.titre, 'fr')
    )
  }
  return jours
}

/** Découpe en semaines (lignes de la grille du mois). */
export function enSemaines(jours: readonly Jour[]): Jour[][] {
  const lignes: Jour[][] = []
  for (let i = 0; i < jours.length; i += 7) lignes.push(jours.slice(i, i + 7))
  return lignes
}

/** Horaire lisible d'un élément : « 08:00 – 10:00 », « 08:00 », « jusqu'à 02:00 », ou rien (journée entière). */
export function horaire(e: ElementJour): string {
  if (e.journeeEntiere) return ''
  if (e.heureDebut && e.heureFin && e.heureFin !== e.heureDebut) return `${e.heureDebut} – ${e.heureFin}`
  if (e.heureDebut) return e.heureDebut
  if (e.heureFin) return `jusqu’à ${e.heureFin}`
  return ''
}
