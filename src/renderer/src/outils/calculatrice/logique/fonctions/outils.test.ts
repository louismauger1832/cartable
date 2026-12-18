import { describe, expect, it } from 'vitest'
import { etudier, lire } from './moteur'
import type { Expression } from './contrat'
import { brent, fraction, reconnaitre } from './numerique'
import { racinesPolynome, racinesNumeriques } from './polynome'
import { limite } from './limites'
import { approxTex, nombreTex } from './ecriture'

const f = (s: string): Expression => {
  const l = lire(s)
  if (!l.ok) throw new Error(`${s} : ${l.erreur}`)
  return l.f
}

describe('dérivée exacte = dérivée numérique', () => {
  const cas: [string, number[]][] = [
    ['x^3-3x+1', [-2, 0.5, 3]],
    ['(x²-1)/(x-2)', [-1, 0, 3.5]],
    ['x²ln(x)', [0.3, 1, 4]],
    ['xe^(-x)', [-1, 0, 2]],
    ['√(x²+1)', [-2, 0, 1]],
    ['sin(x)cos(x)', [0.3, 1, 2]],
    ['tan(x)', [0.2, 1]],
    ['ln(x)/x', [0.5, 2, 7]],
    ['e^x/x', [-2, 0.5, 3]],
    ['|x-1|', [0, 2]],
    ['log(x)', [0.5, 10]],
    ['2^x', [-1, 0, 3]],
    ['x^x', [0.5, 2]],
    ['arctan(x)', [-1, 0, 2]],
    ['arcsin(x)', [-0.5, 0.3]],
    ['∛x', [-8, 1, 27]],
    ['1/(x-1)^2', [0, 2, 3]],
    ['(2x+1)/(x²+x+1)', [-3, 0, 1]],
    ['x+1/x', [-2, 0.5]],
    ['sin(1/x)', [0.5, 2]],
    ['5', [0, 1]],
    ['e^(-x²)', [-1, 0.5]]
  ]
  it.each(cas)('%s', (s, points) => {
    const g = f(s)
    const e = etudier(g)
    expect(e.derivee).not.toBeNull()
    for (const x of points) {
      const h = 1e-5 * Math.max(1, Math.abs(x))
      const num = (g.evaluer(x + h) - g.evaluer(x - h)) / (2 * h)
      expect(e.derivee!.evaluer(x)).toBeCloseTo(num, 5)
    }
  })

  it('formes lycée', () => {
    expect(etudier(f('2^x')).derivee?.tex).toBe('{2}^{x}\\cdot\\ln\\left(2\\right)')
    expect(etudier(f('e^(-x²)')).derivee?.tex).toBe('-2 x\\cdot e^{- x^{2}}')
    expect(etudier(f('1/ln(x)')).derivee?.texte).toBe('-1 / (x * log(x) ^ 2)')
    expect(etudier(f('sin(x)/x')).derivee?.texte).toBe('(cos(x) * x - sin(x)) / x ^ 2')
    expect(etudier(f('x+1/x')).derivee?.texte).toBe('(x ^ 2 - 1) / x ^ 2')
    expect(etudier(f('1/x^3')).derivee?.texte).toBe('-3 / x ^ 4')
    expect(etudier(f('(x-1)e^x')).derivee?.tex).not.toContain('\\cdote')
  })
})

describe('limites délicates', () => {
  it('1/ln(x) : 0 en 0⁺ et en +∞ (convergence lente)', () => {
    const e = etudier(f('1/ln(x)'))
    const n = e.variations.noeuds
    expect(n[0].droite).toBe(0)
    expect(n[1]).toMatchObject({ gauche: '-inf', droite: '+inf' })
    expect(n[2].gauche).toBe(0)
    expect(e.echecs.filter((x) => x.point === 'limites')).toEqual([])
  })

  it('(1 + 1/x)^x → e en +∞', () => {
    const e = etudier(f('(1+1/x)^x'))
    const der = e.variations.noeuds[e.variations.noeuds.length - 1]
    expect(der.gauche as number).toBeCloseTo(Math.E, 7)
  })

  it('x^x → 1 en 0⁺, x ln x → 0, e^(-1/x) → 0', () => {
    const ctx = (s: string) => ({ f: f(s).evaluer, fraction: null, trigo: false })
    expect(limite(ctx('x^x'), 0, 'droite').valeur).toBe(1)
    expect(limite(ctx('x ln(x)'), 0, 'droite').valeur).toBe(0)
    expect(limite(ctx('e^(-1/x)'), 0, 'droite').valeur).toBe(0)
    expect(limite(ctx('ln(x)'), 0, 'droite').valeur).toBe('-inf')
    expect(limite(ctx('x-ln(x)'), Infinity, 'gauche').valeur).toBe('+inf')
    expect(limite(ctx('ln(x)/x'), Infinity, 'gauche').valeur).toBe(0)
    expect(limite(ctx('e^x'), -Infinity, 'droite').valeur).toBe(0)
    expect(limite(ctx('x³e^x'), -Infinity, 'droite').valeur).toBe(0)
    expect(limite(ctx('e^x/x^5'), Infinity, 'gauche').valeur).toBe('+inf')
  })

  it('oscillation : sin(x) en +∞ n\'a pas de limite, sin(x)/x tend vers 0', () => {
    const s = { f: f('sin(x)').evaluer, fraction: null, trigo: true }
    expect(limite(s, Infinity, 'gauche')).toEqual({ valeur: 'aucune', sure: true })
    const t = { f: f('sin(x)/x').evaluer, fraction: null, trigo: true }
    expect(limite(t, Infinity, 'gauche').valeur).toBe(0)
  })
})

describe('outils numériques', () => {
  it('Brent', () => {
    expect(brent((x) => x * x - 2, 0, 2)).toBeCloseTo(Math.SQRT2, 15)
    expect(brent(Math.cos, 0, 3)).toBeCloseTo(Math.PI / 2, 15)
    expect(brent((x) => x * x + 1, -1, 2)).toBeNaN()
  })

  it('fractions continues', () => {
    expect(fraction(0.75)).toEqual([3, 4])
    expect(fraction(-1 / 3)).toEqual([-1, 3])
    expect(fraction(Math.PI, 100)).toBeNull()
  })

  it('reconnaissance des valeurs exactes', () => {
    expect(reconnaitre(2)).toBe('2')
    expect(reconnaitre(-2.5)).toBe('-\\frac{5}{2}')
    expect(reconnaitre(Math.SQRT2)).toBe('\\sqrt{2}')
    expect(reconnaitre((1 + Math.sqrt(5)) / 2)).toBe('\\frac{1 + \\sqrt{5}}{2}')
    expect(reconnaitre(-Math.sqrt(3) / 3)).toBe('-\\frac{\\sqrt{3}}{3}')
    expect(reconnaitre(Math.PI / 2)).toBe('\\frac{\\pi}{2}')
    expect(reconnaitre(-3 * Math.PI / 4)).toBe('-\\frac{3\\pi}{4}')
    expect(reconnaitre(Math.LN2)).toBe('\\ln\\left(2\\right)')
    expect(reconnaitre(Math.E)).toBe('e')
    expect(reconnaitre(Math.exp(-0.5))).toBe('e^{\\frac{-1}{2}}')
    expect(reconnaitre(0.7390851332151607)).toBeNull()
  })

  it('écriture des nombres à la française', () => {
    expect(nombreTex(2.5)).toBe('2{,}5')
    expect(nombreTex(-3)).toBe('-3')
    expect(approxTex(0.7390851332151607)).toBe('\\approx 0{,}739085')
  })

  it('polynômes : racines rationnelles, multiples, irrationnelles', () => {
    const r = racinesPolynome([-6, 11, -6, 1]) // (x-1)(x-2)(x-3)
    expect(r.racines.map((x) => x.tex)).toEqual(['1', '2', '3'])
    expect(r.toutesExactes).toBe(true)
    const d = racinesPolynome([1, -2, 1]) // (x-1)²
    expect(d.racines).toEqual([{ valeur: 1, tex: '1', exacte: true, multiplicite: 2 }])
    const q = racinesPolynome([-1, 0, 2]) // 2x² - 1
    expect(q.racines.map((x) => x.tex)).toEqual(['-\\frac{\\sqrt{2}}{2}', '\\frac{\\sqrt{2}}{2}'])
    const c = racinesPolynome([-2, 0, 0, 1]) // x³ - 2
    expect(c.racines.length).toBe(1)
    expect(c.racines[0].valeur).toBeCloseTo(Math.cbrt(2), 12)
    expect(c.toutesExactes).toBe(false)
    const z = racinesPolynome([0, 0, 1, 1]) // x²(x+1)
    expect(z.racines.map((x) => [x.valeur, x.multiplicite])).toEqual([[-1, 1], [0, 2]])
  })

  it('polynômes : racine double irrationnelle trouvée numériquement', () => {
    // (x² - 2)² = x⁴ - 4x² + 4
    const r = racinesNumeriques([4, 0, -4, 0, 1])
    expect(r.map((x) => x.valeur)).toHaveLength(2)
    expect(r[1].valeur).toBeCloseTo(Math.SQRT2, 6)
    expect(r[1].multiplicite).toBeGreaterThanOrEqual(2)
  })
})
