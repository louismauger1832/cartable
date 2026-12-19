import { afterEach, describe, expect, it } from 'vitest'
import { brancherSortie, nettoyerSecrets, oublierDoublons, signalerCode, type NiveauJournal } from './codes'

function sortie(): Array<[NiveauJournal, string]> {
  const lignes: Array<[NiveauJournal, string]> = []
  brancherSortie((n, l) => lignes.push([n, l]))
  return lignes
}

afterEach(() => {
  brancherSortie(null)
  oublierDoublons()
})

describe('signalerCode', () => {
  it('écrit « [code] message », niveau selon la gravité', () => {
    const lignes = sortie()
    signalerCode('CAR-110', 'Serveur : délai dépassé')
    signalerCode('CAR-100', 'Serveur : tout va bien')
    expect(lignes).toEqual([
      ['warn', '[CAR-110] Serveur : délai dépassé'],
      ['info', '[CAR-100] Serveur : tout va bien']
    ])
  })

  it('pas de doublon rapproché ; réécrit après le délai ou quand le message change pour la même clé', () => {
    const lignes = sortie()
    expect(signalerCode('CAR-304', 'Nextcloud injoignable', { maintenant: 0 })).toBe(true)
    expect(signalerCode('CAR-304', 'Nextcloud injoignable', { maintenant: 1000 })).toBe(false)
    expect(signalerCode('CAR-304', 'Nextcloud injoignable', { maintenant: 11 * 60 * 1000 })).toBe(true)
    expect(signalerCode('CAR-100', 'a', { cle: 'etat', delaiMs: Infinity })).toBe(true)
    expect(signalerCode('CAR-100', 'a', { cle: 'etat', delaiMs: Infinity })).toBe(false)
    expect(signalerCode('CAR-110', 'b', { cle: 'etat', delaiMs: Infinity })).toBe(true)
    expect(lignes).toHaveLength(4)
  })

  it('sans secret dans le journal', () => {
    const lignes = sortie()
    signalerCode('CAR-219', 'échec Authorization: Bearer abc.def-123 sur https://x.invalid/a?appid=ABC123-DEF&q=2')
    expect(lignes[0][1]).not.toMatch(/abc\.def|ABC123-DEF/)
    expect(nettoyerSecrets('jeton ya29.' + 'a'.repeat(40))).not.toMatch(/a{40}/)
  })
})
