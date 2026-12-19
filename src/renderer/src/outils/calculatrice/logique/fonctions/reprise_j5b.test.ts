import { describe, expect, it } from 'vitest'
import { etudier, lire } from './moteur'
import type { Etude } from './contrat'
import { lireArbre } from './lecture'
import { compiler } from './compilation'
import { versTexte } from './ecriture'

/** Reprise de J5a pendant J5b : puissances de polynôme (exposant ≤ 30) gardées factorisées, lecture paramétrée. */

const etude = (s: string): Etude => {
  const l = lire(s)
  if (!l.ok) throw new Error(`${s} : ${l.erreur}`)
  return etudier(l.f)
}

describe('puissance de polynôme : f\' = k·u\'·u^(k−1) factorisée', () => {
  it('(x − 2)^30 : un seul nœud en 2', () => {
    const e = etude('(x-2)^30')
    expect(e.derivee?.texte).toBe('30 * (x - 2) ^ 29')
    expect(e.derivee?.tex).toBe('30 {\\left( x-2\\right)}^{29}')
    expect(e.derivee?.evaluer(3)).toBe(30)
    expect(e.racines).toEqual({ valeurs: [2], tex: ['2'], complet: true })
    expect(e.variations.noeuds.map((n) => n.x)).toEqual(['-inf', 2, '+inf'])
    expect(e.variations.noeuds[1].valeur).toBe(0)
    expect(e.variations.troncons.map((t) => t.sens)).toEqual(['descend', 'monte'])
    expect(e.echecs).toEqual([])
  })

  it('3(x + 1)^29 et −(x − 2)^5 : constante reportée', () => {
    expect(etude('3(x+1)^29').derivee?.texte).toBe('87 * (x + 1) ^ 28')
    const e = etude('-(x-2)^5')
    expect(e.derivee?.evaluer(3)).toBe(-5)
    expect(e.variations.noeuds.map((n) => n.x)).toEqual(['-inf', 2, '+inf'])
    expect(e.variations.troncons.map((t) => t.sens)).toEqual(['descend', 'descend'])
  })

  it('(x² − 1)^3 : f\' = 6x(x² − 1)², nœuds −1, 0, 1', () => {
    const e = etude('(x^2-1)^3')
    expect(e.derivee?.evaluer(2)).toBe(6 * 2 * 9)
    expect(e.variations.noeuds.map((n) => n.x)).toEqual(['-inf', -1, 0, 1, '+inf'])
    expect(e.variations.troncons.map((t) => t.sens)).toEqual(['descend', 'descend', 'monte', 'monte'])
  })

  it('(2x + 1)^4 / 4 : u\' constant', () => {
    const e = etude('(2x+1)^4/4')
    expect(e.derivee?.evaluer(0)).toBe(2)
    expect(e.variations.noeuds.map((n) => n.x)).toEqual(['-inf', -0.5, '+inf'])
  })

  it('carré et monôme inchangés : (x − 1)² → 2x − 2, x⁵ → 5x⁴', () => {
    expect(etude('(x-1)^2').derivee?.texte).toBe('2 * x - 2')
    expect(etude('x^5').derivee?.texte).toBe('5 * x ^ 4')
  })
})

describe('lecture paramétrée (variables des suites)', () => {
  const OPT = { variables: ['u', 'n'], aide: 'les variables sont u et n', vide: 'Écris uₙ₊₁', egal: 'Pas de =' }

  it('u et n deviennent des symboles, ⁿ un exposant n', () => {
    const r = lireArbre('0,5u + n + 2ⁿ', OPT)
    if (!r.ok) throw new Error(r.erreur)
    expect(versTexte(r.noeud)).toBe('0.5 * u + n + 2 ^ n')
    let n = 3
    const f = compiler(r.noeud, { n: () => n, u: () => 4 })
    expect(f(0)).toBe(2 + 3 + 8)
    n = 0
    expect(f(0)).toBe(2 + 0 + 1)
  })

  it('messages propres aux suites ; x refusé', () => {
    const r = lireArbre('x + 1', OPT)
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.erreur).toBe('« x » inconnu : les variables sont u et n (caractère 1).')
      expect(r.position).toBe(0)
    }
    const v = lireArbre('  ', OPT)
    expect(v.ok || v.erreur).toBe('Écris uₙ₊₁.')
  })

  it('défaut inchangé : n refusé pour les fonctions, ⁿ aussi', () => {
    const r = lireArbre('n+1')
    expect(r.ok || r.erreur).toBe('« n » inconnu : la variable s\'écrit x (caractère 1).')
    expect(lireArbre('2ⁿ').ok).toBe(false)
  })
})
