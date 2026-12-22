import { describe, expect, it } from 'vitest'
import { InvalidCredentials, Invalid2FAKey, Require2FA } from '@blockshub/blocksdirecte'
import { appelBorne, classerErreur, compteDe, ErreurClientED, erreurConnexion, indexCompteEleve } from './client'
import { COMPTE_ELEVE } from './exemples'

/** Erreur nommée comme celles de la bibliothèque qui ne sont pas exportées (BadAnswer2FA, UnsupportedModule…). */
function nommee(nom: string, message = ''): Error {
  const e = new Error(message)
  e.name = nom
  return e
}

describe('traduction des erreurs de BlocksDirecte', () => {
  it('erreurs exportées par la bibliothèque', () => {
    const d = classerErreur(new Require2FA('2FA', 'jeton-de-test'))
    expect([d.type, d.jeton]).toEqual(['double_auth', 'jeton-de-test'])
    expect(classerErreur(new InvalidCredentials('Username or password is invalid.')).type).toBe('identifiants')
    expect(classerErreur(new InvalidCredentials('No token found in this client. Please login first.')).type).toBe('session')
    expect(classerErreur(new Invalid2FAKey('Token is invalid.')).type).toBe('jeton2fa')
  })
  it('erreurs internes, réseau et HTTP', () => {
    expect(classerErreur(nommee('BadAnswer2FA')).type).toBe('reponse')
    expect(classerErreur(nommee('UnsupportedModule')).type).toBe('module')
    expect(classerErreur(nommee('InvalidAccountSelected')).type).toBe('session')
    expect(classerErreur(new TypeError('fetch failed')).type).toBe('reseau')
    expect(classerErreur(new Error("407: Proxy Authentication Required (Received '<html>')")).type).toBe('reseau')
    expect(classerErreur(new Error("400: Bad Request (Received 'secret')")).type).toBe('illisible')
    expect(classerErreur(new Error("400: Bad Request (Received 'secret')")).message).not.toContain('secret')
    expect(classerErreur('bizarre').type).toBe('illisible')
  })
})

describe('appel borné', () => {
  it('console muette pendant l’appel, rétablie après', async () => {
    const avant = console.log
    let pendant: typeof console.log | null = null
    await appelBorne(async () => {
      pendant = console.log
      console.log('ne doit rien écrire')
    })
    expect(pendant).not.toBe(avant)
    expect(console.log).toBe(avant)
  })
  it('délai dépassé → erreur « delai », console rétablie', async () => {
    const avant = console.log
    await expect(appelBorne(() => new Promise(() => undefined), 20)).rejects.toMatchObject({ type: 'delai' })
    expect(console.log).toBe(avant)
  })
  it('erreur traduite', async () => {
    await expect(appelBorne(() => Promise.reject(new Require2FA('x', 'j')))).rejects.toBeInstanceOf(ErreurClientED)
  })
})

describe('compte', () => {
  it('compte élève choisi dans la liste', () => {
    expect(indexCompteEleve([{ typeCompte: '1' }, COMPTE_ELEVE])).toBe(1)
    expect(indexCompteEleve([{ typeCompte: '1' }])).toBe(-1)
    expect(indexCompteEleve(undefined)).toBe(-1)
    expect(compteDe(COMPTE_ELEVE)).toEqual({ nom: 'Camille EXEMPLE', classe: 'Terminale G1', etablissement: 'Lycée Fictif' })
    expect(compteDe({})).toEqual({ nom: 'Élève', classe: null, etablissement: null })
  })
})

describe('connexion sans données', () => {
  it('TypeError non réseau (data absent) → refus CAR-618 ; erreur réseau inchangée', () => {
    const r = erreurConnexion(new TypeError("Cannot read properties of undefined (reading 'accounts')"))
    expect(r).toBeInstanceOf(ErreurClientED)
    expect((r as ErreurClientED).type).toBe('refus')
    const reseau = new TypeError('fetch failed')
    expect(erreurConnexion(reseau)).toBe(reseau)
    expect(classerErreur(erreurConnexion(reseau)).type).toBe('reseau')
  })
})
