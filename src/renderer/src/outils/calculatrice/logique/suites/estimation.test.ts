import { describe, expect, it } from 'vitest'
import { estimerLimite, estimerSens, plage } from './estimation'

const suite = (f: (i: number) => number, n = 200): Float64Array => Float64Array.from({ length: n }, (_, i) => f(i))

describe('plage', () => {
  it('termes initiaux inexistants, débordement, inexistant', () => {
    expect(plage([NaN, 1, 2, 3])).toEqual({ debut: 1, fin: 4, arret: 'fin', signeArret: 0 })
    expect(plage([1, 2, -Infinity, NaN])).toEqual({ debut: 0, fin: 2, arret: 'debordement', signeArret: -1 })
    expect(plage([1, NaN, 3])).toEqual({ debut: 0, fin: 1, arret: 'inexistant', signeArret: 0 })
  })
})

describe('estimerSens', () => {
  it('croissante, décroissante à partir d\'un rang, constante, non monotone', () => {
    expect(estimerSens(suite((i) => i * i), 0)).toEqual({ valeur: 'croissante', aPartirDe: 0 })
    expect(estimerSens(suite((i) => (i - 7) ** 2 * -1), 2)).toEqual({ valeur: 'decroissante', aPartirDe: 9 })
    expect(estimerSens(suite(() => 4), 0)).toEqual({ valeur: 'constante', aPartirDe: 0 })
    expect(estimerSens(suite((i) => (-1) ** i), 0).valeur).toBe('non monotone')
    expect(estimerSens([1, 2], 0).valeur).toBe('inconnu')
    expect(estimerSens([1, 2, 3, NaN, 5], 0).valeur).toBe('inconnu')
  })
})

describe('estimerLimite', () => {
  it('convergence franche, géométrique lente (Aitken), divergence, oscillation, inconnue', () => {
    expect(estimerLimite(suite((i) => 3 + 0.5 ** i))).toBe(3)
    const lente = estimerLimite(suite((i) => 1 + 0.9 ** i, 120))
    expect(typeof lente === 'number' && Math.abs(lente - 1) < 1e-9).toBe(true)
    expect(estimerLimite(suite((i) => (i * (i - 1)) / 2))).toBe('+inf')
    expect(estimerLimite(suite((i) => -(2 ** i), 2000))).toBe('-inf')
    expect(estimerLimite(suite((i) => (i % 2 ? 0.5 : 2)))).toBe('aucune')
    expect(estimerLimite(suite((i) => (-1) ** i / (i + 1)))).toBe('inconnue')
    expect(estimerLimite(suite((i) => Math.sqrt(i)))).toBe('inconnue') // prudence : croissance trop lente pour conclure
    expect(estimerLimite(suite((i) => 2 - 1 / (i + 1)))).toBe('inconnue')
    expect(estimerLimite(suite((i) => Math.log(i + 1)))).toBe('inconnue')
    expect(estimerLimite(suite((i) => i))).toBe('+inf')
    expect(estimerLimite([1, 2, 3])).toBe('inconnue')
    expect(estimerLimite([1, NaN])).toBe('inconnue')
  })
})
