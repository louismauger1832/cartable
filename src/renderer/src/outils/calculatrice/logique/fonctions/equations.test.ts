import { describe, expect, it } from 'vitest'
import { comparer, lire } from './moteur'
import type { Comparaison, Expression, Relation } from './contrat'

const f = (s: string): Expression => {
  const l = lire(s)
  if (!l.ok) throw new Error(`${s} : ${l.erreur}`)
  return l.f
}
const cmp = (a: string, rel: Relation, b: string, c?: string): Comparaison =>
  comparer(c ? [f(a), f(b), f(c)] : [f(a), f(b)], rel)
const xs = (r: Comparaison): number[] => r.egalites.points.map((p) => p.x)

describe('équations à deux membres', () => {
  it('x² = 2x + 1 : 1 ± √2 exacts', () => {
    const r = cmp('x^2', '=', '2x+1')
    expect(r.egalites.points.map((p) => p.xTex)).toEqual(['1 - \\sqrt{2}', '1 + \\sqrt{2}'])
    expect(r.egalites.points[1].x).toBeCloseTo(1 + Math.SQRT2, 12)
    expect(r.egalites.points[1].y).toBeCloseTo((1 + Math.SQRT2) ** 2, 10)
    expect(r.tex).toBe('S = \\left\\{1 - \\sqrt{2} ; 1 + \\sqrt{2}\\right\\}')
    expect(r).toMatchObject({ relation: '=', intervalles: [], certain: true, echecs: [] })
    expect(r.egalites.complet).toBe(true)
  })

  it('x² = x + 2 : −1 et 2, ordonnées 1 et 4', () => {
    const r = cmp('x^2', '=', 'x+2')
    expect(r.egalites.points).toEqual([
      { x: -1, xTex: '-1', y: 1 },
      { x: 2, xTex: '2', y: 4 }
    ])
    expect(r.tex).toBe('S = \\left\\{-1 ; 2\\right\\}')
  })

  it('ln x = 1 : e', () => {
    const r = cmp('ln(x)', '=', '1')
    expect(r.egalites.points.map((p) => p.xTex)).toEqual(['e'])
    expect(r.egalites.points[0].y).toBe(1)
    expect(r.certain).toBe(true)
  })

  it('eˣ = x + 2 : deux solutions approchées, certain:false, question Wolfram', () => {
    const r = cmp('e^x', '=', 'x+2')
    expect(r.egalites.points.length).toBe(2)
    expect(r.egalites.points[0].x).toBeCloseTo(-1.8414056604369606, 10)
    expect(r.egalites.points[1].x).toBeCloseTo(1.1461932206205825, 10)
    expect(r.egalites.points.every((p) => p.xTex.startsWith('\\approx '))).toBe(true)
    expect(r.certain).toBe(false)
    expect(r.echecs[0]).toMatchObject({ point: 'equation', questionWolfram: 'solve exp(x) = x + 2 for x' })
  })

  it('sin x = cos x : π/4 + kπ sur la fenêtre, incertain (trigonométrie)', () => {
    const r = cmp('sin(x)', '=', 'cos(x)')
    expect(r.egalites.points.map((p) => p.xTex)).toEqual(['-\\frac{7\\pi}{4}', '-\\frac{3\\pi}{4}', '\\frac{\\pi}{4}', '\\frac{5\\pi}{4}'])
    expect(r.egalites.complet).toBe(false)
    expect(r.certain).toBe(false)
    expect(r.echecs.some((e) => /trigonométrique/.test(e.raison))).toBe(true)
  })

  it('1/x = x : ±1, 0 exclu du domaine commun', () => {
    const r = cmp('1/x', '=', 'x')
    expect(xs(r)).toEqual([-1, 1])
    expect(r.certain).toBe(true)
  })

  it('aucune solution : x² + 1 = 0', () => {
    const r = cmp('x^2+1', '=', '0')
    expect(r.egalites.points).toEqual([])
    expect(r.tex).toBe('S = \\emptyset')
  })

  it('solution hors du domaine commun écartée : √x = −x n\'a que 0', () => {
    expect(xs(cmp('√x', '=', '-x'))).toEqual([0])
    expect(xs(cmp('ln(x)', '=', 'ln(-x)'))).toEqual([])
  })
})

describe('trois membres', () => {
  it('x² = x = x³ : 0 et 1', () => {
    const r = cmp('x^2', '=', 'x', 'x^3')
    expect(r.egalites.points).toEqual([
      { x: 0, xTex: '0', y: 0 },
      { x: 1, xTex: '1', y: 1 }
    ])
    expect(r.tex).toBe('S = \\left\\{0 ; 1\\right\\}')
  })

  it('f ≡ g : il reste f = h', () => {
    expect(xs(cmp('x^2', '=', 'x*x', '4'))).toEqual([-2, 2])
  })

  it('inéquation à trois membres : refus lisible, sans exception', () => {
    const r = comparer([f('x'), f('x^2'), f('x^3')], '<')
    expect(r.certain).toBe(false)
    expect(r.echecs[0].raison).toMatch(/exactement deux fonctions/)
    expect(r.egalites.points).toEqual([])
  })

  it('nombre de membres invalide : refus sans exception', () => {
    expect(comparer([f('x')], '=').certain).toBe(false)
    expect(comparer([f('x')], '=').echecs[0].raison).toMatch(/au moins deux/)
    expect(comparer([], '=').echecs.length).toBe(1)
    expect(comparer(null as unknown as Expression[], '=').certain).toBe(false)
  })
})

describe('quatre membres et plus (J5c)', () => {
  const cmpN = (rel: Relation, ...s: string[]): Comparaison => comparer(s.map(f), rel)

  it('x = x² = x³ = x⁴ : 0 et 1', () => {
    const r = cmpN('=', 'x', 'x^2', 'x^3', 'x^4')
    expect(r.egalites.points).toEqual([
      { x: 0, xTex: '0', y: 0 },
      { x: 1, xTex: '1', y: 1 }
    ])
    expect(r.tex).toBe('S = \\left\\{0 ; 1\\right\\}')
    expect(r.certain).toBe(true)
  })

  it('x² = 4 = |2x| = x + 2 : seul 2 convient à tous', () => {
    expect(xs(cmpN('=', 'x^2', '4', '|2x|', 'x+2'))).toEqual([2])
  })

  it('un membre en trop exclut tout : x² = x = x³ = x + 5 → ∅', () => {
    const r = cmpN('=', 'x^2', 'x', 'x^3', 'x+5')
    expect(r.egalites.points).toEqual([])
    expect(r.tex).toBe('S = \\emptyset')
  })

  it('f₀ ≡ f₁ ≡ f₂ : on passe au quatrième membre', () => {
    expect(xs(cmpN('=', 'x^2', 'x*x', 'x^2', '9'))).toEqual([-3, 3])
  })

  it('quatre membres identiques : S = domaine commun', () => {
    const r = cmpN('=', 'ln(x)', 'ln(x)', 'ln(x)', 'ln(x)')
    expect(r.tex).toBe('S = \\left]0 ; +\\infty\\right[')
  })

  it('domaine commun : 1/x exclut 0 de x = x² = x³ = 1/x… (ici x³ = x : −1, 0, 1, mais 1/x)', () => {
    expect(xs(cmpN('=', 'x^3', 'x', '1/x', 'x^5'))).toEqual([-1, 1])
  })

  it('cinq membres approchés : eˣ = x + 2 = exp(x) = e^x = x + 2', () => {
    const r = cmpN('=', 'e^x', 'x+2', 'exp(x)', 'e^x', 'x+2')
    expect(r.egalites.points.length).toBe(2)
    expect(r.certain).toBe(false)
    expect(r.echecs[0].questionWolfram).toBe(
      'solve exp(x) = x + 2 and x + 2 = exp(x) and exp(x) = exp(x) and exp(x) = x + 2 for x'
    )
  })

  it('inéquation à quatre membres : refus lisible', () => {
    const r = cmpN('<=', 'x', 'x^2', 'x^3', 'x^4')
    expect(r.certain).toBe(false)
    expect(r.echecs[0].raison).toMatch(/exactement deux fonctions/)
  })
})

describe('inéquations', () => {
  it('x² < x + 2 : ]−1 ; 2[', () => {
    const r = cmp('x^2', '<', 'x+2')
    expect(r.intervalles).toEqual([{ de: -1, a: 2, deInclus: false, aInclus: false }])
    expect(r.tex).toBe('S = \\left]-1 ; 2\\right[')
    expect(xs(r)).toEqual([-1, 2])
    expect(r.certain).toBe(true)
  })

  it('x² ≤ x + 2 : [−1 ; 2] ; x² > x + 2 : deux morceaux', () => {
    expect(cmp('x^2', '<=', 'x+2').tex).toBe('S = \\left[-1 ; 2\\right]')
    expect(cmp('x^2', '>', 'x+2').tex).toBe('S = \\left]-\\infty ; -1\\right[ \\cup \\left]2 ; +\\infty\\right[')
    expect(cmp('x^2', '>=', 'x+2').intervalles).toEqual([
      { de: '-inf', a: -1, deInclus: false, aInclus: true },
      { de: 2, a: '+inf', deInclus: true, aInclus: false }
    ])
  })

  it('1/x ≥ x : ]−∞ ; −1] ∪ ]0 ; 1]', () => {
    const r = cmp('1/x', '>=', 'x')
    expect(r.tex).toBe('S = \\left]-\\infty ; -1\\right] \\cup \\left]0 ; 1\\right]')
  })

  it('ln x ≤ 0 : ]0 ; 1]', () => {
    const r = cmp('ln(x)', '<=', '0')
    expect(r.intervalles).toEqual([{ de: 0, a: 1, deInclus: false, aInclus: true }])
    expect(r.tex).toBe('S = \\left]0 ; 1\\right]')
  })

  it('√x ≥ 0 : bord fermé inclus ; √x > 0 : exclu', () => {
    expect(cmp('√x', '>=', '0').tex).toBe('S = \\left[0 ; +\\infty\\right[')
    expect(cmp('√x', '>', '0').tex).toBe('S = \\left]0 ; +\\infty\\right[')
  })

  it('toujours vraie / jamais vraie', () => {
    expect(cmp('x^2+1', '>', '0').tex).toBe('S = \\mathbb{R}')
    expect(cmp('x^2+1', '<', '0').tex).toBe('S = \\emptyset')
    expect(cmp('1/x^2', '>', '0').tex).toBe('S = \\mathbb{R} \\setminus \\left\\{0\\right\\}')
  })

  it('question Wolfram d\'une inéquation incertaine', () => {
    const r = cmp('e^x', '<', 'x+2')
    expect(r.certain).toBe(false)
    expect(r.echecs[0].questionWolfram).toBe('solve exp(x) < x + 2 for x')
    expect(r.intervalles.length).toBe(1)
    expect(r.intervalles[0].de as number).toBeCloseTo(-1.8414056604369606, 10)
  })
})

describe('inéquations : bornes et trous', () => {
  it('(x − 1)² > 0 : ℝ privé de 1 ; ≥ 0 : ℝ', () => {
    expect(cmp('(x-1)^2', '>', '0').tex).toBe('S = \\mathbb{R} \\setminus \\left\\{1\\right\\}')
    expect(cmp('(x-1)^2', '>=', '0').tex).toBe('S = \\mathbb{R}')
  })

  it('√x < 1 : [0 ; 1[ (bord du domaine inclus, égalité exclue)', () => {
    const r = cmp('√x', '<', '1')
    expect(r.intervalles).toEqual([{ de: 0, a: 1, deInclus: true, aInclus: false }])
    expect(r.tex).toBe('S = \\left[0 ; 1\\right[')
    // v2 : zéro trouvé par Brent puis reconnu exactement (1) → certain
    expect(r.certain).toBe(true)
    expect(r.echecs).toEqual([])
  })

  it('√x = 2 : {4}, certain (zéro numérique reconnu)', () => {
    const r = cmp('√x', '=', '2')
    expect(r.egalites.points).toEqual([{ x: 4, xTex: '4', y: 2 }])
    expect(r.tex).toBe('S = \\left\\{4\\right\\}')
    expect(r.certain).toBe(true)
  })

  it('sin x > 0 : ne commence pas par [−2π (bord de fenêtre ≈ 0)', () => {
    const r = cmp('sin(x)', '>', '0')
    expect(r.tex.startsWith('S = \\left[')).toBe(false)
    expect(r.intervalles[0]).toMatchObject({ deInclus: false })
    expect(r.intervalles[0].de as number).toBeCloseTo(-2 * Math.PI, 12)
    expect(r.intervalles.length).toBe(2)
    expect(r.certain).toBe(false)
    const s = cmp('sin(x)', '>=', '0')
    expect(s.intervalles[0]).toMatchObject({ deInclus: true })
  })

  it('1/x < 0 : ]−∞ ; 0[ (valeur interdite jamais incluse)', () => {
    expect(cmp('1/x', '<', '0').tex).toBe('S = \\left]-\\infty ; 0\\right[')
    expect(cmp('1/x', '<=', '0').tex).toBe('S = \\left]-\\infty ; 0\\right[')
  })

  it('1/x ≥ x : intervalles du contrat', () => {
    expect(cmp('1/x', '>=', 'x').intervalles).toEqual([
      { de: '-inf', a: -1, deInclus: false, aInclus: true },
      { de: 0, a: 1, deInclus: false, aInclus: true }
    ])
  })
})

describe('trois membres approchés', () => {
  it('eˣ = x + 2 = eˣ : points approchés retenus (tolérance relative)', () => {
    const r = cmp('e^x', '=', 'x+2', 'exp(x)')
    expect(r.egalites.points.length).toBe(2)
    expect(r.certain).toBe(false)
    expect(r.echecs[0].questionWolfram).toBe('solve exp(x) = x + 2 and x + 2 = exp(x) for x')
  })
})

describe('membres identiques', () => {
  it('f = f → S = domaine', () => {
    const r = cmp('ln(x)', '=', 'ln(x)')
    expect(r.certain).toBe(true)
    expect(r.echecs).toEqual([])
    expect(r.tex).toBe('S = \\left]0 ; +\\infty\\right[')
    expect(r.intervalles).toEqual([{ de: 0, a: '+inf', deInclus: false, aInclus: false }])
    expect(r.egalites.complet).toBe(false)
  })

  it('x(x+1) = x² + x (rationnel) : S = ℝ ; < : ∅ ; ≥ : ℝ', () => {
    expect(cmp('x(x+1)', '=', 'x^2+x').tex).toBe('S = \\mathbb{R}')
    expect(cmp('x(x+1)', '=', 'x^2+x').certain).toBe(true)
    expect(cmp('x(x+1)', '<', 'x^2+x').tex).toBe('S = \\emptyset')
    expect(cmp('x(x+1)', '>=', 'x^2+x').tex).toBe('S = \\mathbb{R}')
  })
})

describe('robustesse', () => {
  it('Expression illisible : échec, pas d\'exception', () => {
    const r = comparer([{ texte: 'foo(', tex: '', evaluer: () => NaN }, f('x')], '=')
    expect(r.certain).toBe(false)
    expect(r.echecs[0].point).toBe('equation')
  })

  it('chaque échec : raison française, question anglaise', () => {
    for (const r of [cmp('e^x', '=', 'x+2'), cmp('sin(x)', '<', 'cos(x)'), cmp('x', '=', 'x^2', 'x^3')])
      for (const e of r.echecs) {
        expect(e.point).toBe('equation')
        expect(e.questionWolfram).toMatch(/^solve .+ for x$/)
      }
  })
})
