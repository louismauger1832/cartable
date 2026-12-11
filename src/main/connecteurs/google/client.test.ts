import { describe, expect, it } from 'vitest'
import { serialiserClient, validerFichierClient } from './client'

const BON = {
  installed: {
    client_id: '123456-abcdef.apps.googleusercontent.com',
    project_id: 'cartable-test',
    auth_uri: 'https://accounts.google.com/o/oauth2/auth',
    token_uri: 'https://oauth2.googleapis.com/token',
    client_secret: 'secret-de-test',
    redirect_uris: ['http://localhost']
  }
}

describe('fichier client Google', () => {
  it('accepte un client « Application de bureau » (avec ou sans BOM)', () => {
    const r = validerFichierClient(JSON.stringify(BON))
    expect(r).toEqual({ ok: true, client: { clientId: BON.installed.client_id, clientSecret: 'secret-de-test', projet: 'cartable-test' } })
    expect(validerFichierClient(`﻿${JSON.stringify(BON)}`).ok).toBe(true)
  })

  it('refuse un client « Application Web » avec un message qui dit quoi faire', () => {
    const r = validerFichierClient(JSON.stringify({ web: BON.installed }))
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.message).toContain('Application de bureau')
  })

  it('refuse un JSON invalide, un compte de service, un identifiant ou un secret manquant', () => {
    expect(validerFichierClient('{pas du json').ok).toBe(false)
    expect(validerFichierClient(JSON.stringify({ type: 'service_account' })).ok).toBe(false)
    expect(validerFichierClient(JSON.stringify({ installed: { ...BON.installed, client_id: 'pas-un-id' } })).ok).toBe(false)
    expect(validerFichierClient(JSON.stringify({ installed: { ...BON.installed, client_secret: '' } })).ok).toBe(false)
    expect(validerFichierClient('x'.repeat(70 * 1024)).ok).toBe(false)
  })

  it('n’écrit que l’essentiel, au format de Google (relisible)', () => {
    const r = validerFichierClient(JSON.stringify(BON))
    if (!r.ok) throw new Error('invalide')
    const texte = serialiserClient(r.client)
    expect(JSON.parse(texte)).toEqual({
      installed: { client_id: BON.installed.client_id, client_secret: 'secret-de-test', project_id: 'cartable-test' }
    })
    expect(validerFichierClient(texte)).toEqual(r)
  })
})
