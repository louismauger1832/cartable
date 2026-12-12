import {
  ajouterJours,
  ajouterMois,
  debutMois,
  debutSemaine,
  finMois,
  type EvenementAgenda,
  type Evaluation
} from '../../../../shared/agenda'

/** Agenda (J3b-2 C) : regroupement par jour pour les vues semaine et mois (logique pure, testée). */

export type Vue = 'semaine' | 'mois'

export interface ElementJour {
  cle: string
  type: 'evaluation' | 'evenement'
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
  evaluations: readonly Evaluation[]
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
  for (const e of evenements) {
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
  const rang = (x: ElementJour): number => (x.type === 'evaluation' ? 0 : x.journeeEntiere ? 1 : 2)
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
