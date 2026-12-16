import type { DevoirASuivre, EvenementAgenda, Evaluation } from '../../../../shared/agenda'

/** Ligne de la tuile « Aujourd'hui » de l'Accueil (T1) : cours de l'agenda principal, évaluations, devoirs à rendre. */
export interface ElementDuJour {
  cle: string
  type: 'cours' | 'evaluation' | 'devoir'
  /** « 08:00 », « Journée » ou l'heure limite d'un devoir (« avant 23:59 »). */
  heure: string
  titre: string
  detail: string | null
  /** Cours en ce moment (heure de Paris). */
  enCours: boolean
  /** Cours déjà fini (affiché plus discret). */
  passe: boolean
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
  heure: string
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

  const cours = evenements
    .filter((e) => e.debut <= aujourdhui && e.fin >= aujourdhui)
    .map((e) => {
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
    .sort((a, b) => a.tri.localeCompare(b.tri) || a.element.titre.localeCompare(b.element.titre, 'fr'))
    .map((c) => c.element)

  return [...tete, ...cours]
}
