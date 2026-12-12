import { describe, expect, it } from 'vitest'
import {
  PORTEES,
  URL_CONSENTEMENT,
  URL_JETON,
  URL_REVOCATION,
  construireUrlConsentement,
  defiS256,
  echangerCode,
  genererState,
  genererVerifieur,
  lireIdToken,
  porteesManquantes,
  renouvelerJeton,
  revoquerJeton,
  stateValide,
  type Recuperateur
} from './oauth'
import { ErreurGoogle } from './erreurs'
import type { ClientGoogle } from './client'

const CLIENT: ClientGoogle = { clientId: '123-abc.apps.googleusercontent.com', clientSecret: 'secret-de-test', projet: 'cartable-test' }

function idToken(charge: Record<string, unknown>): string {
  const b = (o: unknown): string => Buffer.from(JSON.stringify(o)).toString('base64url')
  return `${b({ alg: 'RS256' })}.${b(charge)}.signature`
}

function reponse(statut: number, corps: unknown): Response {
  return new Response(JSON.stringify(corps), { status: statut, headers: { 'Content-Type': 'application/json' } })
}

describe('PKCE S256', () => {
  it('donne le défi du vecteur officiel de la RFC 7636 (annexe B)', () => {
    expect(defiS256('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM')
  })

  it('génère un vérificateur base64url de 43 caractères, différent à chaque fois', () => {
    const a = genererVerifieur()
    const b = genererVerifieur()
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(a).not.toBe(b)
    expect(defiS256(a)).toMatch(/^[A-Za-z0-9_-]{43}$/)
  })
})

describe('state', () => {
  it('est aléatoire, en base64url', () => {
    const s = genererState()
    expect(s).toMatch(/^[A-Za-z0-9_-]{32}$/)
    expect(genererState()).not.toBe(s)
  })

  it('n’accepte que la valeur exacte', () => {
    const s = genererState()
    expect(stateValide(s, s)).toBe(true)
    expect(stateValide(s, s.slice(1))).toBe(false)
    expect(stateValide(s, `${s.slice(0, -1)}x`)).toBe(s.endsWith('x'))
    expect(stateValide(s, null)).toBe(false)
    expect(stateValide(s, '')).toBe(false)
    expect(stateValide('', '')).toBe(false)
  })
})

describe('URL de consentement', () => {
  const url = new URL(
    construireUrlConsentement({
      clientId: CLIENT.clientId,
      redirectUri: 'http://127.0.0.1:54321/oauth2callback',
      state: 'etat-aleatoire',
      defi: 'defi-pkce',
      indiceCompte: 'louis@lycee.fr'
    })
  )
  const q = url.searchParams

  it('vise la page de consentement de Google', () => {
    expect(`${url.origin}${url.pathname}`).toBe(URL_CONSENTEMENT)
  })

  it('contient client, redirection, code, PKCE S256, state, accès hors ligne et choix du compte', () => {
    expect(q.get('client_id')).toBe(CLIENT.clientId)
    expect(q.get('redirect_uri')).toBe('http://127.0.0.1:54321/oauth2callback')
    expect(q.get('response_type')).toBe('code')
    expect(q.get('code_challenge')).toBe('defi-pkce')
    expect(q.get('code_challenge_method')).toBe('S256')
    expect(q.get('state')).toBe('etat-aleatoire')
    expect(q.get('access_type')).toBe('offline')
    expect(q.get('prompt')).toContain('consent')
    expect(q.get('prompt')).toContain('select_account')
    expect(q.get('login_hint')).toBe('louis@lycee.fr')
    expect(q.has('client_secret')).toBe(false)
  })

  it('demande toutes les portées du contrat, en une fois', () => {
    const portees = (q.get('scope') ?? '').split(' ')
    const attendues = [
      'openid',
      'email',
      'profile',
      'https://www.googleapis.com/auth/classroom.courses.readonly',
      'https://www.googleapis.com/auth/classroom.coursework.me.readonly',
      'https://www.googleapis.com/auth/classroom.courseworkmaterials.readonly',
      'https://www.googleapis.com/auth/classroom.topics.readonly',
      'https://www.googleapis.com/auth/classroom.rosters.readonly',
      'https://www.googleapis.com/auth/gmail.modify',
      'https://www.googleapis.com/auth/drive.readonly',
      'https://www.googleapis.com/auth/calendar.readonly',
      'https://www.googleapis.com/auth/calendar.app.created'
    ]
    expect(portees.sort()).toEqual([...attendues].sort())
    expect(PORTEES).toHaveLength(attendues.length)
  })

  it('sans indice de compte, pas de login_hint', () => {
    const u = new URL(construireUrlConsentement({ clientId: 'x', redirectUri: 'http://127.0.0.1:1/', state: 's', defi: 'd' }))
    expect(u.searchParams.has('login_hint')).toBe(false)
  })
})

describe('ID token', () => {
  it('lit l’adresse si l’audience et l’émetteur sont bons', () => {
    expect(lireIdToken(idToken({ aud: CLIENT.clientId, iss: 'https://accounts.google.com', email: 'louis@lycee.fr' }), CLIENT.clientId)).toBe(
      'louis@lycee.fr'
    )
  })
  it('refuse une autre audience, un autre émetteur ou un jeton mal formé', () => {
    expect(lireIdToken(idToken({ aud: 'autre', iss: 'https://accounts.google.com', email: 'a@b.c' }), CLIENT.clientId)).toBeNull()
    expect(lireIdToken(idToken({ aud: CLIENT.clientId, iss: 'https://pirate.example', email: 'a@b.c' }), CLIENT.clientId)).toBeNull()
    expect(lireIdToken('pas-un-jwt', CLIENT.clientId)).toBeNull()
    expect(lireIdToken(undefined, CLIENT.clientId)).toBeNull()
  })
})

describe('portées manquantes', () => {
  it('liste les autorisations métier décochées', () => {
    const toutes = PORTEES.filter((p) => p.startsWith('https://'))
    expect(porteesManquantes(toutes)).toEqual([])
    const sansGmail = toutes.filter((p) => !p.endsWith('gmail.modify'))
    expect(porteesManquantes(sansGmail)).toEqual(['Gmail'])
    const sansProfesseurs = toutes.filter((p) => !p.endsWith('classroom.rosters.readonly'))
    expect(porteesManquantes(sansProfesseurs)).toEqual(['Classroom : nom des professeurs'])
  })
})

describe('point de jeton', () => {
  it('échange le code avec le vérificateur PKCE, à l’adresse fixe de Google', async () => {
    let recu: { url: string; corps: URLSearchParams } | null = null
    const recuperer: Recuperateur = async (url, init) => {
      recu = { url, corps: new URLSearchParams(String(init?.body)) }
      return reponse(200, {
        access_token: 'acces-1',
        expires_in: 3599,
        refresh_token: 'rafraichissement-1',
        scope: 'openid https://www.googleapis.com/auth/gmail.modify',
        id_token: idToken({ aud: CLIENT.clientId, iss: 'accounts.google.com', email: 'louis@lycee.fr' })
      })
    }
    const r = await echangerCode({ client: CLIENT, code: 'code-1', verifieur: 'verif-1', redirectUri: 'http://127.0.0.1:9/cb', recuperer, maintenant: 1000 })
    expect(recu!.url).toBe(URL_JETON)
    expect(Object.fromEntries(recu!.corps)).toEqual({
      code: 'code-1',
      client_id: CLIENT.clientId,
      client_secret: CLIENT.clientSecret,
      redirect_uri: 'http://127.0.0.1:9/cb',
      grant_type: 'authorization_code',
      code_verifier: 'verif-1'
    })
    expect(r).toEqual({
      jetonAcces: 'acces-1',
      expireA: 1000 + 3599 * 1000,
      jetonRafraichissement: 'rafraichissement-1',
      portees: ['openid', 'https://www.googleapis.com/auth/gmail.modify'],
      compte: 'louis@lycee.fr'
    })
  })

  it('renouvelle avec le jeton de rafraîchissement', async () => {
    let corps: URLSearchParams | null = null
    const recuperer: Recuperateur = async (_url, init) => {
      corps = new URLSearchParams(String(init?.body))
      return reponse(200, { access_token: 'acces-2', expires_in: 3600 })
    }
    const r = await renouvelerJeton({ client: CLIENT, jetonRafraichissement: 'rafraichissement-1', recuperer, maintenant: 0 })
    expect(corps!.get('grant_type')).toBe('refresh_token')
    expect(corps!.get('refresh_token')).toBe('rafraichissement-1')
    expect(r.jetonAcces).toBe('acces-2')
    expect(r.jetonRafraichissement).toBeNull()
  })

  it('invalid_grant au renouvellement → « Reconnecte Google » ; à l’échange → échec de l’échange', async () => {
    const recuperer: Recuperateur = async () => reponse(400, { error: 'invalid_grant', error_description: 'Token has been expired or revoked.' })
    await expect(renouvelerJeton({ client: CLIENT, jetonRafraichissement: 'x', recuperer, maintenant: 0 })).rejects.toMatchObject({
      code: 'reconnexion',
      titre: 'Reconnecte Google'
    })
    await expect(echangerCode({ client: CLIENT, code: 'c', verifieur: 'v', redirectUri: 'r', recuperer, maintenant: 0 })).rejects.toMatchObject({
      code: 'echange'
    })
  })

  it('réseau en panne → erreur « reseau » typée', async () => {
    const recuperer: Recuperateur = async () => {
      throw new TypeError('fetch failed')
    }
    const e = await renouvelerJeton({ client: CLIENT, jetonRafraichissement: 'x', recuperer, maintenant: 0 }).catch((x: unknown) => x)
    expect(e).toBeInstanceOf(ErreurGoogle)
    expect((e as ErreurGoogle).code).toBe('reseau')
  })

  it('révoque à l’adresse de Google ; 400 (déjà révoqué) compte comme réussi', async () => {
    const urls: string[] = []
    const ok: Recuperateur = async (url) => {
      urls.push(url)
      return reponse(200, {})
    }
    expect(await revoquerJeton(ok, 'jeton')).toBe(true)
    expect(urls).toEqual([URL_REVOCATION])
    expect(await revoquerJeton(async () => reponse(400, { error: 'invalid_token' }), 'jeton')).toBe(true)
    expect(
      await revoquerJeton(async () => {
        throw new TypeError('hors ligne')
      }, 'jeton')
    ).toBe(false)
  })
})
