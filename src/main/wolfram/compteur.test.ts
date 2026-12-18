import { expect, it } from 'vitest'
import { SEUIL_AVERTISSEMENT, ajouter, compteDuMois, lireCompteur, moisDe, niveau } from './compteur'

const dec = new Date(2026, 11, 18, 10)
const janv = new Date(2027, 0, 1, 0, 5)

it('mois local au format AAAA-MM', () => {
  expect(moisDe(dec)).toBe('2026-12')
  expect(moisDe(janv)).toBe('2027-01')
})

it('compte du mois, remis à zéro au changement de mois', () => {
  expect(compteDuMois(null, dec)).toBe(0)
  let c = ajouter(null, dec)
  c = ajouter(c, dec)
  expect(c).toEqual({ mois: '2026-12', n: 2 })
  expect(compteDuMois(c, dec)).toBe(2)
  expect(compteDuMois(c, janv)).toBe(0)
  expect(ajouter(c, janv)).toEqual({ mois: '2027-01', n: 1 })
})

it('fichier abîmé : compteur ignoré', () => {
  expect(lireCompteur({ mois: '2026-12', n: 5.7 })).toEqual({ mois: '2026-12', n: 5 })
  expect(lireCompteur({ mois: 'décembre', n: 5 })).toBeNull()
  expect(lireCompteur({ mois: '2026-12', n: -1 })).toBeNull()
  expect(lireCompteur({ mois: '2026-12', n: 'x' })).toBeNull()
  expect(lireCompteur(null)).toBeNull()
})

it('avertissement à 1 800, refus à 2 000', () => {
  expect(SEUIL_AVERTISSEMENT).toBe(1800)
  expect(niveau(0)).toBe('normal')
  expect(niveau(1799)).toBe('normal')
  expect(niveau(1800)).toBe('avertissement')
  expect(niveau(1999)).toBe('avertissement')
  expect(niveau(2000)).toBe('epuise')
})
