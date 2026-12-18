import { describe, expect, it } from 'vitest'
import { etudier, lire } from './moteur'
import type { Etude, Expression } from './contrat'

const f = (s: string): Expression => {
  const l = lire(s)
  if (!l.ok) throw new Error(`${s} : ${l.erreur}`)
  return l.f
}
const etude = (s: string): Etude => etudier(f(s))
const xs = (e: Etude): unknown[] => e.variations.noeuds.map((n) => n.x)
const sens = (e: Etude): string[] => e.variations.troncons.map((t) => t.sens)

function coherent(e: Etude): void {
  expect(e.variations.troncons.length).toBe(Math.max(0, e.variations.noeuds.length - 1))
}

describe('polynômes', () => {
  it('second degré x² − 4x + 3', () => {
    const e = etude('x^2-4x+3')
    expect(e.definition.tex).toBe('\\mathbb{R}')
    expect(e.definition.certain).toBe(true)
    expect(e.definition.intervalles).toEqual([{ de: '-inf', a: '+inf', deInclus: false, aInclus: false }])
    expect(e.derivee?.texte).toBe('2 * x - 4')
    expect(e.racines).toEqual({ valeurs: [1, 3], tex: ['1', '3'], complet: true })
    expect(xs(e)).toEqual(['-inf', 2, '+inf'])
    expect(sens(e)).toEqual(['descend', 'monte'])
    const [a, b, c] = e.variations.noeuds
    expect(a.droite).toBe('+inf')
    expect(b.valeur).toBe(-1)
    expect(c.gauche).toBe('+inf')
    expect(e.echecs).toEqual([])
    coherent(e)
  })

  it('x³ − 3x : racines ±√3 exactes, extremums en ±1', () => {
    const e = etude('x³-3x')
    expect(e.racines.tex).toEqual(['-\\sqrt{3}', '0', '\\sqrt{3}'])
    expect(e.racines.valeurs[2]).toBeCloseTo(Math.sqrt(3), 12)
    expect(xs(e)).toEqual(['-inf', -1, 1, '+inf'])
    expect(sens(e)).toEqual(['monte', 'descend', 'monte'])
    expect(e.variations.noeuds[1].valeur).toBe(2)
    expect(e.variations.noeuds[2].valeur).toBe(-2)
    expect(e.variations.noeuds[0].droite).toBe('-inf')
    coherent(e)
  })

  it('x³ : f\' s\'annule sans changer de signe', () => {
    const e = etude('x^3')
    expect(e.racines.valeurs).toEqual([0])
    expect(sens(e)).toEqual(['monte', 'monte'])
    coherent(e)
  })

  it('racine double (x − 1)² détectée', () => {
    const e = etude('(x-1)²')
    expect(e.racines.valeurs).toEqual([1])
    expect(e.racines.complet).toBe(true)
  })

  it('bicarré x⁴ − 5x² + 4 et extremums ±√10/2', () => {
    const e = etude('x^4-5x^2+4')
    expect(e.racines.valeurs).toEqual([-2, -1, 1, 2])
    expect(e.variations.noeuds.map((n) => n.xTex)).toEqual(['-\\infty', '-\\frac{\\sqrt{10}}{2}', '0', '\\frac{\\sqrt{10}}{2}', '+\\infty'])
    expect(e.variations.noeuds[1].valeur).toBeCloseTo(-2.25, 12)
  })

  it('fractions et radicaux : 3x² + 2,5x, x² − 2, 2x² − 3x − 1', () => {
    expect(etude('3x²+2,5x').racines.tex).toEqual(['-\\frac{5}{6}', '0'])
    expect(etude('x^2-2').racines.tex).toEqual(['-\\sqrt{2}', '\\sqrt{2}'])
    expect(etude('2x^2-3x-1').racines.tex).toEqual(['\\frac{3 - \\sqrt{17}}{4}', '\\frac{3 + \\sqrt{17}}{4}'])
  })

  it('pas de racine réelle : x² + 1', () => {
    const e = etude('x^2+1')
    expect(e.racines).toEqual({ valeurs: [], tex: [], complet: true })
  })

  it('troisième degré sans racine rationnelle : valeurs approchées', () => {
    const e = etude('2x³-3x²-12x+1')
    expect(e.racines.valeurs.length).toBe(3)
    for (const r of e.racines.valeurs) expect(Math.abs(2 * r ** 3 - 3 * r ** 2 - 12 * r + 1)).toBeLessThan(1e-9)
    expect(e.racines.tex.every((t) => t.startsWith('\\approx'))).toBe(true)
    expect(xs(e)).toEqual(['-inf', -1, 2, '+inf'])
    expect(e.variations.noeuds[1].valeur).toBe(8)
    expect(e.variations.noeuds[2].valeur).toBe(-19)
  })
})

describe('fonctions rationnelles', () => {
  it('1/x', () => {
    const e = etude('1/x')
    expect(e.definition.tex).toBe('\\mathbb{R} \\setminus \\left\\{0\\right\\}')
    expect(e.definition.intervalles).toEqual([
      { de: '-inf', a: 0, deInclus: false, aInclus: false },
      { de: 0, a: '+inf', deInclus: false, aInclus: false }
    ])
    expect(e.derivee?.tex).toBe('\\frac{-1}{ x^{2}}')
    expect(e.racines.valeurs).toEqual([])
    const [a, b, c] = e.variations.noeuds
    expect(a.droite).toBe(0)
    expect(b).toMatchObject({ x: 0, interdit: true, gauche: '-inf', droite: '+inf', valeur: 'aucune' })
    expect(c.gauche).toBe(0)
    expect(sens(e)).toEqual(['descend', 'descend'])
    expect(e.echecs).toEqual([])
  })

  it('(x² − 1)/(x − 2) : dérivée lycée, extremums 2 ± √3', () => {
    const e = etude('(x²-1)/(x-2)')
    expect(e.derivee?.texte).toBe('(x ^ 2 - 4 * x + 1) / (x - 2) ^ 2')
    expect(e.racines.valeurs).toEqual([-1, 1])
    expect(e.variations.noeuds.map((n) => n.xTex)).toEqual(['-\\infty', '2 - \\sqrt{3}', '2', '2 + \\sqrt{3}', '+\\infty'])
    expect(sens(e)).toEqual(['monte', 'descend', 'descend', 'monte'])
    const n = e.variations.noeuds
    expect(n[0].droite).toBe('-inf')
    expect(n[2]).toMatchObject({ interdit: true, gauche: '-inf', droite: '+inf' })
    expect(n[4].gauche).toBe('+inf')
    expect(n[1].valeur).toBeCloseTo(4 - 2 * Math.sqrt(3), 10)
    coherent(e)
  })

  it('homographique (2x + 1)/(x − 3) : asymptote horizontale y = 2', () => {
    const e = etude('(2x+1)/(x-3)')
    expect(e.derivee?.texte).toBe('-7 / (x - 3) ^ 2')
    expect(e.racines.tex).toEqual(['-\\frac{1}{2}'])
    expect(e.variations.noeuds[0].droite).toBe(2)
    expect(e.variations.noeuds[2].gauche).toBe(2)
  })

  it('trou : (x² − 1)/(x − 1) n\'a pas 1 pour racine, limite 2 en 1', () => {
    const e = etude('(x^2-1)/(x-1)')
    expect(e.racines.valeurs).toEqual([-1])
    const n = e.variations.noeuds.find((k) => k.x === 1)
    expect(n).toMatchObject({ interdit: true, gauche: 2, droite: 2 })
  })

  it('pôle double 1/x² : +∞ des deux côtés', () => {
    const e = etude('1/x^2')
    const n = e.variations.noeuds[1]
    expect(n).toMatchObject({ gauche: '+inf', droite: '+inf' })
    expect(sens(e)).toEqual(['monte', 'descend'])
    expect(e.derivee?.texte).toBe('-2 / x ^ 3')
  })

  it('1/(x² + 1) : définie sur ℝ, maximum en 0', () => {
    const e = etude('1/(x^2+1)')
    expect(e.definition.tex).toBe('\\mathbb{R}')
    expect(xs(e)).toEqual(['-inf', 0, '+inf'])
    expect(e.variations.noeuds[1].valeur).toBe(1)
  })
})

describe('logarithme, exponentielle, racine', () => {
  it('ln(x)', () => {
    const e = etude('ln(x)')
    expect(e.definition.tex).toBe('\\left]0 ; +\\infty\\right[')
    expect(e.definition.certain).toBe(true)
    expect(e.derivee?.tex).toBe('\\frac{1}{x}')
    expect(e.racines).toEqual({ valeurs: [1], tex: ['1'], complet: true })
    expect(e.variations.noeuds[0]).toMatchObject({ x: 0, interdit: true, gauche: 'aucune', droite: '-inf' })
    expect(e.variations.noeuds[1].gauche).toBe('+inf')
    expect(sens(e)).toEqual(['monte'])
    expect(e.echecs).toEqual([])
  })

  it('x² ln(x) : minimum en e^(−1/2), limite 0 en 0⁺', () => {
    const e = etude('x²ln(x)')
    expect(e.derivee?.texte).toBe('x * (2 * log(x) + 1)')
    expect(e.racines.valeurs).toEqual([1])
    expect(e.variations.noeuds[0].droite).toBe(0)
    expect(e.variations.noeuds[1].xTex).toBe('e^{\\frac{-1}{2}}')
    expect(e.variations.noeuds[1].valeur).toBeCloseTo(-1 / (2 * Math.E), 12)
    expect(sens(e)).toEqual(['descend', 'monte'])
  })

  it('log(x) (base 10) : dérivée exacte 1/(x ln 10)', () => {
    const e = etude('log(x)')
    expect(e.derivee?.tex).toContain('\\ln\\left(10\\right)')
    expect(e.derivee?.evaluer(1)).toBeCloseTo(1 / Math.LN10, 12)
    expect(e.racines.valeurs).toEqual([1])
  })

  it('x − ln(x) : minimum 1 en 1, sans racine', () => {
    const e = etude('x-ln(x)')
    expect(e.racines.valeurs).toEqual([])
    expect(e.variations.noeuds.map((n) => n.x)).toEqual([0, 1, '+inf'])
    expect(e.variations.noeuds[0].droite).toBe('+inf')
    expect(e.variations.noeuds[2].gauche).toBe('+inf')
  })

  it('ln(x)/x : maximum 1/e en e, limite 0 en +∞', () => {
    const e = etude('ln(x)/x')
    expect(e.derivee?.tex).toBe('\\frac{1-\\ln\\left( x\\right)}{ x^{2}}')
    expect(e.variations.noeuds[1].xTex).toBe('e')
    expect(e.variations.noeuds[0].droite).toBe('-inf')
    expect(e.variations.noeuds[2].gauche).toBe(0)
  })

  it('ln(x² − 1) : deux morceaux, racines ±√2', () => {
    const e = etude('ln(x²-1)')
    expect(e.definition.tex).toBe('\\left]-\\infty ; -1\\right[ \\cup \\left]1 ; +\\infty\\right[')
    expect(e.racines.tex).toEqual(['-\\sqrt{2}', '\\sqrt{2}'])
    const n = e.variations.noeuds
    expect(n.map((k) => k.x)).toEqual(['-inf', -1, 1, '+inf'])
    expect(n[1]).toMatchObject({ gauche: '-inf', droite: 'aucune', interdit: true })
    expect(n[2]).toMatchObject({ gauche: 'aucune', droite: '-inf', interdit: true })
    expect(sens(e)[0]).toBe('descend')
    expect(sens(e)[2]).toBe('monte')
    coherent(e)
  })

  it('exp(x) : limites 0 et +∞', () => {
    const e = etude('exp(x)')
    expect(e.derivee?.tex).toBe('e^{x}')
    expect(e.racines).toEqual({ valeurs: [], tex: [], complet: true })
    expect(e.variations.noeuds[0].droite).toBe(0)
    expect(e.variations.noeuds[1].gauche).toBe('+inf')
  })

  it('x·e^(−x) : maximum 1/e en 1', () => {
    const e = etude('xe^(-x)')
    expect(e.derivee?.texte).toBe('exp(-x) * (1 - x)')
    expect(e.racines.valeurs).toEqual([0])
    expect(xs(e)).toEqual(['-inf', 1, '+inf'])
    expect(e.variations.noeuds[1].valeur).toBeCloseTo(1 / Math.E, 14)
    expect(e.variations.noeuds[0].droite).toBe('-inf')
    expect(e.variations.noeuds[2].gauche).toBe(0)
    expect(sens(e)).toEqual(['monte', 'descend'])
    expect(e.echecs).toEqual([])
  })

  it('e^x / x', () => {
    const e = etude('e^x/x')
    expect(e.derivee?.texte).toBe('exp(x) * (x - 1) / x ^ 2')
    expect(e.variations.noeuds.map((n) => n.x)).toEqual(['-inf', 0, 1, '+inf'])
    expect(e.variations.noeuds[1]).toMatchObject({ gauche: '-inf', droite: '+inf' })
    expect(e.variations.noeuds[0].droite).toBe(0)
  })

  it('exp(1/x) : limites 0 à gauche, +∞ à droite de 0, 1 en ±∞', () => {
    const e = etude('exp(1/x)')
    const n = e.variations.noeuds
    expect(n[0].droite).toBe(1)
    expect(n[1]).toMatchObject({ gauche: 0, droite: '+inf' })
    expect(n[2].gauche).toBe(1)
  })

  it('√x : bord fermé en 0', () => {
    const e = etude('√x')
    expect(e.definition.tex).toBe('\\left[0 ; +\\infty\\right[')
    expect(e.definition.intervalles).toEqual([{ de: 0, a: '+inf', deInclus: true, aInclus: false }])
    expect(e.variations.noeuds[0]).toMatchObject({ x: 0, interdit: false, valeur: 0, gauche: 'aucune' })
    expect(e.racines.valeurs).toEqual([0])
  })

  it('√(x² − 1) : réunion de deux intervalles fermés', () => {
    const e = etude('√(x²-1)')
    expect(e.definition.tex).toBe('\\left]-\\infty ; -1\\right] \\cup \\left[1 ; +\\infty\\right[')
    expect(e.racines.valeurs).toEqual([-1, 1])
    coherent(e)
  })

  it('√(ln x) : ln x ≥ 0 ⟺ x ≥ 1', () => {
    const e = etude('√(ln(x))')
    expect(e.definition.tex).toBe('\\left[1 ; +\\infty\\right[')
    expect(e.definition.certain).toBe(true)
  })

  it('x^x : f\' = x^x (ln x + 1), minimum en 1/e', () => {
    const e = etude('x^x')
    expect(e.definition.tex).toBe('\\left]0 ; +\\infty\\right[')
    expect(e.variations.noeuds[1].xTex).toBe('e^{-1}')
    expect(e.variations.noeuds[0].droite).toBe(1)
  })
})

describe('valeur absolue', () => {
  it('|x| : nœud en 0 où f\' n\'existe pas', () => {
    const e = etude('|x|')
    expect(xs(e)).toEqual(['-inf', 0, '+inf'])
    expect(sens(e)).toEqual(['descend', 'monte'])
    expect(e.racines.valeurs).toEqual([0])
  })

  it('|x² − 1|', () => {
    const e = etude('|x^2-1|')
    expect(xs(e)).toEqual(['-inf', -1, 0, 1, '+inf'])
    expect(sens(e)).toEqual(['descend', 'monte', 'descend', 'monte'])
  })
})

describe('trigonométrie', () => {
  it('sin(x) sur [−2π ; 2π], racines kπ, incomplet', () => {
    const e = etude('sin(x)')
    expect(e.definition.tex).toBe('\\mathbb{R}')
    expect(e.racines.tex).toEqual(['-2\\pi', '-\\pi', '0', '\\pi', '2\\pi'])
    expect(e.racines.complet).toBe(false)
    expect(e.variations.noeuds[0]).toMatchObject({ xTex: '-2\\pi', interdit: false })
    expect(e.variations.noeuds.length).toBe(6)
    expect(e.echecs.some((x) => x.point === 'racines' && x.questionWolfram === 'solve sin(x) = 0')).toBe(true)
    coherent(e)
  })

  it('tan(x) : Df = ℝ \\ {π/2 + kπ}', () => {
    const e = etude('tan(x)')
    expect(e.definition.tex).toBe('\\mathbb{R} \\setminus \\left\\{\\frac{\\pi}{2} + k\\pi,\\ k \\in \\mathbb{Z}\\right\\}')
    expect(e.definition.certain).toBe(true)
    expect(e.derivee?.tex).toBe('\\frac{1}{\\cos^{2}\\left( x\\right)}')
    const interdits = e.variations.noeuds.filter((n) => n.interdit)
    expect(interdits.map((n) => n.xTex)).toEqual(['-\\frac{3\\pi}{2}', '-\\frac{\\pi}{2}', '\\frac{\\pi}{2}', '\\frac{3\\pi}{2}'])
    expect(interdits[2]).toMatchObject({ gauche: '+inf', droite: '-inf' })
    expect(sens(e).every((s) => s === 'monte')).toBe(true)
  })

  it('cos(2x) : racines π/4 + kπ/2', () => {
    const e = etude('cos(2x)')
    expect(e.racines.tex).toContain('\\frac{\\pi}{4}')
    expect(e.derivee?.texte).toBe('-2 * sin(2 * x)')
  })

  it('sin(x)/x : limite 1 en 0', () => {
    const e = etude('sin(x)/x')
    const n = e.variations.noeuds.find((k) => k.x === 0)
    expect(n).toMatchObject({ interdit: true, gauche: 1, droite: 1 })
  })
})

describe('incertitudes → echecs pour Wolfram', () => {
  it('x − cos(x) : racine numérique reconnue ou approchée', () => {
    const e = etude('x-cos(x)')
    expect(e.racines.valeurs.length).toBe(1)
    expect(e.racines.valeurs[0]).toBeCloseTo(0.739085133215161, 12)
    expect(e.racines.tex[0]).toMatch(/^\\approx 0\{,\}739085/)
  })

  it('règle e^u = c ⟺ u = ln c : √(e^x − 2) définie sur [ln 2 ; +∞[', () => {
    const e = etude('√(e^x-2)')
    expect(e.definition.tex).toBe('\\left[\\ln\\left(2\\right) ; +\\infty\\right[')
    expect(e.racines.tex).toEqual(['\\ln\\left(2\\right)'])
    expect(etude('1/(e^x-1)').definition).toMatchObject({ tex: '\\mathbb{R} \\setminus \\left\\{0\\right\\}', certain: true })
    expect(etude('ln(x)-1').racines.tex).toEqual(['e'])
  })

  it('domaine seulement numérique : ln(x − e^(−x)) → certain:false, question en anglais', () => {
    const e = etude('ln(x-e^(-x))')
    expect(e.definition.certain).toBe(false)
    expect(e.definition.intervalles[0].de as number).toBeCloseTo(0.5671432904097838, 12)
    expect(e.definition.tex).toBe('\\left]\\approx 0{,}567143 ; +\\infty\\right[')
    const ech = e.echecs.find((x) => x.point === 'definition')
    expect(ech?.questionWolfram).toBe('domain of log(x - exp(-x))')
  })

  it('1/sin(x) : Df = ℝ \\ {kπ}, bords de fenêtre exclus', () => {
    const e = etude('1/sin(x)')
    expect(e.definition.tex).toBe('\\mathbb{R} \\setminus \\left\\{k\\pi,\\ k \\in \\mathbb{Z}\\right\\}')
    expect(e.variations.noeuds[0]).toMatchObject({ xTex: '-2\\pi', interdit: true, droite: '+inf' })
    coherent(e)
  })

  it('x/|x| : dérivée nulle, pas d\'échec inutile', () => {
    const e = etude('x/|x|')
    expect(e.derivee?.texte).toBe('0')
    expect(e.variations.noeuds[1]).toMatchObject({ gauche: -1, droite: 1 })
    expect(e.echecs).toEqual([])
  })

  it('chaque échec a une raison française et une question anglaise', () => {
    for (const s of ['sin(x)', 'tan(x)', 'x-cos(x)', '√(e^x-2)']) {
      for (const c of etude(s).echecs) {
        expect(c.raison.length).toBeGreaterThan(5)
        expect(c.questionWolfram).toMatch(/^(domain|derivative|solve|limit|monotonicity|integrate) /)
        expect(c.questionWolfram.length).toBeLessThanOrEqual(300)
      }
    }
  })

  it('fonction constante', () => {
    const e = etude('5')
    expect(e.derivee?.texte).toBe('0')
    expect(e.racines.valeurs).toEqual([])
    coherent(e)
  })

  it('Expression construite hors de lire (texte mathjs)', () => {
    const e = etudier({ texte: 'x ^ 2 - 1', tex: '', evaluer: (x) => x * x - 1 })
    expect(e.racines.valeurs).toEqual([-1, 1])
  })

  it('Expression illisible : tout part en échec, sans exception', () => {
    const e = etudier({ texte: 'foo(x', tex: '', evaluer: () => NaN })
    expect(e.echecs.length).toBeGreaterThan(0)
    expect(e.variations.noeuds).toEqual([])
  })
})

describe('tableau de variations toujours cohérent', () => {
  it.each([
    'x^2', 'x^3-3x', '1/x', '(x²-1)/(x-2)', 'ln(x)', 'x²ln(x)', 'exp(x)', 'xe^(-x)', '√x', '√(x²-1)', 'sin(x)',
    'tan(x)', '|x|', 'x-ln(x)', 'e^x/x', 'ln(x)/x', '1/(x²+1)', 'ln(x²-1)', 'cos(2x)', 'x+1/x', '(x-1)e^x',
    'x²e^(-x)', 'ln(1+x²)', '1/ln(x)', 'x√x', '(1+1/x)^x'
  ])('%s', (s) => {
    const e = etude(s)
    coherent(e)
    for (const n of e.variations.noeuds) expect(n.xTex.length).toBeGreaterThan(0)
  })
})
