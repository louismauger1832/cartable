import { describe, expect, it } from 'vitest'
import { cleValide, rectangleValide, surlignagesValides } from './validation'

describe('rectangleValide', () => {
  it('arrondit et borne', () => {
    expect(rectangleValide({ x: 64.4, y: 76.6, width: 800.5, height: 600.2 })).toEqual({ x: 64, y: 77, width: 801, height: 600 })
    expect(rectangleValide({ x: -3, y: 0, width: 10, height: 10 })).toEqual({ x: 0, y: 0, width: 10, height: 10 })
  })
  it('refuse le reste', () => {
    expect(rectangleValide(null)).toBeNull()
    expect(rectangleValide({ x: 0, y: 0, width: 0, height: 10 })).toBeNull()
    expect(rectangleValide({ x: 0, y: 0, width: NaN, height: 10 })).toBeNull()
    expect(rectangleValide({ x: '0', y: 0, width: 10, height: 10 })).toBeNull()
  })
})

describe('cleValide', () => {
  it('courte et imprimable', () => {
    expect(cleValide('drive:1AbC')).toBe(true)
    expect(cleValide('')).toBe(false)
    expect(cleValide('a'.repeat(201))).toBe(false)
    expect(cleValide('a\nb')).toBe(false)
    expect(cleValide(42)).toBe(false)
  })
})

describe('surlignagesValides', () => {
  it('nettoie, trie, dédoublonne', () => {
    expect(
      surlignagesValides([
        { page: 2, debut: 5, fin: 9 },
        { page: 0, debut: 10, fin: 20 },
        { page: 0, debut: 10, fin: 20 },
        { page: 1, debut: 8, fin: 8 },
        { page: -1, debut: 0, fin: 3 },
        { page: 1.5, debut: 0, fin: 3 },
        'x',
        null
      ])
    ).toEqual([
      { page: 0, debut: 10, fin: 20 },
      { page: 2, debut: 5, fin: 9 }
    ])
    expect(surlignagesValides('pas un tableau')).toEqual([])
  })
})
