import { describe, expect, it } from 'vitest'
import { echantillonner, lire } from './moteur'
import type { Expression } from './contrat'

/** v4 : la courbe va jusqu'au bord du domaine (point ajouté par bissection à chaque passage défini ↔ non défini). */

const f = (s: string): Expression => {
  const l = lire(s)
  if (!l.ok) throw new Error(`${s} : ${l.erreur}`)
  return l.f
}

/** Paires [x, y] du tableau rendu. */
const paires = (p: Float64Array): [number, number][] => {
  const r: [number, number][] = []
  for (let i = 0; i + 1 < p.length; i += 2) r.push([p[i], p[i + 1]])
  return r
}

describe('bords du domaine', () => {
  it('ln(x) sur [−10 ; 10], 700 points : plonge vers −∞ près de 0', () => {
    const p = paires(echantillonner(f('ln(x)'), -10, 10, 700))
    expect(p.length).toBe(701)
    const premier = p.find(([, y]) => Number.isFinite(y))!
    expect(premier[0]).toBeGreaterThan(0)
    expect(premier[0]).toBeLessThan(1e-9)
    expect(premier[1]).toBeLessThan(-20)
  })

  it('√x : la courbe part de (0 ; 0)', () => {
    const p = paires(echantillonner(f('√x'), -10, 10, 700))
    const premier = p.find(([, y]) => Number.isFinite(y))!
    expect(premier[0]).toBeLessThan(1e-9)
    expect(premier[1]).toBeLessThan(1e-4)
  })

  it('√(x² − 1) : deux bords, en −1 et en 1, y ≈ 0', () => {
    const p = paires(echantillonner(f('√(x^2-1)'), -3, 3, 500))
    expect(p.length).toBe(502)
    const bords = p.filter(([x, y]) => Number.isFinite(y) && Math.abs(Math.abs(x) - 1) < 1e-8)
    expect(bords.length).toBe(2)
    for (const [, y] of bords) expect(y).toBeLessThan(1e-3)
  })

  it('2 + 1/ln(x) en 0⁺ : la courbe arrive près de 2', () => {
    const p = paires(echantillonner(f('2+1/ln(x)'), -1, 3, 400))
    const premier = p.find(([, y]) => Number.isFinite(y))!
    expect(premier[0]).toBeLessThan(1e-8)
    expect(premier[1]).toBeGreaterThan(1.94)
    expect(premier[1]).toBeLessThan(2)
  })

  it('x toujours croissant, taille 2·(n + k)', () => {
    for (const s of ['ln(x)', '√(4-x^2)', 'ln(x^2-1)', '1/x', 'tan(x)', 'x^2']) {
      const t = echantillonner(f(s), -5, 5, 333)
      expect(t.length % 2).toBe(0)
      expect(t.length).toBeGreaterThanOrEqual(2 * 333)
      for (let i = 2; i < t.length; i += 2) expect(t[i], s).toBeGreaterThan(t[i - 2])
    }
  })

  it('sans bord : exactement n points (polynôme, tan)', () => {
    expect(echantillonner(f('x^3'), -5, 5, 333).length).toBe(666)
    expect(echantillonner(f('tan(x)'), -3, 3, 1000).length).toBe(2000)
  })

  it('les coupures aux asymptotes restent', () => {
    const p = paires(echantillonner(f('tan(x)'), -3, 3, 1000))
    expect(p.filter(([, y]) => Number.isNaN(y)).length).toBe(2)
  })
})
