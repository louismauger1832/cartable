import { describe, expect, it } from 'vitest'
import { echantillonner, integrer, lire } from './moteur'
import type { Expression } from './contrat'

const f = (s: string): Expression => {
  const l = lire(s)
  if (!l.ok) throw new Error(`${s} : ${l.erreur}`)
  return l.f
}

describe('intégrale (Gauss-Kronrod adaptatif)', () => {
  const cas: [string, number, number, number][] = [
    ['x^2', 0, 3, 9],
    ['3x²+2x+1', -1, 2, 15],
    ['1/x', 1, Math.E, 1],
    ['ln(x)', 1, Math.E, 1],
    ['exp(x)', 0, 1, Math.E - 1],
    ['sin(x)', 0, Math.PI, 2],
    ['xe^(-x)', 0, 1, 1 - 2 / Math.E],
    ['√x', 0, 4, 16 / 3],
    ['|x|', -1, 2, 2.5],
    ['1/(1+x²)', 0, 1, Math.PI / 4],
    ['cos(x)^2', 0, 2 * Math.PI, Math.PI]
  ]
  it.each(cas)('∫ %s de %f à %f', (s, a, b, attendu) => {
    const r = integrer(f(s), a, b)
    if (!r.ok) throw new Error(r.raison)
    expect(r.valeur).toBeCloseTo(attendu, 9)
    expect(r.erreur).toBeGreaterThanOrEqual(0)
    expect(r.erreur).toBeLessThan(1e-6)
  })

  it('bornes inversées : signe opposé ; bornes égales : 0', () => {
    const r = integrer(f('x'), 2, 0)
    expect(r.ok && r.valeur).toBeCloseTo(-2, 12)
    expect(integrer(f('x'), 1, 1)).toEqual({ ok: true, valeur: 0, erreur: 0 })
  })

  it('refus si f n\'est pas définie sur [a ; b]', () => {
    for (const [s, a, b] of [
      ['1/x', -1, 1],
      ['ln(x)', 0, 1],
      ['ln(x)', -2, -1],
      ['√x', -1, 1],
      ['tan(x)', 0, 2],
      ['1/(x-0,5)', 0, 1]
    ] as [string, number, number][]) {
      const r = integrer(f(s), a, b)
      expect(r.ok, s).toBe(false)
      if (!r.ok) {
        expect(r.raison).toMatch(/définie|Précision/)
        expect(r.questionWolfram).toMatch(/^integrate .+ from x = /)
      }
    }
  })

  it('question Wolfram lisible', () => {
    const r = integrer(f('1/x'), -1, 1)
    expect(!r.ok && r.questionWolfram).toBe('integrate 1 / x from x = -1 to 1')
  })
})

describe('échantillonnage du graphe', () => {
  it('n points réguliers [x, y, …]', () => {
    const p = echantillonner(f('x^2'), -1, 1, 5)
    expect(p).toBeInstanceOf(Float64Array)
    expect(Array.from(p)).toEqual([-1, 1, -0.5, 0.25, 0, 0, 0.5, 0.25, 1, 1])
  })

  it('NaN hors domaine', () => {
    const p = echantillonner(f('ln(x)'), -1, 1, 5)
    // 5 échantillons + 1 point au bord du domaine (x ≈ 0⁺) inséré entre x = 0 et x = 0,5
    expect(p.length).toBe(12)
    expect(p[1]).toBeNaN()
    expect(p[3]).toBeNaN()
    expect(p[5]).toBeNaN()
    expect(p[6]).toBeGreaterThan(0)
    expect(p[6]).toBeLessThan(1e-8)
    expect(p[7]).toBeLessThan(-18)
    expect(p[11]).toBe(0)
  })

  it('coupure à l\'asymptote de 1/x (pas de trait vertical)', () => {
    const p = echantillonner(f('1/x'), -1, 1.1, 200)
    let coupe = false
    for (let i = 0; i + 1 < 200; i++) {
      const x0 = p[2 * i]
      const x1 = p[2 * i + 2]
      if (x0 < 0 && x1 > 0) coupe = Number.isNaN(p[2 * i + 1]) || Number.isNaN(p[2 * i + 3])
    }
    expect(coupe).toBe(true)
  })

  it('coupures de tan(x) à ±π/2 et 1/x² (pôle pair)', () => {
    const compte = (s: string, a: number, b: number): number => {
      const p = echantillonner(f(s), a, b, 1000)
      let n = 0
      for (let i = 0; i < 1000; i++) if (Number.isNaN(p[2 * i + 1])) n++
      return n
    }
    expect(compte('tan(x)', -3, 3)).toBe(2)
    expect(compte('1/x^2', -1, 1.3)).toBe(1)
    expect(compte('1/(x-0,123)', -1, 1)).toBe(1)
  })

  it('aucune coupure pour une courbe continue (sin, x², pic de 1/(1+100x²), |x|)', () => {
    for (const s of ['sin(x)', 'x^2', '1/(1+100x^2)', '|x|', 'x^3-3x', 'e^x']) {
      const p = echantillonner(f(s), -5, 5, 400)
      for (let i = 0; i < 400; i++) expect(Number.isNaN(p[2 * i + 1]), s).toBe(false)
    }
  })

  it('infini → NaN, fenêtre invalide → NaN', () => {
    const p = echantillonner(f('e^x'), 0, 1000, 3)
    expect(p[p.length - 1]).toBeNaN()
    expect(p[4]).toBeCloseTo(Math.log(Number.MAX_VALUE), 6) // bord de dépassement de capacité inséré
    const q = echantillonner(f('x'), 1, 0, 3)
    expect(Array.from(q).every(Number.isNaN)).toBe(true)
  })

  // Chronométré : seuil large (machine chargée, tests en parallèle) et deux nouvelles tentatives (verdict v1).
  it('rapide : 3 × 2000 points en moins de 25 ms', { retry: 2 }, () => {
    const fs = [f('x^3-3x+1'), f('sin(x)/x'), f('ln(x^2+1)')]
    for (const g of fs) echantillonner(g, -10, 10, 2000) // échauffement
    const t0 = performance.now()
    for (let k = 0; k < 20; k++) for (const g of fs) echantillonner(g, -10 + k * 0.01, 10, 2000)
    const parImage = (performance.now() - t0) / 20
    expect(parImage).toBeLessThan(25)
  })
})
