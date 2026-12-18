/**
 * Compteur mensuel local des requêtes Wolfram|Alpha (logique pure, testée dans compteur.test.ts). L'offre gratuite
 * compte 2 000 requêtes par mois : Cartable prévient à 1 800 et refuse poliment à 2 000. Le mois est celui du PC.
 */
import { LIMITE_MOIS_WOLFRAM } from '../../shared/wolfram'

export const SEUIL_AVERTISSEMENT = 1800

export interface Compteur {
  /** « AAAA-MM », heure locale. */
  mois: string
  n: number
}

export function moisDe(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

/** Contenu du fichier, nettoyé (null s'il est absent ou abîmé). */
export function lireCompteur(brut: unknown): Compteur | null {
  if (!brut || typeof brut !== 'object') return null
  const o = brut as Record<string, unknown>
  if (typeof o.mois !== 'string' || !/^\d{4}-\d{2}$/.test(o.mois)) return null
  if (typeof o.n !== 'number' || !Number.isFinite(o.n) || o.n < 0) return null
  return { mois: o.mois, n: Math.floor(o.n) }
}

/** Requêtes du mois en cours (0 dès que le mois a changé). */
export function compteDuMois(c: Compteur | null, maintenant: Date): number {
  return c && c.mois === moisDe(maintenant) ? c.n : 0
}

/** Compteur après une requête de plus. */
export function ajouter(c: Compteur | null, maintenant: Date): Compteur {
  return { mois: moisDe(maintenant), n: compteDuMois(c, maintenant) + 1 }
}

export type Niveau = 'normal' | 'avertissement' | 'epuise'

export function niveau(n: number): Niveau {
  if (n >= LIMITE_MOIS_WOLFRAM) return 'epuise'
  if (n >= SEUIL_AVERTISSEMENT) return 'avertissement'
  return 'normal'
}
