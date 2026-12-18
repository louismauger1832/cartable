import { describe, expect, it } from 'vitest'
import { etudier, lire } from './moteur'
import type { Etude } from './contrat'
import { fractionDe } from './polynome'
import { lireArbre } from './lecture'

/** Corrections demandées par le verdict v2 de J5a (moteur). */

const etude = (s: string): Etude => {
  const l = lire(s)
  if (!l.ok) throw new Error(`${s} : ${l.erreur}`)
  return etudier(l.f)
}

describe('M3 : grandes puissances non développées', () => {
  it('fractionDe refuse un exposant > 30 même sous le degré total 60', () => {
    const r = lireArbre('(x-2)^40')
    if (!r.ok) throw new Error(r.erreur)
    expect(fractionDe(r.noeud)).toBeNull()
    const s = lireArbre('(x-2)^30')
    if (!s.ok) throw new Error(s.erreur)
    expect(fractionDe(s.noeud)).not.toBeNull()
  })

  it('(x − 2)^40 : f\' = 40(x − 2)^39, un seul nœud en 2', () => {
    const e = etude('(x-2)^40')
    expect(e.derivee?.texte).toBe('40 * (x - 2) ^ 39')
    expect(e.derivee?.evaluer(3)).toBe(40)
    expect(e.racines).toEqual({ valeurs: [2], tex: ['2'], complet: true })
    expect(e.variations.noeuds.map((n) => n.x)).toEqual(['-inf', 2, '+inf'])
    expect(e.variations.noeuds[1].valeur).toBe(0)
    expect(e.variations.troncons.map((t) => t.sens)).toEqual(['descend', 'monte'])
    expect(e.variations.noeuds[0].droite).toBe('+inf')
    expect(e.variations.noeuds[2].gauche).toBe('+inf')
    expect(e.echecs).toEqual([])
  })

  it('(x + 1)^57 : f\' = 57(x + 1)^56, un seul nœud en −1', () => {
    const e = etude('(x+1)^57')
    expect(e.derivee?.texte).toBe('57 * (x + 1) ^ 56')
    expect(e.racines.valeurs).toEqual([-1])
    expect(e.variations.noeuds.map((n) => n.x)).toEqual(['-inf', -1, '+inf'])
    expect(e.variations.troncons.map((t) => t.sens)).toEqual(['monte', 'monte'])
    expect(e.variations.noeuds[0].droite).toBe('-inf')
  })
})

describe('conseillée : f\' indisponible → échec aussi sur les variations', () => {
  it('arbre trop gros', () => {
    const s = Array.from({ length: 17 }, (_, i) => `sin(${i + 1}x)ln(x+${i + 1})e^(x/${i + 1})`).join('+')
    const e = etude(s)
    expect(e.derivee).toBeNull()
    expect(e.echecs.some((x) => x.point === 'derivee')).toBe(true)
    expect(e.echecs.some((x) => x.point === 'variations' && /dérivée exacte/.test(x.raison))).toBe(true)
  })
})
