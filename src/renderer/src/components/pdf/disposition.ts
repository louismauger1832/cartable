/**
 * Mise en page d'une page Google (Cours / Gmail) : où va la vue web, où va le lecteur PDF (logique pure, testée).
 * Les rectangles « locaux » sont relatifs à la zone sous la barre web ; `rectangleFenetre` les convertit en
 * coordonnées de la fenêtre (pixels CSS = DIP), entières, pour WebContentsView.setBounds.
 */
import type { RectangleVue } from '../../../../shared/google'

export type ModeLecteur = 'plein' | 'cote-a-cote'

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export interface EntreeDisposition {
  /** Zone disponible (coordonnées de la fenêtre). */
  zone: Rect
  /** Lecteur fermé (null), seul dans la zone, ou à droite de la vue web. */
  lecteur: ModeLecteur | null
  /** Part de la largeur donnée au lecteur en côte à côte (0..1). */
  fraction: number
  largeurSeparateur: number
  minVue: number
  minLecteur: number
}

export interface Disposition {
  vue: Rect | null
  lecteur: Rect | null
  separateur: Rect | null
  /** Part effective du lecteur après bornage. */
  fraction: number
  /** Le côte à côte demandé ne tient pas : le lecteur occupe toute la zone. */
  replie: boolean
}

export const DISPOSITION_DEFAUT = { largeurSeparateur: 8, minVue: 360, minLecteur: 380 }

/** Borne la part du lecteur pour respecter les largeurs minimales des deux côtés. */
export function bornerFraction(fraction: number, largeur: number, separateur: number, minVue: number, minLecteur: number): number {
  const utile = largeur - separateur
  if (utile <= 0) return 0.5
  const min = minLecteur / utile
  const max = 1 - minVue / utile
  const f = Number.isFinite(fraction) ? fraction : 0.5
  if (min > max) return 0.5
  return Math.min(max, Math.max(min, f))
}

export function calculerDisposition(e: EntreeDisposition): Disposition {
  const { width: L, height: H } = e.zone
  const tout: Rect = { x: 0, y: 0, width: Math.max(0, L), height: Math.max(0, H) }
  if (e.lecteur === null) return { vue: tout, lecteur: null, separateur: null, fraction: e.fraction, replie: false }
  if (e.lecteur === 'plein') return { vue: null, lecteur: tout, separateur: null, fraction: e.fraction, replie: false }

  const sep = e.largeurSeparateur
  if (L - sep < e.minVue + e.minLecteur) {
    return { vue: null, lecteur: tout, separateur: null, fraction: e.fraction, replie: true }
  }
  const f = bornerFraction(e.fraction, L, sep, e.minVue, e.minLecteur)
  const largeurLecteur = Math.round((L - sep) * f)
  const largeurVue = L - sep - largeurLecteur
  return {
    vue: { x: 0, y: 0, width: largeurVue, height: H },
    separateur: { x: largeurVue, y: 0, width: sep, height: H },
    lecteur: { x: largeurVue + sep, y: 0, width: largeurLecteur, height: H },
    fraction: f,
    replie: false
  }
}

/** Rectangle local → rectangle de fenêtre en pixels entiers (bords arrondis, pour coller au DOM au pixel près). */
export function rectangleFenetre(zone: Rect, r: Rect): RectangleVue {
  const x = Math.round(zone.x + r.x)
  const y = Math.round(zone.y + r.y)
  return { x, y, width: Math.round(zone.x + r.x + r.width) - x, height: Math.round(zone.y + r.y + r.height) - y }
}

export interface ConditionsVue {
  /** La page est montée et n'est pas en train de sortir. */
  presente: boolean
  /** La vue est « gelée » : barre latérale dépliée, panneau par-dessus, séparateur en cours de glisser. */
  gelee: boolean
  /** Lecteur en plein écran (couvre toute la fenêtre). */
  pleinEcran: boolean
  /** Zone mesurée et stable (fin de l'animation d'entrée de page). */
  stable: boolean
}

/** Rectangle à envoyer au processus principal : null = vue cachée. */
export function rectangleAEnvoyer(zone: Rect | null, d: Disposition | null, c: ConditionsVue): RectangleVue | null {
  if (!zone || !d || !d.vue || !c.presente || c.gelee || c.pleinEcran || !c.stable) return null
  const r = rectangleFenetre(zone, d.vue)
  return r.width >= 1 && r.height >= 1 ? r : null
}
