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

describe('intégrale impropre (J5c)', () => {
  const I = Infinity
  const cas: [string, number, number, number][] = [
    ['e^(-x)', 0, I, 1],
    ['1/x^2', 1, I, 1],
    ['e^(-x^2)', -I, I, Math.sqrt(Math.PI)],
    ['e^x', -I, 0, 1],
    ['1/(1+x²)', 0, I, Math.PI / 2],
    ['1/(1+x²)', -I, I, Math.PI],
    ['xe^(-x)', 0, I, 1],
    ['1/x^3', 1, I, 0.5]
  ]
  it.each(cas)('∫ %s de %f à %f', (s, a, b, attendu) => {
    const r = integrer(f(s), a, b)
    if (!r.ok) throw new Error(r.raison)
    expect(r.valeur).toBeCloseTo(attendu, 8)
    expect(r.erreur).toBeGreaterThanOrEqual(0)
    expect(r.erreur).toBeLessThan(1e-6)
  })

  // v2 (verdict J5c) : M1 fonction concentrée loin de 0, M2 exposants non entiers
  const v2: [string, number, number, number][] = [
    ['1/sqrt(2pi) e^(-(x-50)^2/2)', -I, I, 1],
    ['1/sqrt(2pi) e^(-(x-10)^2/2)', -I, I, 1],
    ['1/sqrt(2pi) e^(-(x-20)^2/2)', 0, I, 1],
    ['1/sqrt(2pi) e^(-(x+30)^2/2)', -I, 0, 1],
    ['e^(-(x-50)^2)', -I, I, Math.sqrt(Math.PI)],
    ['e^(-(x-3)^2)', -I, I, Math.sqrt(Math.PI)],
    ['1/sqrt(2pi) e^(-(x-50)^2/2)', -100, 100, 1],
    ['1/sqrt(2pi) e^(-(x-50)^2/2)', 0, 1000, 1],
    ['e^(-x)', 0, 1e6, 1],
    ['0.5e^(-0.5x)', 0, I, 1],
    ['1/x^1.5', 1, I, 2],
    ['1/(x sqrt(x))', 1, I, 2],
    ['x^(-4/3)', 1, I, 3],
    ['1/x^1.2', 1, I, 5],
    ['1/x^2.5', 2, I, 2 ** -1.5 / 1.5],
    ['1/(1+x^2)^0.75', -I, I, (Math.sqrt(Math.PI) * 3.625609908221908) / 1.225416702465178] // √π Γ(1/4) / Γ(3/4)
  ]
  it.each(v2)('v2 : ∫ %s de %f à %f', (s, a, b, attendu) => {
    const r = integrer(f(s), a, b)
    if (!r.ok) throw new Error(r.raison)
    expect(r.valeur).toBeCloseTo(attendu, 7)
    expect(r.erreur).toBeLessThan(1e-6)
  })

  // v3 (verdict J5c v2) : M3 dépassements de capacité loin de 0, coupe géométrique vers les bornes
  const v3: [string, number, number, number][] = [
    ['x e^(-x)', 0, I, 1],
    ['x^2 e^(-x)', 0, I, 2],
    ['x^3 e^(-x)', 0, I, 6],
    ['(x+1)^2 e^(-x)', 0, I, 5],
    ['x^2 e^(-2x)', 0, I, 0.25],
    ['x e^x', -I, 0, -1],
    ['x^2 e^x', -I, 0, 2],
    ['x^2 e^(-x^2)', -I, I, Math.sqrt(Math.PI) / 2],
    ['x^2 e^(-x^2)', 0, I, Math.sqrt(Math.PI) / 4],
    ['x^2/(1+x^4)', 0, I, Math.PI / (2 * Math.SQRT2)],
    ['e^(-x)/x', 1, I, 0.21938393439552029], // E₁(1)
    ['1/x^1.11', 1, I, 1 / 0.11],
    ['e^(-x)', 0, 1e9, 1],
    ['e^(x-1000000000)', 0, 1e9, 1]
  ]
  it.each(v3)('v3 : ∫ %s de %f à %f', (s, a, b, attendu) => {
    const r = integrer(f(s), a, b)
    if (!r.ok) throw new Error(r.raison)
    expect(r.valeur).toBeCloseTo(attendu, 7)
    expect(r.erreur).toBeLessThan(1e-6)
  })

  it('v3 (M4) : queue logarithmique coupée → précision insuffisante, jamais une valeur fausse', () => {
    for (const s of ['1/(x ln(x)^2)', '1/(x ln(x)^3)', '1/(x ln(x)^1.5)']) {
      const r = integrer(f(s), 3, I)
      if (r.ok) expect(r.valeur, s).toBeCloseTo(s.endsWith('^2)') ? 1 / Math.log(3) : s.endsWith('^3)') ? 0.5 / Math.log(3) ** 2 : 2 / Math.sqrt(Math.log(3)), 7)
      else expect(r.questionWolfram, s).toMatch(/^integrate .+ to infinity$/)
    }
  })

  it('bornes inversées : ∫ de +∞ à 0 de e^(−x) = −1', () => {
    const r = integrer(f('e^(-x)'), I, 0)
    expect(r.ok && r.valeur).toBeCloseTo(-1, 8)
  })

  it('∫₁^∞ 1/x diverge (raison établie, question Wolfram)', () => {
    const r = integrer(f('1/x'), 1, I)
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.raison).toMatch(/^L'intégrale diverge/)
      expect(r.questionWolfram).toBe('integrate 1 / x from x = 1 to infinity')
    }
  })

  it('autres divergences : 1, x, eˣ, 1/√x vers +∞ ; x² vers −∞', () => {
    for (const [s, a, b] of [
      ['1', 0, I],
      ['x', 0, I],
      ['e^x', 0, I],
      ['1/√x', 1, I],
      ['x^2', -I, 0],
      ['e^(-x^2)+1', -I, I]
    ] as [string, number, number][]) {
      const r = integrer(f(s), a, b)
      expect(r.ok, s).toBe(false)
      if (!r.ok) expect(r.raison, s).toMatch(/^L'intégrale diverge/)
    }
  })

  it('∫₀^∞ sin x : jamais une valeur (doute ou divergence), question Wolfram', () => {
    const r = integrer(f('sin(x)'), 0, I)
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.raison).toMatch(/diverge|incertaine/)
      expect(r.questionWolfram).toBe('integrate sin(x) from x = 0 to infinity')
    }
  })

  it('cas limites honnêtes : sin(x)/x et 1/(x ln x) → doute ; ln x sur ]0 ; +∞[ refusé', () => {
    for (const [s, a] of [
      ['sin(x)/x', 1],
      ['1/(x*ln(x))', 2]
    ] as [string, number][]) {
      const r = integrer(f(s), a, I)
      expect(r.ok, s).toBe(false)
    }
    const r = integrer(f('ln(x)'), 0, I)
    expect(r.ok).toBe(false)
  })

  it('f non définie sur l\'intervalle infini : refus', () => {
    for (const [s, a, b] of [
      ['1/x', -1, I],
      ['ln(x)', -I, 5],
      ['√x', -I, I]
    ] as [string, number, number][]) {
      const r = integrer(f(s), a, b)
      expect(r.ok, s).toBe(false)
      if (!r.ok) expect(r.raison, s).toMatch(/définie/)
    }
  })

  it('jamais d\'exception : NaN, même infini aux deux bornes', () => {
    expect(integrer(f('x'), NaN, 1).ok).toBe(false)
    expect(integrer(f('x'), I, I).ok).toBe(false)
    expect(integrer(f('x'), -I, -I).ok).toBe(false)
  })

  it('rapide : quelques dizaines de ms au plus par intégrale impropre', { retry: 2 }, () => {
    const fs: [string, number, number][] = [
      ['e^(-x^2)', -I, I],
      ['1/(1+x²)', 0, I],
      ['1/x', 1, I],
      ['sin(x)', 0, I]
    ]
    for (const [s, a, b] of fs) integrer(f(s), a, b) // échauffement
    for (const [s, a, b] of fs) {
      const g = f(s)
      const t0 = performance.now()
      integrer(g, a, b)
      expect(performance.now() - t0, s).toBeLessThan(50)
    }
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
