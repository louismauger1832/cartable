import { describe, expect, it } from 'vitest'
import { PALETTE_MATIERES, attribuerCouleurs, couleurDe, empreinte } from './couleurs'

const SIX = ['612345678901', '712345678902', '812345678903', '512345678904', '412345678905', '312345678906']

describe('couleurs des matières', () => {
  it('empreinte stable', () => {
    expect(empreinte('abc')).toBe(empreinte('abc'))
    expect(empreinte('abc')).not.toBe(empreinte('abd'))
  })

  it('6 matières → 6 couleurs différentes, indépendamment de l’ordre reçu', () => {
    const a = attribuerCouleurs(SIX)
    const b = attribuerCouleurs([...SIX].reverse())
    expect(a).toEqual(b)
    expect(new Set(Object.values(a)).size).toBe(6)
  })

  it('une couleur déjà attribuée ne change jamais, même si une classe s’ajoute ou disparaît', () => {
    const avant = attribuerCouleurs(SIX)
    const apres = attribuerCouleurs([...SIX.slice(1), '999999999999'], avant)
    for (const id of SIX.slice(1)) expect(apres[id]).toBe(avant[id])
    expect(Object.values(apres).filter((v) => v === apres['999999999999'])).toHaveLength(1)
  })

  it('attributions abîmées du cache ignorées', () => {
    const r = attribuerCouleurs(['a'], { a: 42 })
    expect(r.a).toBeGreaterThanOrEqual(0)
    expect(r.a).toBeLessThan(PALETTE_MATIERES.length)
  })

  it('au-delà de la palette, les couleurs se répètent sans boucler à l’infini', () => {
    const ids = Array.from({ length: 14 }, (_, i) => `classe${i}`)
    const r = attribuerCouleurs(ids)
    expect(Object.keys(r)).toHaveLength(14)
    expect(new Set(Object.values(r)).size).toBe(PALETTE_MATIERES.length)
  })

  it('couleurDe', () => {
    expect(couleurDe(0)).toBe(PALETTE_MATIERES[0])
    expect(couleurDe(PALETTE_MATIERES.length + 1)).toBe(PALETTE_MATIERES[1])
    expect(couleurDe(-1)).toBe(PALETTE_MATIERES[PALETTE_MATIERES.length - 1])
  })
})
