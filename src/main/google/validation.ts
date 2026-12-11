/** Validation des données venues du rendu (logique pure, testée par vitest). */
import type { RectangleVue, Surlignage } from '../../shared/google'

const MAX_COTE = 20000

/** Rectangle reçu par IPC → rectangle entier sûr, ou null (vue cachée). */
export function rectangleValide(brut: unknown): RectangleVue | null {
  if (!brut || typeof brut !== 'object') return null
  const r = brut as Record<string, unknown>
  const nombres = [r.x, r.y, r.width, r.height]
  if (!nombres.every((n) => typeof n === 'number' && Number.isFinite(n))) return null
  const x = Math.max(0, Math.round(r.x as number))
  const y = Math.max(0, Math.round(r.y as number))
  const width = Math.min(MAX_COTE, Math.round(r.width as number))
  const height = Math.min(MAX_COTE, Math.round(r.height as number))
  if (width < 1 || height < 1 || x > MAX_COTE || y > MAX_COTE) return null
  return { x, y, width, height }
}

/** Clé de fichier pour les surlignages : courte, imprimable. */
export function cleValide(brut: unknown): brut is string {
  return typeof brut === 'string' && brut.length > 0 && brut.length <= 200 && /^[\x20-\x7e]+$/.test(brut)
}

export const MAX_SURLIGNAGES = 5000

/** Liste de surlignages nettoyée (entrées invalides écartées, triée, sans doublons). */
export function surlignagesValides(brut: unknown): Surlignage[] {
  if (!Array.isArray(brut)) return []
  const ok: Surlignage[] = []
  const vus = new Set<string>()
  for (const e of brut.slice(0, MAX_SURLIGNAGES)) {
    if (!e || typeof e !== 'object') continue
    const { page, debut, fin } = e as Record<string, unknown>
    if (![page, debut, fin].every((n) => Number.isInteger(n) && (n as number) >= 0 && (n as number) < 1e7)) continue
    if ((fin as number) <= (debut as number)) continue
    const s = { page: page as number, debut: debut as number, fin: fin as number }
    const k = `${s.page}:${s.debut}:${s.fin}`
    if (vus.has(k)) continue
    vus.add(k)
    ok.push(s)
  }
  return ok.sort((a, b) => a.page - b.page || a.debut - b.debut)
}
