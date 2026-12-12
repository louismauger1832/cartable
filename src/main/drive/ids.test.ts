import { describe, expect, it } from 'vitest'
import type { FichierDrive } from '../../shared/drive'
import { IdsConnus } from './ids'

const f = (id: string, dossierCible: string | null = null): FichierDrive => ({
  id,
  nom: id,
  mimeType: 'application/pdf',
  type: 'pdf',
  date: null,
  taille: null,
  proprietaire: null,
  lisible: true,
  dossierCible
})

describe('IdsConnus', () => {
  it('ne connaît que les ids servis, cibles de raccourcis comprises', () => {
    const ids = new IdsConnus().pourCompte('a')
    expect(ids.connu('x')).toBe(false)
    ids.ajouter([f('x'), f('raccourci', 'dossier')])
    for (const id of ['x', 'raccourci', 'dossier']) expect(ids.connu(id)).toBe(true)
    for (const id of ['autre', '', null, undefined, 12, ['x']]) expect(ids.connu(id)).toBe(false)
  })
  it('même compte : gardés ; autre compte ou vider : effacés', () => {
    const ids = new IdsConnus().pourCompte('a')
    ids.ajouter([f('x')])
    expect(ids.pourCompte('a').connu('x')).toBe(true)
    expect(ids.pourCompte('b').connu('x')).toBe(false)
    ids.ajouter([f('y')])
    ids.vider()
    expect(ids.pourCompte('b').connu('y')).toBe(false)
  })
  it('plafond : les plus anciens partent, la dernière liste servie reste ouvrable', () => {
    const ids = new IdsConnus(2).pourCompte('a')
    ids.ajouter([f('x'), f('y')])
    ids.ajouter([f('x'), f('z')])
    expect(['x', 'y', 'z'].map((i) => ids.connu(i))).toEqual([true, false, true])
    expect(ids.taille).toBe(2)
  })
})
