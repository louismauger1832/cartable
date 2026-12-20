import type { Actualite } from '../../../../shared/actualites'
import type { PageId } from '../../../../shared/types'

/** Tuile « Actualités » de l'Accueil (J6) : logique pure, testée par actualites.test.ts. */

/** Nombre d'actualités montrées dans la tuile (la liste défile au-delà de la hauteur). */
export const MAX_TUILE = 8

export function nonLues(liste: readonly Actualite[] | null): number {
  return liste ? liste.filter((a) => !a.lue).length : 0
}

/** « 3 non lues », « 1 non lue », « Tout est lu » ; null s'il n'y a rien. */
export function noteActualites(liste: readonly Actualite[] | null): string | null {
  if (!liste || liste.length === 0) return null
  const n = nonLues(liste)
  return n ? `${n} non lue${n > 1 ? 's' : ''}` : 'Tout est lu'
}

/** Les actualités affichées : l'ordre du principal (plus récentes d'abord), au plus MAX_TUILE. */
export function actualitesTuile(liste: readonly Actualite[] | null): Actualite[] {
  return (liste ?? []).slice(0, MAX_TUILE)
}

export type Aller =
  | { genre: 'page'; page: PageId; idMail: string | null }
  | { genre: 'outil'; outil: 'ecole-directe' }
  | null

/** Où mène le clic sur une actualité. */
export function destinationDe(a: Pick<Actualite, 'cible'>): Aller {
  const c = a.cible
  if (!c) return null
  if ('outil' in c) return { genre: 'outil', outil: c.outil }
  return { genre: 'page', page: c.page, idMail: c.idMail ?? null }
}

/** Libellé court du type (lecteurs d'écran, info-bulle). */
export function libelleType(a: Pick<Actualite, 'type'>): string {
  return a.type === 'note' ? 'Nouvelle note' : a.type === 'edt' ? 'Emploi du temps' : 'Professeur absent'
}

/**
 * Date d'une actualité à venir (cours annulé la semaine prochaine…) : « jeu. 7 janv. » ; null si elle est passée
 * (l'appelant affiche alors « il y a … »).
 */
export function dateAVenir(iso: string, maintenant: number): string | null {
  const t = Date.parse(iso)
  if (!Number.isFinite(t) || t <= maintenant) return null
  return new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Europe/Paris' }).format(new Date(t))
}
