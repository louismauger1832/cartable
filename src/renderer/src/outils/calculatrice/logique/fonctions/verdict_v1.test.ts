import { describe, expect, it } from 'vitest'
import { etudier, lire } from './moteur'
import type { Etude, Expression } from './contrat'
import { limite } from './limites'
import { fractionDe } from './polynome'
import { deriver } from './derivation'
import { lireArbre } from './lecture'

/** Corrections demandées par le verdict v1 de J5a (moteur). */

const f = (s: string): Expression => {
  const l = lire(s)
  if (!l.ok) throw new Error(`${s} : ${l.erreur}`)
  return l.f
}
const etude = (s: string): Etude => etudier(f(s))
const ctx = (s: string) => ({ f: f(s).evaluer, fraction: null, trigo: false })

describe('M1 : convergence lente en 1/ln, pas de fausse limite sûre', () => {
  it('2 + 1/ln(x) : inconnue en 0⁺ et en +∞', () => {
    expect(limite(ctx('2+1/ln(x)'), 0, 'droite')).toEqual({ valeur: 'inconnue', sure: false })
    expect(limite(ctx('2+1/ln(x)'), Infinity, 'gauche')).toEqual({ valeur: 'inconnue', sure: false })
  })

  it('2 + 1/ln(x) : échecs Wolfram dans l\'étude', () => {
    const e = etude('2+1/ln(x)')
    const qs = e.echecs.filter((x) => x.point === 'limites').map((x) => x.questionWolfram)
    expect(qs).toContain('limit of 2 + 1 / log(x) as x -> 0+')
    expect(qs).toContain('limit of 2 + 1 / log(x) as x -> infinity')
    expect(e.variations.noeuds[0].droite).toBe('inconnue')
    expect(e.variations.noeuds[e.variations.noeuds.length - 1].gauche).toBe('inconnue')
  })

  it('ln x et 1/ln x restent justes', () => {
    expect(limite(ctx('ln(x)'), 0, 'droite')).toEqual({ valeur: '-inf', sure: true })
    expect(limite(ctx('ln(x)'), Infinity, 'gauche')).toEqual({ valeur: '+inf', sure: true })
    expect(limite(ctx('1/ln(x)'), 0, 'droite')).toEqual({ valeur: 0, sure: true })
    expect(limite(ctx('1/ln(x)'), Infinity, 'gauche')).toEqual({ valeur: 0, sure: true })
    expect(limite(ctx('-ln(x)'), 0, 'droite')).toEqual({ valeur: '+inf', sure: true })
    expect(limite(ctx('x-ln(x)'), 0, 'droite')).toEqual({ valeur: '+inf', sure: true })
    expect(limite(ctx('√x'), Infinity, 'gauche')).toEqual({ valeur: '+inf', sure: true })
  })

  it('autres convergences lentes vers une constante non nulle : inconnue', () => {
    expect(limite(ctx('3-1/ln(x)'), Infinity, 'gauche').sure).toBe(false)
    expect(limite(ctx('1+1/ln(x)^2'), 0, 'droite').sure).toBe(false)
  })
})

describe('M2 : nouveaux champs du contrat', () => {
  it('trou de Df → horsDf', () => {
    for (const s of ['√(x²-1)', 'ln(x²-1)']) {
      const t = etude(s).variations.troncons
      expect(t[1], s).toEqual({ signe: '0', sens: 'constante', horsDf: true })
      expect(t.filter((x) => x.horsDf).length).toBe(1)
    }
    expect(etude('1/x').variations.troncons.some((x) => x.horsDf)).toBe(false)
  })

  it('fonction constante : signe 0, sens constante', () => {
    expect(etude('5').variations.troncons).toEqual([{ signe: '0', sens: 'constante' }])
    const t = etude('x/|x|').variations.troncons
    expect(t).toEqual([
      { signe: '0', sens: 'constante' },
      { signe: '0', sens: 'constante' }
    ])
    expect(etude('x/|x|').echecs).toEqual([])
  })
})

describe('conseillées', () => {
  it('fonction nulle écrite avec x (x − x) traitée comme une constante', () => {
    const e = etude('x-x')
    expect(e.racines.complet).toBe(false)
    expect(e.echecs.some((x) => x.point === 'racines' && /nulle/.test(x.raison))).toBe(true)
    expect(e.variations.troncons).toEqual([{ signe: '0', sens: 'constante' }])
    const u = etude('x/x')
    expect(u.racines).toEqual({ valeurs: [], tex: [], complet: true })
    expect(u.variations.noeuds[1]).toMatchObject({ x: 0, interdit: true, gauche: 1, droite: 1 })
  })

  it('plafond de degré : fractionDe renonce au-delà de 60', () => {
    const arbre = (s: string) => {
      const r = lireArbre(s)
      if (!r.ok) throw new Error(r.erreur)
      return r.noeud
    }
    expect(fractionDe(arbre('(x^20+1)^3'))).not.toBeNull() // degré 60, exposants ≤ 30
    expect(fractionDe(arbre('x^60+1'))).toBeNull() // exposant > 30 (verdict v2, M3)
    expect(fractionDe(arbre('x^61'))).toBeNull()
    expect(fractionDe(arbre('(x^20+1)^4'))).toBeNull()
    expect(fractionDe(arbre('(x^9+1)^9'))).toBeNull()
  })

  it('gros polynôme : étude sans blocage', { retry: 2 }, () => {
    const t0 = performance.now()
    const e = etude('(x^9+x+1)^9')
    expect(performance.now() - t0).toBeLessThan(3000)
    expect(e.variations.troncons.length).toBe(e.variations.noeuds.length - 1)
  })

  it('arbre trop gros : dérivée en échec plutôt qu\'un simplify interminable', { retry: 2 }, () => {
    const r = lireArbre(Array.from({ length: 17 }, (_, i) => `sin(${i + 1}x)ln(x+${i + 1})e^(x/${i + 1})`).join('+'))
    if (!r.ok) throw new Error(r.erreur)
    const t0 = performance.now()
    expect(deriver(r.noeud)).toBeNull()
    expect(performance.now() - t0).toBeLessThan(1000)
  })
})
