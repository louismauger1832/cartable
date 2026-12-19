import { describe, expect, it } from 'vitest'
import type { Definition, EtudeSuite, Suite } from './contrat'
import { etudierSuite, lireSuite, toile } from './moteur'

const lire = (d: Definition): Suite => {
  const l = lireSuite(d)
  if (!l.ok) throw new Error(`${d.expression} : ${l.erreur}`)
  return l.s
}
const expl = (expression: string, n0 = 0): Suite => lire({ type: 'explicite', expression, n0 })
const rec = (expression: string, premier: string, n0 = 0): Suite => lire({ type: 'recurrente', expression, premier, n0 })
const etude = (s: Suite, nombre = 10): EtudeSuite => etudierSuite(s, nombre)
const points = (e: EtudeSuite): string[] => e.echecs.map((x) => x.point)

describe('lecture', () => {
  it('explicite : n, préfixe uₙ =, ⁿ, LaTeX', () => {
    const s = expl('3n + 2')
    expect(s.type).toBe('explicite')
    expect(s.tex).toBe('u_n = 3 n+2')
    expect(s.f).toBeNull()
    expect([0, 1, 2].map((n) => s.terme(n))).toEqual([2, 5, 8])
    expect(expl('uₙ = 5·0,5ⁿ').terme(2)).toBe(1.25)
    expect(expl('u_n = 2^n').terme(10)).toBe(1024)
    expect(expl('u(n)=n²').terme(3)).toBe(9)
  })

  it('récurrente : u, uₙ, u_n, u(n), un collé, préfixe uₙ₊₁ =, premier u0 =', () => {
    for (const e of ['0,5u + 3', '0,5uₙ+3', '0,5 u_n + 3', '0,5u_{n}+3', '0,5u(n)+3', '0,5un+3', 'uₙ₊₁ = 0,5uₙ + 3', 'u_{n+1}=0,5u_n+3']) {
      const s = rec(e, '1')
      expect(s.terme(1), e).toBe(3.5)
    }
    const s = rec('0,5u+3', 'u0 = 1')
    expect(s.tex).toBe('u_{n+1} = 0{,}5 u_n+3 ; u_{0} = 1')
    expect(rec('u²', '2').tex).toBe('u_{n+1} = u_n^{2} ; u_{0} = 2')
    expect(s.f?.(2)).toBe(4)
    expect(rec('u+n', '0').f).toBeNull()
    expect(rec('sqrt(u+2)', '√2', 3).terme(3)).toBeCloseTo(Math.SQRT2, 15)
  })

  it('terme : NaN hors rang, rang non entier, avant n0', () => {
    const s = rec('2u', '1', 2)
    expect(s.terme(2)).toBe(1)
    expect(s.terme(4)).toBe(4)
    expect(s.terme(1)).toBeNaN()
    expect(s.terme(2.5)).toBeNaN()
    expect(expl('1/n').terme(0)).toBeNaN()
    expect(expl('n', 3).terme(2)).toBeNaN()
  })

  it('saisies invalides : message, champ, position', () => {
    const cas: [Definition, string, number | undefined, RegExp][] = [
      [{ type: 'explicite', expression: '', n0: 0 }, 'expression', 0, /Écris uₙ en fonction de n/],
      [{ type: 'explicite', expression: '3x+1', n0: 0 }, 'expression', 1, /« x » inconnu : la variable s'écrit n/],
      [{ type: 'explicite', expression: '2u', n0: 0 }, 'expression', 1, /« u » inconnu/],
      [{ type: 'explicite', expression: '3n+', n0: 0 }, 'expression', 2, /incomplète/],
      [{ type: 'explicite', expression: '(n+1', n0: 0 }, 'expression', 0, /Parenthèse non refermée/],
      [{ type: 'explicite', expression: 'n = 2', n0: 0 }, 'expression', 2, /Pas de « = »/],
      [{ type: 'recurrente', expression: '2x', premier: '1', n0: 0 }, 'expression', 1, /« x » inconnu : écris u pour uₙ/],
      [{ type: 'recurrente', expression: '2u', premier: 'n', n0: 0 }, 'premier', 0, /« n » inconnu : le premier terme est un nombre/],
      [{ type: 'recurrente', expression: '2u', premier: '', n0: 0 }, 'premier', 0, /Écris le premier terme/],
      [{ type: 'recurrente', expression: '2u', premier: '1/0', n0: 0 }, 'premier', undefined, /n'existe pas/],
      [{ type: 'recurrente', expression: '2u', premier: '1', n0: -1 }, 'premier', undefined, /entier/],
      [{ type: 'explicite', expression: 'n', n0: 1.5 }, 'expression', undefined, /entier/]
    ]
    for (const [d, champ, position, re] of cas) {
      const l = lireSuite(d)
      expect(l.ok, JSON.stringify(d)).toBe(false)
      if (l.ok) continue
      expect(l.champ, JSON.stringify(d)).toBe(champ)
      expect(l.position, JSON.stringify(d)).toBe(position)
      expect(l.erreur, JSON.stringify(d)).toMatch(re)
    }
  })

  it('jamais d\'exception, même sur une définition mal formée', () => {
    expect(lireSuite(null as unknown as Definition).ok).toBe(false)
    expect(lireSuite({ type: 'recurrente', expression: '2u' } as unknown as Definition).ok).toBe(false)
    expect(lireSuite({ type: 'autre' } as unknown as Definition).ok).toBe(false)
  })
})

describe('suites explicites', () => {
  it('uₙ = 3n + 2 : arithmétique de raison 3, croissante, +∞', () => {
    const e = etude(expl('3n + 2'))
    expect(e.termes.slice(0, 3)).toEqual([
      { n: 0, valeur: 2 },
      { n: 1, valeur: 5 },
      { n: 2, valeur: 8 }
    ])
    expect(e.termes).toHaveLength(10)
    expect(e.nature).toEqual({ type: 'arithmetique', raison: 3, raisonTex: '3' })
    expect(e.sens).toEqual({ valeur: 'croissante', aPartirDe: 0, certain: true })
    expect(e.limite).toEqual({ valeur: '+inf', tex: '+\\infty', certain: true })
    expect(e.pointsFixes).toEqual({ valeurs: [], tex: [] })
    expect(e.echecs).toEqual([])
  })

  it('uₙ = 5·0,5ⁿ : géométrique de raison 1/2, décroissante, 0', () => {
    const e = etude(expl('5·0,5ⁿ'))
    expect(e.nature).toEqual({ type: 'geometrique', raison: 0.5, raisonTex: '\\frac{1}{2}' })
    expect(e.sens).toEqual({ valeur: 'decroissante', aPartirDe: 0, certain: true })
    expect(e.limite).toEqual({ valeur: 0, tex: '0', certain: true })
    expect(e.echecs).toEqual([])
  })

  it('autres formes géométriques : 3·2^(n+1), e^(−n), 2ⁿ/3ⁿ', () => {
    expect(etude(expl('3·2^(n+1)')).nature).toEqual({ type: 'geometrique', raison: 2, raisonTex: '2' })
    const e = etude(expl('e^(-n)'))
    expect(e.nature).toMatchObject({ type: 'geometrique', raisonTex: 'e^{-1}' })
    expect(e.limite.valeur).toBe(0)
    expect(etude(expl('2^n/3^n')).nature).toEqual({ type: 'geometrique', raison: 2 / 3, raisonTex: '\\frac{2}{3}' })
  })

  it('uₙ = (−1)ⁿ : non monotone, pas de limite', () => {
    const e = etude(expl('(-1)^n'))
    expect(e.termes.slice(0, 4).map((t) => t.valeur)).toEqual([1, -1, 1, -1])
    expect(e.nature).toEqual({ type: 'geometrique', raison: -1, raisonTex: '-1' })
    expect(e.sens).toEqual({ valeur: 'non monotone', aPartirDe: 0, certain: true })
    expect(e.limite).toEqual({ valeur: 'aucune', tex: '\\text{pas de limite}', certain: true })
  })

  it('uₙ = 1/n à partir de 1 : décroissante, limite 0', () => {
    const e = etude(expl('1/n', 1))
    expect(e.termes[0]).toEqual({ n: 1, valeur: 1 })
    expect(e.nature).toEqual({ type: 'autre' })
    expect(e.sens).toEqual({ valeur: 'decroissante', aPartirDe: 1, certain: true })
    expect(e.limite).toEqual({ valeur: 0, tex: '0', certain: true })
    expect(e.echecs).toEqual([])
  })

  it('uₙ = 1/n à partir de 0 : u0 n\'existe pas (NaN conservé, échec « termes »)', () => {
    const e = etude(expl('1/n'))
    expect(e.termes[0].valeur).toBeNaN()
    expect(e.termes[1].valeur).toBe(1)
    expect(e.sens).toEqual({ valeur: 'decroissante', aPartirDe: 1, certain: true })
    expect(points(e)).toEqual(['termes'])
    expect(e.echecs[0].raison).toMatch(/u_0 n'existe pas/)
  })

  it('uₙ = n² − 10n : croissante à partir du rang 5', () => {
    const e = etude(expl('n²-10n'))
    expect(e.sens).toEqual({ valeur: 'croissante', aPartirDe: 5, certain: true })
    expect(e.limite.valeur).toBe('+inf')
  })

  it('verdict v1 : n² − 1 000 000n → croissante à partir du rang 500 000, certain et rapide', () => {
    const t0 = performance.now()
    const e = etude(expl('n² - 1000000n'))
    expect(performance.now() - t0).toBeLessThan(200)
    expect(e.sens).toEqual({ valeur: 'croissante', aPartirDe: 500000, certain: true })
    expect(e.limite.valeur).toBe('+inf')
    // retour vers n0 borné : rang vrai mais pas forcément minimal quand la monotonie remonte très loin
    expect(etude(expl('(n - 2000000)³', 0)).sens).toMatchObject({ valeur: 'croissante', certain: true })
  })

  it('uₙ = (2n + 1)/(n + 3) : croissante, limite 2 exactes', () => {
    const e = etude(expl('(2n+1)/(n+3)'))
    expect(e.sens).toEqual({ valeur: 'croissante', aPartirDe: 0, certain: true })
    expect(e.limite).toEqual({ valeur: 2, tex: '2', certain: true })
  })

  it('uₙ = √n, ln(n + 1), n·e^(−n) : sens par les variations de x ↦ u(x)', () => {
    expect(etude(expl('√n')).sens).toEqual({ valeur: 'croissante', aPartirDe: 0, certain: true })
    expect(etude(expl('ln(n+1)')).limite).toEqual({ valeur: '+inf', tex: '+\\infty', certain: true })
    const e = etude(expl('n·e^(-n)'))
    expect(e.sens).toEqual({ valeur: 'decroissante', aPartirDe: 1, certain: true })
    expect(e.limite).toMatchObject({ valeur: 0, certain: true })
  })

  it('uₙ = n·(−1)ⁿ : estimé (non monotone, pas de limite) avec échecs Wolfram', () => {
    const e = etude(expl('n(-1)^n'))
    expect(e.sens).toMatchObject({ valeur: 'non monotone', certain: false })
    expect(e.limite).toMatchObject({ valeur: 'aucune', certain: false })
    expect(points(e)).toEqual(['sens', 'limite'])
    expect(e.echecs[1].questionWolfram).toBe('limit of n * (-1) ^ n as n -> infinity')
  })

  it('(1 + 1/n)ⁿ : base variable positive, limite e par J5a', () => {
    const e = etude(expl('(1+1/n)^n', 1))
    expect(e.limite).toMatchObject({ tex: 'e', certain: true })
    expect(e.limite.valeur as number).toBeCloseTo(Math.E, 8)
  })

  it('trigonométrie : sin(n)/n → 0 confirmé par les termes (estimé) ; cos(πn) non pris pour 1', () => {
    const e = etude(expl('sin(n)/n', 1))
    expect(e.limite).toEqual({ valeur: 0, tex: '0', certain: false })
    expect(points(e)).toContain('limite')
    const c = etude(expl('cos(πn)'))
    expect(c.limite).toMatchObject({ valeur: 'aucune', certain: false })
  })

  it('nature visible seulement sur les termes : 2^(n+1) − 2ⁿ (échec « nature »)', () => {
    const e = etude(expl('2^(n+1)-2^n'))
    expect(e.nature).toEqual({ type: 'autre' })
    expect(e.echecs.find((x) => x.point === 'nature')?.raison).toMatch(/géométrique \(raison ≈ 2\)/)
  })

  it('suite constante', () => {
    const e = etude(expl('7'))
    expect(e.sens).toEqual({ valeur: 'constante', aPartirDe: 0, certain: true })
    expect(e.limite).toEqual({ valeur: 7, tex: '7', certain: true })
  })
})

describe('suites récurrentes', () => {
  it('uₙ₊₁ = 0,5uₙ + 3, u0 = 1 : point fixe 6, croissante, limite 6', () => {
    const s = rec('0,5u + 3', '1')
    const e = etude(s)
    expect(e.termes.slice(0, 3).map((t) => t.valeur)).toEqual([1, 3.5, 4.75])
    expect(e.nature).toEqual({ type: 'autre' })
    expect(e.pointsFixes).toEqual({ valeurs: [6], tex: ['6'] })
    expect(e.sens).toEqual({ valeur: 'croissante', aPartirDe: 0, certain: true })
    expect(e.limite).toEqual({ valeur: 6, tex: '6', certain: true })
    expect(e.echecs).toEqual([])
  })

  it('arithmético-géométriques : u0 = point fixe (constante), a > 1 (divergente), a < 0 (non monotone)', () => {
    expect(etude(rec('0,5u+3', '6')).sens.valeur).toBe('constante')
    const d = etude(rec('2u - 1', '2'))
    expect(d.sens).toEqual({ valeur: 'croissante', aPartirDe: 0, certain: true })
    expect(d.limite.valeur).toBe('+inf')
    const o = etude(rec('-0,5u + 3', '0'))
    expect(o.sens.valeur).toBe('non monotone')
    expect(o.limite).toEqual({ valeur: 2, tex: '2', certain: true })
  })

  it('verdict v1 S1 : 0,5uₙ + 3 avec u0 = 6 → arithmétique de raison 0, constante, sans échec', () => {
    const e = etude(rec('0,5u + 3', '6'))
    expect(e.nature).toEqual({ type: 'arithmetique', raison: 0, raisonTex: '0' })
    expect(e.sens).toEqual({ valeur: 'constante', aPartirDe: 0, certain: true })
    expect(e.limite).toEqual({ valeur: 6, tex: '6', certain: true })
    expect(e.echecs).toEqual([])
  })

  it('verdict v1 : √(uₙ + 2) avec u0 = 2 (point fixe) → arithmétique de raison 0, constante, sans échec', () => {
    const e = etude(rec('√(u+2)', '2'))
    expect(e.termes.every((t) => t.valeur === 2)).toBe(true)
    expect(e.nature).toEqual({ type: 'arithmetique', raison: 0, raisonTex: '0' })
    expect(e.sens).toEqual({ valeur: 'constante', aPartirDe: 0, certain: true })
    expect(e.limite).toEqual({ valeur: 2, tex: '2', certain: true })
    expect(e.echecs).toEqual([])
  })

  it('uₙ₊₁ = 2uₙ : géométrique de raison 2', () => {
    const e = etude(rec('2u', '3'))
    expect(e.nature).toEqual({ type: 'geometrique', raison: 2, raisonTex: '2' })
    expect(e.sens).toEqual({ valeur: 'croissante', aPartirDe: 0, certain: true })
    expect(e.limite.valeur).toBe('+inf')
    expect(e.pointsFixes.valeurs).toEqual([0])
    const n = etude(rec('u/3', '-2'))
    expect(n.nature).toEqual({ type: 'geometrique', raison: 1 / 3, raisonTex: '\\frac{1}{3}' })
    expect(n.sens.valeur).toBe('croissante')
    expect(n.limite.valeur).toBe(0)
  })

  it('uₙ₊₁ = uₙ − 4 : arithmétique de raison −4', () => {
    const e = etude(rec('u - 4', '10'))
    expect(e.nature).toEqual({ type: 'arithmetique', raison: -4, raisonTex: '-4' })
    expect(e.sens).toEqual({ valeur: 'decroissante', aPartirDe: 0, certain: true })
    expect(e.limite.valeur).toBe('-inf')
    expect(e.pointsFixes.valeurs).toEqual([])
  })

  it('uₙ₊₁ = uₙ + n : croissante (signe de n), limite estimée +∞, pas de toile', () => {
    const s = rec('u + n', '0')
    const e = etude(s)
    expect(e.termes.slice(0, 5).map((t) => t.valeur)).toEqual([0, 0, 1, 3, 6])
    expect(e.nature).toEqual({ type: 'autre' })
    expect(e.sens).toEqual({ valeur: 'croissante', aPartirDe: 0, certain: true })
    expect(e.limite).toEqual({ valeur: '+inf', tex: '+\\infty', certain: false })
    expect(points(e)).toEqual(['limite'])
    expect(e.pointsFixes).toEqual({ valeurs: [], tex: [] })
    expect(toile(s, 10)).toHaveLength(0)
  })

  it('uₙ₊₁ = √(uₙ + 2), u0 = 0 : croissante, limite 2 (point fixe)', () => {
    const e = etude(rec('√(u+2)', '0'))
    expect(e.pointsFixes).toEqual({ valeurs: [2], tex: ['2'] })
    expect(e.sens).toEqual({ valeur: 'croissante', aPartirDe: 0, certain: false })
    expect(e.limite).toEqual({ valeur: 2, tex: '2', certain: false })
    expect(points(e)).toEqual(['sens', 'limite'])
    expect(e.echecs[1].questionWolfram).toBe('limit of a(n) as n -> infinity where a(n+1) = sqrt(a(n) + 2), a(0) = 0')
  })

  it('uₙ₊₁ = 1/uₙ, u0 = 0 : terme inexistant', () => {
    const e = etude(rec('1/u', '0'))
    expect(e.termes[0].valeur).toBe(0)
    expect(e.termes.slice(1).every((t) => Number.isNaN(t.valeur))).toBe(true)
    expect(e.sens.valeur).toBe('inconnu')
    expect(e.limite).toEqual({ valeur: 'inconnue', tex: '?', certain: false })
    expect(points(e)).toEqual(['termes'])
    expect(e.echecs[0].raison).toMatch(/u_1 n'existe pas/)
    expect(e.pointsFixes.valeurs).toEqual([-1, 1])
  })

  it('uₙ₊₁ = 1/uₙ, u0 = 2 : alternée, pas de limite (estimé)', () => {
    const e = etude(rec('1/u', '2'))
    expect(e.sens).toMatchObject({ valeur: 'non monotone', certain: false })
    expect(e.limite).toMatchObject({ valeur: 'aucune', certain: false })
  })

  it('débordement uₙ₊₁ = uₙ² + 1 : arrêt propre, +∞ estimé', () => {
    const s = rec('u² + 1', '0')
    const t0 = performance.now()
    const e = etude(s, 100)
    expect(performance.now() - t0).toBeLessThan(500)
    expect(e.termes).toHaveLength(100)
    const k = e.termes.findIndex((t) => Number.isNaN(t.valeur))
    expect(k).toBeGreaterThan(5)
    expect(e.termes.slice(k).every((t) => Number.isNaN(t.valeur))).toBe(true)
    expect(e.termes.slice(0, k).every((t) => Number.isFinite(t.valeur))).toBe(true)
    expect(e.sens).toMatchObject({ valeur: 'croissante', certain: false })
    expect(e.limite).toEqual({ valeur: '+inf', tex: '+\\infty', certain: false })
    expect(points(e)).toContain('termes')
    expect(e.echecs.find((x) => x.point === 'termes')?.raison).toMatch(/Débordement/)
    expect(e.pointsFixes.valeurs).toEqual([])
  })

  it('premier terme et n0 : u5 = 1/3', () => {
    const e = etude(rec('3u', '1/3', 5), 3)
    expect(e.termes.map((t) => t.n)).toEqual([5, 6, 7])
    expect(e.termes[1].valeur).toBeCloseTo(1, 15)
  })

  it('uₙ₊₁ = uₙ/(1 + uₙ) : convergence lente vers le point fixe 0 (estimée)', () => {
    const e = etude(rec('u/(1+u)', '1'))
    expect(e.limite).toEqual({ valeur: 0, tex: '0', certain: false })
    expect(e.sens).toMatchObject({ valeur: 'decroissante', certain: false })
  })

  it('cos : convergence oscillante, point fixe approché', () => {
    const e = etude(rec('cos(u)', '1'))
    expect(e.pointsFixes.valeurs).toHaveLength(1)
    expect(e.pointsFixes.tex[0]).toMatch(/^\\approx 0\{,\}739085/)
    expect(e.limite.valeur).toBeCloseTo(0.739085133, 8)
    expect(e.sens.valeur).toBe('non monotone')
  })
})

describe('toile', () => {
  it('ligne brisée (u0 ; 0), (u0 ; u1), (u1 ; u1)…', () => {
    const t = toile(rec('0,5u + 3', '1'), 2)
    expect(Array.from(t)).toEqual([1, 0, 1, 3.5, 3.5, 3.5, 3.5, 4.75, 4.75, 4.75])
  })

  it('arrêt aux valeurs non finies, vide sans f', () => {
    expect(Array.from(toile(rec('1/u', '0'), 5))).toEqual([0, 0])
    expect(toile(rec('u²+1', '0'), 50).length).toBeLessThan(2 + 4 * 50)
    expect(toile(expl('n'), 5)).toHaveLength(0)
    expect(toile(rec('2u', '1'), -3)).toHaveLength(2)
    expect(toile(rec('2u', '1'), NaN)).toHaveLength(2)
  })
})

describe('robustesse et temps', () => {
  it('100 termes en quelques millisecondes (récurrente et explicite)', () => {
    for (const s of [rec('0,5u+3', '1'), rec('u + n', '0'), expl('3n+2'), expl('(-1)^n/n', 1)]) {
      etudierSuite(s, 100)
      const t0 = performance.now()
      for (let i = 0; i < 100; i++) s.terme(s.n0 + i)
      expect(performance.now() - t0).toBeLessThan(20)
    }
  })

  it('etudierSuite et toile ne lèvent rien sur une suite étrangère', () => {
    const s: Suite = {
      type: 'recurrente',
      n0: 0,
      tex: '?',
      f: () => {
        throw new Error('boum')
      },
      terme: () => {
        throw new Error('boum')
      }
    }
    expect(() => etudierSuite(s, 10)).not.toThrow()
    expect(() => toile(s, 10)).not.toThrow()
    const s2: Suite = { type: 'explicite', n0: 0, tex: 'u_n = n', f: null, terme: (n) => n }
    const e = etudierSuite(s2, 5)
    expect(e.termes.map((t) => t.valeur)).toEqual([0, 1, 2, 3, 4])
    expect(e.sens).toMatchObject({ valeur: 'croissante', certain: false })
    expect(etudierSuite(expl('n'), NaN).termes).toEqual([])
  })
})
