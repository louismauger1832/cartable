import { describe, expect, it } from 'vitest'
import { versEcranX, versEcranY } from '../fonctions/vue'
import { cadreNuage, cadreToile, indiceProche, toileSecours, traitsEcran, vueAjustee, vueIsotrope } from './cadrage'

const termes = (valeurs: number[], n0 = 0): { n: number; valeur: number }[] => valeurs.map((valeur, i) => ({ n: n0 + i, valeur }))

describe('vueAjustee', () => {
  it('le cadre entier tient dans la vue, avec la marge', () => {
    const v = vueAjustee({ xMin: 0, xMax: 10, yMin: -5, yMax: 5 }, 400, 200, 0.1)
    expect(versEcranX(v, 0, 400)).toBeCloseTo(40)
    expect(versEcranX(v, 10, 400)).toBeCloseTo(360)
    expect(versEcranY(v, 5, 200)).toBeCloseTo(20)
    expect(versEcranY(v, -5, 200)).toBeCloseTo(180)
  })
  it('cadre réduit à une valeur : élargi, échelle finie', () => {
    const v = vueAjustee({ xMin: 0, xMax: 9, yMin: 3, yMax: 3 }, 400, 200)
    expect(Number.isFinite(v.uy)).toBe(true)
    expect(v.cy).toBe(3)
  })
  it('isotrope : même échelle sur les deux axes', () => {
    const v = vueIsotrope({ xMin: 0, xMax: 10, yMin: 0, yMax: 10 }, 400, 200)
    expect(v.ux).toBe(v.uy)
    expect(versEcranY(v, 10, 200)).toBeGreaterThanOrEqual(0)
    expect(versEcranY(v, 0, 200)).toBeLessThanOrEqual(200)
  })
})

describe('cadreNuage', () => {
  it('rangs ± 0,5 ; termes ; 0 inclus si proche', () => {
    expect(cadreNuage(termes([2, 5, 8, 11]))).toEqual({ xMin: -0.5, xMax: 3.5, yMin: 0, yMax: 11 })
  })
  it('0 non inclus s’il écrase les termes', () => {
    const c = cadreNuage(termes([1000, 1001, 1002]))
    expect(c?.yMin).toBe(1000)
  })
  it('limite incluse, termes inexistants ignorés', () => {
    const c = cadreNuage(termes([1, NaN, 3.5, 4.75]), 6)
    expect(c?.yMax).toBe(6)
    expect(c?.yMin).toBe(0)
  })
  it('aucun terme existant : cadre par défaut sur y', () => {
    expect(cadreNuage(termes([NaN, NaN]))).toMatchObject({ yMin: -1, yMax: 1 })
    expect(cadreNuage([])).toBeNull()
  })
})

describe('cadreToile', () => {
  it('mêmes bornes en x et y, points fixes compris', () => {
    const c = cadreToile(termes([1, 3.5, 4.75]), [6])
    expect(c).toEqual({ xMin: 0, xMax: 6, yMin: 0, yMax: 6 })
  })
  it('rien d’utilisable → null', () => {
    expect(cadreToile(termes([NaN]))).toBeNull()
  })
})

describe('toileSecours', () => {
  it('escalier (u0;0) → (u0;u1) → (u1;u1) → …', () => {
    expect(Array.from(toileSecours((x) => 0.5 * x + 3, 1, 2))).toEqual([1, 0, 1, 3.5, 3.5, 3.5, 3.5, 4.75, 4.75, 4.75])
  })
  it('arrêt à la première valeur non finie', () => {
    expect(Array.from(toileSecours((x) => 1 / x, 0, 5))).toEqual([0, 0])
    expect(toileSecours((x) => x, NaN, 3).length).toBe(0)
  })
})

describe('traitsEcran', () => {
  it('coupe aux NaN et borne les coordonnées', () => {
    const v = { cx: 0, cy: 0, ux: 10, uy: 10 }
    const t = traitsEcran([0, 0, 1, 1, NaN, NaN, 2, 2, 1e300, 2], v, 100, 100)
    expect(t.length).toBe(2)
    expect(t[0]).toEqual([50, 50, 60, 40])
    expect(t[1][2]).toBe(1100)
  })
})

describe('indiceProche', () => {
  it('rang arrondi dans la table', () => {
    const t = termes([5, 6, 7], 2)
    expect(indiceProche(t, 2.4)).toBe(0)
    expect(indiceProche(t, 3.6)).toBe(2)
    expect(indiceProche(t, 5)).toBe(-1)
    expect(indiceProche(t, 1)).toBe(-1)
  })
})
