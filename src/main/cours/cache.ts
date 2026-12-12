import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { ouvrir, sceller } from '../chiffrement'
import { VERSION_CACHE_COURS, type CacheCours, type DonneesCours } from '../../shared/cours'

/**
 * Cache local de Cours (JSON CHIFFRÉ dans userData) : affichage instantané au lancement et hors ligne.
 * Écriture atomique (fichier temporaire puis renommage) ; un fichier abîmé ou d'une autre version est ignoré.
 */

const tableau = (v: unknown): v is unknown[] => Array.isArray(v)

/** Vérifie la forme générale d'un cache lu sur le disque (logique pure, testée). */
export function validerCache(brut: unknown): CacheCours | null {
  if (!brut || typeof brut !== 'object') return null
  const c = brut as Partial<CacheCours>
  if (c.version !== VERSION_CACHE_COURS) return null
  if (typeof c.misAJour !== 'number' || !Number.isFinite(c.misAJour)) return null
  if (c.compte !== null && typeof c.compte !== 'string') return null
  const d = c.donnees as Partial<DonneesCours> | undefined
  if (!d || !tableau(d.matieres) || !tableau(d.devoirs) || !tableau(d.supports) || !tableau(d.themes)) return null
  const okId = (x: unknown): boolean => !!x && typeof x === 'object' && typeof (x as { id?: unknown }).id === 'string'
  if (![...d.matieres, ...d.devoirs, ...d.supports, ...d.themes].every(okId)) return null
  if (!(d.matieres as Array<{ professeurs?: unknown }>).every((m) => tableau(m.professeurs))) return null
  const couleurs: Record<string, number> = {}
  if (c.couleurs && typeof c.couleurs === 'object') {
    for (const [k, v] of Object.entries(c.couleurs)) if (typeof v === 'number' && Number.isInteger(v)) couleurs[k] = v
  }
  return {
    version: VERSION_CACHE_COURS,
    compte: c.compte ?? null,
    misAJour: c.misAJour,
    donnees: d as DonneesCours,
    couleurs
  }
}

export async function lireCache(chemin: string): Promise<CacheCours | null> {
  try {
    return validerCache(JSON.parse(ouvrir(await readFile(chemin))))
  } catch {
    return null
  }
}

export async function ecrireCache(chemin: string, cache: CacheCours): Promise<void> {
  await mkdir(dirname(chemin), { recursive: true })
  const temporaire = `${chemin}.${process.pid}.tmp`
  await writeFile(temporaire, sceller(JSON.stringify(cache)))
  await rename(temporaire, chemin)
}
