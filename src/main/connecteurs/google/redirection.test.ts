import { describe, expect, it } from 'vitest'
import { CHEMIN_RETOUR, ouvrirRedirection, pageRetour } from './redirection'
import { ErreurGoogle } from './erreurs'

/**
 * Test du VRAI serveur de redirection : il écoute sur 127.0.0.1 (port libre) et reçoit de vraies requêtes HTTP,
 * comme celles du navigateur après la page de consentement de Google.
 */

const STATE = 'state-de-test-0123456789abcdef'

async function portFerme(redirectUri: string): Promise<boolean> {
  try {
    await fetch(redirectUri, { signal: AbortSignal.timeout(2000) })
    return false
  } catch {
    return true
  }
}

describe('serveur de redirection local', () => {
  it('écoute sur 127.0.0.1, sur un port libre, au chemin de retour', async () => {
    const a = await ouvrirRedirection({ state: STATE })
    const u = new URL(a.redirectUri)
    expect(u.hostname).toBe('127.0.0.1')
    expect(u.pathname).toBe(CHEMIN_RETOUR)
    expect(Number(u.port)).toBeGreaterThan(0)
    a.annuler()
    await expect(a.resultat).rejects.toMatchObject({ code: 'annule' })
  })

  it('reçoit code + state, renvoie la page « Cartable est connecté » puis se ferme', async () => {
    const a = await ouvrirRedirection({ state: STATE })
    const navigateur = fetch(`${a.redirectUri}?state=${STATE}&code=4%2F0Abc-code&scope=openid`)
    const retour = await a.resultat
    expect(retour.code).toBe('4/0Abc-code')
    retour.terminer(true)
    const page = await navigateur
    expect(page.status).toBe(200)
    expect(page.headers.get('content-type')).toContain('text/html')
    expect(page.headers.get('cache-control')).toBe('no-store')
    expect(await page.text()).toContain('Cartable est connecté, tu peux fermer cet onglet')
    expect(await portFerme(a.redirectUri)).toBe(true)
  })

  it('refuse un mauvais state (400) et continue d’attendre le bon', async () => {
    const a = await ouvrirRedirection({ state: STATE })
    let resolu = false
    void a.resultat.then(() => (resolu = true)).catch(() => undefined)

    const mauvais = await fetch(`${a.redirectUri}?state=pirate&code=volé`)
    expect(mauvais.status).toBe(400)
    const sansState = await fetch(`${a.redirectUri}?code=volé`)
    expect(sansState.status).toBe(400)
    // Même une erreur avec un mauvais state ne fait pas échouer la connexion.
    expect((await fetch(`${a.redirectUri}?state=pirate&error=access_denied`)).status).toBe(400)
    await new Promise((r) => setTimeout(r, 20))
    expect(resolu).toBe(false)

    const bon = fetch(`${a.redirectUri}?state=${STATE}&code=le-bon`)
    const retour = await a.resultat
    expect(retour.code).toBe('le-bon')
    retour.terminer(false, 'La connexion n’a pas pu se terminer')
    const page = await bon
    expect(await page.text()).toContain('La connexion n’a pas pu se terminer')
  })

  it('renvoie 404 hors du chemin de retour et pour une autre méthode', async () => {
    const a = await ouvrirRedirection({ state: STATE })
    const base = new URL(a.redirectUri)
    expect((await fetch(`${base.origin}/favicon.ico`)).status).toBe(404)
    expect((await fetch(a.redirectUri, { method: 'POST', body: 'x' })).status).toBe(404)
    a.annuler()
    await expect(a.resultat).rejects.toBeInstanceOf(ErreurGoogle)
  })

  it('erreur renvoyée par Google (bon state) → rejet typé et page d’erreur', async () => {
    const a = await ouvrirRedirection({ state: STATE })
    const page = await fetch(`${a.redirectUri}?state=${STATE}&error=admin_policy_enforced`)
    await expect(a.resultat).rejects.toMatchObject({ code: 'blocage_admin' })
    expect(await page.text()).toContain('Ton lycée bloque les applis extérieures pour ton compte')
    expect(await portFerme(a.redirectUri)).toBe(true)
  })

  it('délai dépassé → rejet « delai » et serveur fermé', async () => {
    const a = await ouvrirRedirection({ state: STATE, delaiMs: 80 })
    await expect(a.resultat).rejects.toMatchObject({ code: 'delai' })
    expect(await portFerme(a.redirectUri)).toBe(true)
  })

  it('la page échappe le HTML', () => {
    expect(pageRetour(false, '<script>alert(1)</script>')).not.toContain('<script>alert')
  })
})
