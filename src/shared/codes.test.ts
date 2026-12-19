import { describe, expect, it } from 'vitest'
import {
  CODES,
  CODES_WOLFRAM,
  FORME_CODE,
  bulleCode,
  codeEtatGoogle,
  codeEtatNextcloud,
  codeGoogle,
  codeNextcloud,
  estCodeCartable,
  extraireCode,
  ficheCode,
  ligneJournal
} from './codes'
import { codeEncart, INSTANTANE_VIDE } from './serveur'

describe('index des codes', () => {
  it('chaque code a la forme CAR-nnn, un titre, une explication en une phrase et quoi faire', () => {
    const codes = Object.keys(CODES)
    expect(codes.length).toBeGreaterThan(90)
    for (const c of codes) {
      expect(c, c).toMatch(/^CAR-\d{3}$/)
      expect(FORME_CODE.test(c)).toBe(true)
      const f = CODES[c as keyof typeof CODES]
      expect(f.titre.length, c).toBeGreaterThan(3)
      expect(f.titre.length, c).toBeLessThan(60)
      expect(f.explication, c).toMatch(/[.…]$/)
      expect(f.quoiFaire, c).toMatch(/[.…]$/)
      // Tutoiement : jamais de vouvoiement dans les fiches.
      expect(`${f.explication} ${f.quoiFaire}`, c).not.toMatch(/\b(vous|votre|vos)\b/i)
    }
  })

  it('code étranger (relais) : fiche générique, affiché tel quel ; forme invalide : aucune fiche', () => {
    expect(ficheCode('SRV-101')?.titre).toBe('Code du relais SRV-101')
    expect(ficheCode('ABC-1234')?.titre).toBe('Code ABC-1234')
    expect(ficheCode('CAR-999')?.titre).toBe('Code CAR-999')
    expect(estCodeCartable('CAR-999')).toBe(false)
    expect(ficheCode('pas un code')).toBeNull()
    expect(bulleCode('CAR-122')).toMatch(/^CAR-122 : Serveur : réponse illisible\./)
  })

  it('ligne de journal et extraction d’un code en tête de texte', () => {
    expect(ligneJournal('CAR-110', 'Serveur : délai')).toBe('[CAR-110] Serveur : délai')
    expect(extraireCode('SRV-101 : nginx arrêté')).toEqual({ code: 'SRV-101', texte: 'nginx arrêté' })
    expect(extraireCode('[SRV-7001] disque plein')).toEqual({ code: 'SRV-7001', texte: 'disque plein' })
    expect(extraireCode('nginx arrêté')).toEqual({ code: null, texte: 'nginx arrêté' })
  })

  it('erreurs Google et Nextcloud : chaque cause a son code, toujours défini', () => {
    expect(codeGoogle('reconnexion')).toBe('CAR-208')
    expect(codeGoogle('inconnue')).toBe('CAR-219')
    expect(codeGoogle('valeur_future')).toBe('CAR-219')
    expect(codeGoogle(undefined)).toBe('CAR-219')
    expect(codeNextcloud('injoignable')).toBe('CAR-304')
    expect(codeNextcloud('???')).toBe('CAR-327')
    for (const c of Object.values(CODES_WOLFRAM)) expect(estCodeCartable(c)).toBe(true)
  })

  it('pastilles Google et Nextcloud', () => {
    expect(codeEtatGoogle({ phase: 'connecte', erreur: null })).toBe('CAR-200')
    expect(codeEtatGoogle({ phase: 'deconnecte', erreur: null })).toBe('CAR-202')
    expect(codeEtatGoogle({ phase: 'erreur', erreur: { code: 'quota', titre: 'x' } })).toBe('CAR-216')
    expect(codeEtatGoogle({ phase: 'connexion', erreur: null })).toBe('CAR-220')
    expect(codeEtatNextcloud({ phase: 'a_reconnecter', erreur: null })).toBe('CAR-303')
    expect(codeEtatNextcloud({ phase: 'attente', erreur: null })).toBe('CAR-328')
  })

  it('encart serveur : un code par état, la cause réelle en échec, le code du relais en alerte', () => {
    const i = { ...INSTANTANE_VIDE }
    expect(codeEncart({ ...i, etat: 'ok' })).toBe('CAR-100')
    expect(codeEncart({ ...i, etat: 'inconnu' })).toBe('CAR-102')
    expect(codeEncart({ ...i, etat: 'hors_tension' })).toBe('CAR-116')
    expect(codeEncart({ ...i, etat: 'hors_tension', codeErreur: 'CAR-110' })).toBe('CAR-110')
    expect(codeEncart({ ...i, etat: 'jeton_refuse' })).toBe('CAR-130')
    expect(codeEncart({ ...i, etat: 'hors_reseau' })).toBe('CAR-131')
    expect(codeEncart({ ...i, etat: 'alerte', donnees: null })).toBe('CAR-101')
    expect(codeEncart({ ...i, etat: 'alerte', donnees: { code_erreur: 'SRV-101' } as never })).toBe('SRV-101')
  })
})
