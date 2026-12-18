import { describe, expect, it } from 'vitest'
import { lire } from './moteur'
import type { Expression } from './contrat'

const f = (s: string): Expression => {
  const l = lire(s)
  if (!l.ok) throw new Error(`${s} : ${l.erreur}`)
  return l.f
}
const val = (s: string, x: number): number => f(s).evaluer(x)

describe('saisie à la française', () => {
  it('multiplication implicite', () => {
    expect(val('3x', 2)).toBe(6)
    expect(val('2(x+1)', 3)).toBe(8)
    expect(val('(x+1)(x-1)', 3)).toBe(8)
    expect(val('2πx', 1)).toBeCloseTo(2 * Math.PI)
    expect(val('x(x+1)', 2)).toBe(6)
    expect(val('3x²', 2)).toBe(12)
    expect(f('3x').texte).toBe('3 * x')
  })

  it('exposants unicode et ^', () => {
    expect(val('x²', 3)).toBe(9)
    expect(val('x³', 2)).toBe(8)
    expect(val('x⁻¹', 4)).toBe(0.25)
    expect(val('x^2', 3)).toBe(9)
    expect(val('2^-x', 1)).toBe(0.5)
    expect(val('-x^2', 3)).toBe(-9)
    expect(val('x^2^3', 2)).toBe(256)
  })

  it('virgule décimale', () => {
    expect(val('2,5x', 2)).toBe(5)
    expect(val('0,5', 0)).toBe(0.5)
    expect(val('1.5x', 2)).toBe(3)
    expect(f('2,5x').tex).toContain('2{,}5')
  })

  it('ln népérien, log base 10, exp, e', () => {
    expect(val('ln(x)', Math.E)).toBeCloseTo(1)
    expect(val('log(x)', 1000)).toBeCloseTo(3)
    expect(val('exp(x)', 1)).toBeCloseTo(Math.E)
    expect(val('e^x', 2)).toBeCloseTo(Math.E ** 2)
    expect(val('e', 0)).toBeCloseTo(Math.E)
    expect(val('ln x', Math.E)).toBeCloseTo(1)
    expect(f('ln(x)').texte).toBe('log(x)')
    expect(f('log(x)').texte).toBe('log10(x)')
    expect(f('ln(x)').tex).toContain('\\ln')
    expect(f('log(x)').tex).toContain('\\log')
    expect(f('e^(2x)').tex).toBe('e^{2 x}')
  })

  it('racines, π, valeur absolue', () => {
    expect(val('√x', 9)).toBe(3)
    expect(val('√(x+7)', 9)).toBe(4)
    expect(val('sqrt(x)', 16)).toBe(4)
    expect(val('racine(x)', 4)).toBe(2)
    expect(val('∛x', -8)).toBe(-2)
    expect(val('pi', 0)).toBeCloseTo(Math.PI)
    expect(val('π', 0)).toBeCloseTo(Math.PI)
    expect(val('|x|', -3)).toBe(3)
    expect(val('abs(x-5)', 2)).toBe(3)
    expect(val('2|x-1|', -1)).toBe(4)
    expect(val('|x|+|x-2|', 1)).toBe(2)
  })

  it('trigonométrie en radians', () => {
    expect(val('sin(x)', Math.PI / 2)).toBeCloseTo(1)
    expect(val('cos x', 0)).toBe(1)
    expect(val('tan(x)', Math.PI / 4)).toBeCloseTo(1)
    expect(val('sin²x', Math.PI / 4)).toBeCloseTo(0.5)
    expect(val('arctan(x)', 1)).toBeCloseTo(Math.PI / 4)
  })

  it('opérateurs français', () => {
    expect(val('6÷x', 2)).toBe(3)
    expect(val('3×x', 2)).toBe(6)
    expect(val('x−1', 2)).toBe(1)
    expect(val('[x+1]·2', 1)).toBe(4)
    expect(val('X+1', 1)).toBe(2)
  })

  it('NaN hors du domaine, jamais d\'exception', () => {
    expect(val('1/x', 0)).toBeNaN()
    expect(val('ln(x)', 0)).toBeNaN()
    expect(val('ln(x)', -1)).toBeNaN()
    expect(val('√x', -1)).toBeNaN()
    expect(val('x^(-1)', 0)).toBeNaN()
    expect(val('x^0,5', -4)).toBeNaN()
    expect(val('arcsin(x)', 2)).toBeNaN()
  })
})

describe('erreurs de saisie', () => {
  const erreur = (s: string): { erreur: string; position?: number } => {
    const l = lire(s)
    if (l.ok) throw new Error(`${s} aurait dû échouer`)
    return l
  }

  it('vide', () => {
    expect(erreur('').erreur).toMatch(/Écris/)
    expect(erreur('   ').erreur).toMatch(/Écris/)
  })

  it('parenthèses', () => {
    const e = erreur('2(x+1')
    expect(e.erreur).toMatch(/Parenthèse non refermée/)
    expect(e.position).toBe(1)
    const e2 = erreur('x+1)')
    expect(e2.erreur).toMatch(/en trop/)
    expect(e2.position).toBe(3)
    expect(erreur('()').erreur).toMatch(/vides/)
  })

  it('lettre inconnue avec sa position', () => {
    const e = erreur('3y+1')
    expect(e.erreur).toMatch(/« y » inconnu/)
    expect(e.position).toBe(1)
    expect(erreur('2x+z').position).toBe(3)
  })

  it('caractères et opérateurs mal placés', () => {
    expect(erreur('x+').erreur).toMatch(/incomplète/)
    expect(erreur('x+').position).toBe(1)
    expect(erreur('*x').erreur).toMatch(/Il manque un terme/)
    expect(erreur('x#2').position).toBe(1)
    expect(erreur('2,,5').erreur).toMatch(/Virgule|virgule/)
    expect(erreur('f(x)=x').erreur).toMatch(/inconnu/)
    expect(erreur('x=2').erreur).toMatch(/« = »/)
    expect(erreur('|x').erreur).toMatch(/non refermée/)
    expect(erreur('ln').erreur).toMatch(/Il manque/)
    expect(erreur('2 3').erreur).toMatch(/opérateur/)
    expect(erreur('^2').erreur).toMatch(/base/)
  })

  it('message en français avec le caractère (à partir de 1)', () => {
    expect(erreur('3y').erreur).toMatch(/caractère 2/)
  })
})
