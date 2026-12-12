import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SessionGoogle } from './session'
import { creerStockageGoogle, type Chiffreur, type StockageGoogle } from './stockage'
import { URL_JETON, URL_REVOCATION, defiS256, type Recuperateur } from './oauth'
import { creerRequeteGoogle } from './requete'
import type { EtatGoogle } from '../../../shared/connecteurs'

/**
 * Session Google avec un faux point de jeton (aucun appel à Google), un stockage réel dans un dossier temporaire
 * et un chiffrement simulé. La connexion passe par le vrai serveur de redirection sur 127.0.0.1.
 */

const CLIENT_JSON = JSON.stringify({
  installed: { client_id: '42-test.apps.googleusercontent.com', client_secret: 'secret-de-test', project_id: 'cartable-test' }
})
const TOUTES =
  'openid https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/classroom.courses.readonly ' +
  'https://www.googleapis.com/auth/classroom.coursework.me.readonly https://www.googleapis.com/auth/classroom.courseworkmaterials.readonly ' +
  'https://www.googleapis.com/auth/classroom.topics.readonly https://www.googleapis.com/auth/classroom.rosters.readonly https://www.googleapis.com/auth/gmail.modify ' +
  'https://www.googleapis.com/auth/drive.readonly https://www.googleapis.com/auth/calendar.readonly ' +
  'https://www.googleapis.com/auth/calendar.app.created'

const chiffreur: Chiffreur = {
  disponible: () => true,
  chiffrer: (t) => Buffer.from(`SIM:${Buffer.from(t).toString('base64')}`),
  dechiffrer: (b) => Buffer.from(b.toString().slice(4), 'base64').toString()
}

function idToken(email: string): string {
  const b = (o: unknown): string => Buffer.from(JSON.stringify(o)).toString('base64url')
  return `${b({ alg: 'RS256' })}.${b({ aud: '42-test.apps.googleusercontent.com', iss: 'https://accounts.google.com', email })}.sig`
}

function json(statut: number, corps: unknown): Response {
  return new Response(JSON.stringify(corps), { status: statut, headers: { 'Content-Type': 'application/json' } })
}

interface Appel {
  url: string
  corps: URLSearchParams
}

let dossier: string
let stockage: StockageGoogle
let maintenant: number
let appels: Appel[]
/** Réponse du faux point de jeton au renouvellement (modifiable par test). */
let reponseRenouvellement: () => Response

function faux(extra?: (url: string, init?: RequestInit) => Response | null): Recuperateur {
  return async (url, init) => {
    const corps = new URLSearchParams(typeof init?.body === 'string' ? init.body : '')
    appels.push({ url, corps })
    const special = extra?.(url, init)
    if (special) return special
    if (url === URL_REVOCATION) return json(200, {})
    if (url === URL_JETON && corps.get('grant_type') === 'refresh_token') {
      // Laisse le temps à des appels concurrents d'arriver pendant le renouvellement.
      await new Promise((r) => setTimeout(r, 10))
      return reponseRenouvellement()
    }
    return json(404, {})
  }
}

let nAcces = 0
function session(recuperer: Recuperateur, ouvrirNavigateur: (url: string) => Promise<void> = async () => undefined): SessionGoogle {
  return new SessionGoogle({ stockage, recuperer, ouvrirNavigateur, maintenant: () => maintenant, delaiConnexionMs: 2000 })
}

beforeEach(() => {
  dossier = mkdtempSync(join(tmpdir(), 'cartable-test-session-'))
  stockage = creerStockageGoogle({ cheminClient: join(dossier, 'c.json'), cheminConnexion: join(dossier, 'j.json'), chiffreur })
  maintenant = 1_000_000
  appels = []
  nAcces = 0
  reponseRenouvellement = () => json(200, { access_token: `acces-${++nAcces}`, expires_in: 3600, scope: TOUTES })
})
afterEach(() => {
  rmSync(dossier, { recursive: true, force: true })
})

async function connecteDirectement(s: SessionGoogle): Promise<void> {
  await s.importerClient(CLIENT_JSON)
  stockage.ecrireConnexion({ jetonRafraichissement: 'rafraichissement-1', compte: 'louis@lycee.fr', portees: TOUTES.split(' ') })
}

describe('état', () => {
  it('non configuré → déconnecté → connecté', async () => {
    const s = session(faux())
    expect(s.etat().phase).toBe('non_configure')
    await s.importerClient(CLIENT_JSON)
    expect(s.etat()).toMatchObject({ phase: 'deconnecte', projet: 'cartable-test', compte: null })
    stockage.ecrireConnexion({ jetonRafraichissement: 'r', compte: 'louis@lycee.fr', portees: TOUTES.split(' ') })
    expect(s.etat()).toMatchObject({ phase: 'connecte', compte: 'louis@lycee.fr', porteesManquantes: [] })
  })

  it('l’état ne contient jamais de jeton ni le secret du client', async () => {
    const s = session(faux())
    await connecteDirectement(s)
    await s.obtenirJeton()
    const texte = JSON.stringify(s.etat())
    expect(texte).not.toContain('rafraichissement-1')
    expect(texte).not.toContain('acces-1')
    expect(texte).not.toContain('secret-de-test')
  })

  it('fichier client invalide → erreur client_invalide, rien d’enregistré', async () => {
    const s = session(faux())
    await expect(s.importerClient('{"web":{}}')).rejects.toMatchObject({ code: 'client_invalide' })
    expect(s.etat().phase).toBe('non_configure')
  })
})

describe('renouvellement du jeton d’accès', () => {
  it('garde le jeton en mémoire tant qu’il est valide, le renouvelle 60 s avant l’expiration', async () => {
    const s = session(faux())
    await connecteDirectement(s)
    expect(await s.obtenirJeton()).toBe('acces-1')
    expect(await s.obtenirJeton()).toBe('acces-1')
    expect(appels.filter((a) => a.url === URL_JETON)).toHaveLength(1)
    expect(appels[0].corps.get('refresh_token')).toBe('rafraichissement-1')

    maintenant += 3600_000 - 61_000
    expect(await s.obtenirJeton()).toBe('acces-1')
    maintenant += 2_000 // moins de 60 s avant l'expiration
    expect(await s.obtenirJeton()).toBe('acces-2')
    expect(await s.obtenirJeton(true)).toBe('acces-3')
  })

  it('plusieurs demandes en même temps → un seul renouvellement', async () => {
    const s = session(faux())
    await connecteDirectement(s)
    const jetons = await Promise.all([s.obtenirJeton(), s.obtenirJeton(), s.obtenirJeton()])
    expect(jetons).toEqual(['acces-1', 'acces-1', 'acces-1'])
    expect(appels.filter((a) => a.url === URL_JETON)).toHaveLength(1)
  })

  it('jeton de rafraîchissement expiré (7 jours en mode test) → « Reconnecte Google », jeton effacé, adresse gardée', async () => {
    const s = session(faux())
    await connecteDirectement(s)
    const etats: EtatGoogle[] = []
    s.surChangement((e) => etats.push(e))
    reponseRenouvellement = () => json(400, { error: 'invalid_grant', error_description: 'Token has been expired or revoked.' })
    await expect(s.obtenirJeton()).rejects.toMatchObject({ code: 'reconnexion' })
    expect(stockage.lireConnexion()).toBeNull()
    expect(s.etat()).toMatchObject({ phase: 'erreur', compte: 'louis@lycee.fr', erreur: { code: 'reconnexion', titre: 'Reconnecte Google' } })
    expect(etats.at(-1)?.phase).toBe('erreur')
    // Les appels suivants échouent tout de suite, sans requête.
    const n = appels.length
    await expect(s.obtenirJeton()).rejects.toMatchObject({ code: 'reconnexion' })
    expect(appels).toHaveLength(n)
  })

  it('réseau en panne → erreur signalée mais connexion gardée', async () => {
    const s = session(faux(() => { throw new TypeError('fetch failed') }))
    await connecteDirectement(s)
    await expect(s.obtenirJeton()).rejects.toMatchObject({ code: 'reseau' })
    expect(s.etat()).toMatchObject({ phase: 'connecte', erreur: { code: 'reseau' } })
    expect(stockage.lireConnexion()).not.toBeNull()
  })

  it('un nouveau jeton de rafraîchissement renvoyé par Google est enregistré (chiffré)', async () => {
    const s = session(faux())
    await connecteDirectement(s)
    reponseRenouvellement = () => json(200, { access_token: 'a', expires_in: 3600, refresh_token: 'rafraichissement-2', scope: TOUTES })
    await s.obtenirJeton()
    expect(stockage.lireConnexion()?.jetonRafraichissement).toBe('rafraichissement-2')
  })

  it('sans fichier client ou sans connexion → erreurs typées', async () => {
    const s = session(faux())
    await expect(s.obtenirJeton()).rejects.toMatchObject({ code: 'non_configure' })
    await s.importerClient(CLIENT_JSON)
    await expect(s.obtenirJeton()).rejects.toMatchObject({ code: 'non_connecte' })
  })
})

describe('déconnexion', () => {
  it('efface localement puis révoque chez Google', async () => {
    const s = session(faux())
    await connecteDirectement(s)
    await s.obtenirJeton()
    expect(await s.deconnecter()).toBe(true)
    expect(stockage.lireConnexion()).toBeNull()
    const revocation = appels.find((a) => a.url === URL_REVOCATION)
    expect(revocation?.corps.get('token')).toBe('rafraichissement-1')
    expect(s.etat().phase).toBe('deconnecte')
    await expect(s.obtenirJeton()).rejects.toMatchObject({ code: 'non_connecte' })
  })

  it('changer de fichier client (autre identifiant) déconnecte', async () => {
    const s = session(faux())
    await connecteDirectement(s)
    await s.importerClient(CLIENT_JSON.replace('42-test', '43-autre'))
    expect(stockage.lireConnexion()).toBeNull()
    expect(s.etat().phase).toBe('deconnecte')
  })
})

describe('connexion complète (navigateur simulé, vraie redirection 127.0.0.1)', () => {
  /** « Navigateur » : lit l'URL de consentement puis appelle la redirection locale, comme Google après l'accord. */
  function navigateur(parametres: (q: URLSearchParams) => string): { ouvrir: (url: string) => Promise<void>; page: () => Promise<string>; url: () => URL } {
    let page: Promise<string> = Promise.resolve('')
    let vue: URL | null = null
    return {
      ouvrir: async (url) => {
        vue = new URL(url)
        const q = vue.searchParams
        // Pas d'attente ici : le vrai navigateur reçoit la page plus tard, après l'échange du code.
        page = fetch(`${q.get('redirect_uri')}?${parametres(q)}`).then((r) => r.text())
      },
      page: () => page,
      url: () => vue!
    }
  }

  it('code reçu → échange avec le bon vérificateur PKCE → connecté avec l’adresse du compte', async () => {
    let verifieurRecu = ''
    const nav = navigateur((q) => `state=${q.get('state')}&code=code-autorisation&scope=x`)
    const recuperer = faux((url, init) => {
      const corps = new URLSearchParams(String(init?.body))
      if (url !== URL_JETON || corps.get('grant_type') !== 'authorization_code') return null
      verifieurRecu = corps.get('code_verifier') ?? ''
      return json(200, {
        access_token: 'acces-connexion',
        expires_in: 3600,
        refresh_token: 'rafraichissement-connexion',
        scope: TOUTES,
        id_token: idToken('louis@lycee.fr')
      })
    })
    const s = session(recuperer, nav.ouvrir)
    await s.importerClient(CLIENT_JSON)
    const phases: string[] = []
    s.surChangement((e) => phases.push(e.phase))
    await s.connecter()

    const q = nav.url().searchParams
    expect(defiS256(verifieurRecu)).toBe(q.get('code_challenge'))
    expect(appels.find((a) => a.corps.get('grant_type') === 'authorization_code')?.corps.get('redirect_uri')).toBe(q.get('redirect_uri'))
    expect(phases).toContain('connexion')
    expect(s.etat()).toMatchObject({ phase: 'connecte', compte: 'louis@lycee.fr', erreur: null })
    expect(await s.obtenirJeton()).toBe('acces-connexion')
    expect(stockage.lireConnexion()?.jetonRafraichissement).toBe('rafraichissement-connexion')
    expect(await nav.page()).toContain('Cartable est connecté, tu peux fermer cet onglet')
  })

  it('compte non testeur → erreur « testeur manquant » dans l’état', async () => {
    const description = encodeURIComponent('The app is currently being tested, and can only be accessed by developer-approved testers.')
    const nav = navigateur((q) => `state=${q.get('state')}&error=access_denied&error_description=${description}`)
    const s = session(faux(), nav.ouvrir)
    await s.importerClient(CLIENT_JSON)
    await expect(s.connecter()).rejects.toMatchObject({ code: 'testeur_manquant' })
    expect(s.etat()).toMatchObject({ phase: 'erreur', erreur: { code: 'testeur_manquant' } })
  })

  it('annulation pendant l’attente → aucune erreur affichée', async () => {
    const s = session(faux(), async () => undefined)
    await s.importerClient(CLIENT_JSON)
    const connexion = s.connecter()
    await new Promise((r) => setTimeout(r, 20))
    expect(s.etat().phase).toBe('connexion')
    s.annuler()
    await expect(connexion).rejects.toMatchObject({ code: 'annule' })
    expect(s.etat()).toMatchObject({ phase: 'deconnecte', erreur: null })
  })
})

describe('requeteGoogle', () => {
  it('ajoute le jeton, renouvelle une fois sur 401 puis réessaie', async () => {
    const s = session(faux())
    await connecteDirectement(s)
    const vus: string[] = []
    let n401 = 0
    const api: Recuperateur = async (_url, init) => {
      const auth = new Headers(init?.headers).get('authorization') ?? ''
      vus.push(auth)
      if (n401++ === 0) return json(401, { error: { code: 401, status: 'UNAUTHENTICATED' } })
      return json(200, { courses: [{ id: '1' }, { id: '2' }] })
    }
    const requete = creerRequeteGoogle((forcer) => s.obtenirJeton(forcer), api)
    const r = await requete('https://classroom.googleapis.com/v1/courses?pageSize=5')
    expect(await r.json()).toEqual({ courses: [{ id: '1' }, { id: '2' }] })
    expect(vus).toEqual(['Bearer acces-1', 'Bearer acces-2'])
  })

  it('deux 401 de suite → « Reconnecte Google » ; 403 SERVICE_DISABLED → API à activer', async () => {
    const s = session(faux())
    await connecteDirectement(s)
    const toujours401 = creerRequeteGoogle((f) => s.obtenirJeton(f), async () => json(401, {}))
    await expect(toujours401('https://classroom.googleapis.com/v1/courses')).rejects.toMatchObject({ code: 'reconnexion' })
    const desactivee = creerRequeteGoogle(
      (f) => s.obtenirJeton(f),
      async () => json(403, { error: { message: 'Google Classroom API has not been used in project 1', details: [{ reason: 'SERVICE_DISABLED' }] } })
    )
    await expect(desactivee('https://classroom.googleapis.com/v1/courses')).rejects.toMatchObject({ code: 'api_desactivee' })
  })

  it('n’envoie jamais le jeton hors de *.googleapis.com en HTTPS', async () => {
    const s = session(faux())
    await connecteDirectement(s)
    let appele = false
    const requete = creerRequeteGoogle((f) => s.obtenirJeton(f), async () => {
      appele = true
      return json(200, {})
    })
    for (const url of ['https://exemple.fr/v1', 'http://classroom.googleapis.com/v1', 'https://googleapis.com.pirate.fr/x']) {
      await expect(requete(url)).rejects.toMatchObject({ code: 'inconnue' })
    }
    expect(appele).toBe(false)
  })
})
