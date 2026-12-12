import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { ErreurGoogle, analyserErreurOAuth, lireErreurOAuth } from './erreurs'
import type { ClientGoogle } from './client'

/**
 * OAuth 2.0 « application de bureau » de Google (logique pure, testée) : PKCE S256, state, URL de consentement,
 * échange du code, renouvellement, révocation, lecture de l'ID token.
 * Les adresses de Google sont fixes ici : celles éventuellement présentes dans le fichier client sont ignorées.
 */

export const URL_CONSENTEMENT = 'https://accounts.google.com/o/oauth2/v2/auth'
export const URL_JETON = 'https://oauth2.googleapis.com/token'
export const URL_REVOCATION = 'https://oauth2.googleapis.com/revoke'

const P = 'https://www.googleapis.com/auth/'

/** Portées demandées en une fois (contrat J3b-1). `calendar.app.created` suffit pour l'agenda dédié « Évaluations ». */
export const PORTEES: readonly string[] = [
  'openid',
  'email',
  'profile',
  `${P}classroom.courses.readonly`,
  `${P}classroom.coursework.me.readonly`,
  `${P}classroom.courseworkmaterials.readonly`,
  `${P}classroom.topics.readonly`,
  // Nom des professeurs seulement (courses.teachers.list) : la liste des élèves n'est jamais demandée.
  `${P}classroom.rosters.readonly`,
  `${P}gmail.modify`,
  `${P}drive.readonly`,
  `${P}calendar.readonly`,
  `${P}calendar.app.created`
]

/** Libellés lisibles des portées « métier » (pour signaler celles décochées par l'utilisateur). */
export const LIBELLES_PORTEES: Readonly<Record<string, string>> = {
  [`${P}classroom.courses.readonly`]: 'Classroom : liste des classes',
  [`${P}classroom.coursework.me.readonly`]: 'Classroom : travaux et devoirs',
  [`${P}classroom.courseworkmaterials.readonly`]: 'Classroom : supports de cours',
  [`${P}classroom.topics.readonly`]: 'Classroom : rubriques',
  [`${P}classroom.rosters.readonly`]: 'Classroom : nom des professeurs',
  [`${P}gmail.modify`]: 'Gmail',
  [`${P}drive.readonly`]: 'Drive',
  [`${P}calendar.readonly`]: 'Agenda : lecture',
  [`${P}calendar.app.created`]: 'Agenda : agenda des évaluations'
}

// ---------- PKCE et state ----------

function base64url(octets: Buffer): string {
  return octets.toString('base64url')
}

/** Vérificateur PKCE : 32 octets aléatoires → 43 caractères base64url (RFC 7636 : 43 à 128). */
export function genererVerifieur(): string {
  return base64url(randomBytes(32))
}

/** Défi PKCE S256 = base64url(SHA-256(vérificateur)). */
export function defiS256(verifieur: string): string {
  return base64url(createHash('sha256').update(verifieur, 'ascii').digest())
}

/** State anti-CSRF : 24 octets aléatoires (32 caractères base64url). */
export function genererState(): string {
  return base64url(randomBytes(24))
}

/** Comparaison à temps constant du state reçu (aucune fuite par le temps de réponse). */
export function stateValide(attendu: string, recu: unknown): boolean {
  if (typeof recu !== 'string') return false
  const a = Buffer.from(attendu)
  const b = Buffer.from(recu)
  return a.length === b.length && a.length > 0 && timingSafeEqual(a, b)
}

// ---------- Page de consentement ----------

export interface ParametresConsentement {
  clientId: string
  redirectUri: string
  state: string
  defi: string
  /** Adresse proposée d'office (reconnexion du même compte). */
  indiceCompte?: string | null
}

export function construireUrlConsentement(p: ParametresConsentement): string {
  const url = new URL(URL_CONSENTEMENT)
  const q = url.searchParams
  q.set('client_id', p.clientId)
  q.set('redirect_uri', p.redirectUri)
  q.set('response_type', 'code')
  q.set('scope', PORTEES.join(' '))
  q.set('state', p.state)
  q.set('code_challenge', p.defi)
  q.set('code_challenge_method', 'S256')
  // Jeton de rafraîchissement garanti à chaque connexion ; choix du compte (compte du lycée, pas le perso).
  q.set('access_type', 'offline')
  q.set('prompt', 'consent select_account')
  if (p.indiceCompte) q.set('login_hint', p.indiceCompte)
  return url.toString()
}

// ---------- Point de jeton ----------

export type Recuperateur = (url: string, init?: RequestInit) => Promise<Response>

export interface ReponseJetons {
  jetonAcces: string
  /** Horodatage (ms) d'expiration du jeton d'accès. */
  expireA: number
  /** Absent lors d'un renouvellement (Google garde le même). */
  jetonRafraichissement: string | null
  portees: string[]
  /** Adresse lue dans l'ID token (connexion seulement). */
  compte: string | null
}

const DELAI_REQUETE_MS = 20_000

async function posterFormulaire(recuperer: Recuperateur, url: string, champs: Record<string, string>): Promise<Response> {
  try {
    return await recuperer(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: new URLSearchParams(champs).toString(),
      signal: AbortSignal.timeout(DELAI_REQUETE_MS)
    })
  } catch (e) {
    const delai = e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError')
    throw new ErreurGoogle('reseau', {
      raison: e instanceof Error ? e.name : 'reseau',
      detail: delai ? 'Google n’a pas répondu à temps. Réessaie.' : undefined
    })
  }
}

async function lireJson(r: Response): Promise<unknown> {
  try {
    return await r.json()
  } catch {
    return null
  }
}

/** Lit l'adresse et l'audience de l'ID token reçu directement de Google (TLS) : pas de vérification de signature. */
export function lireIdToken(idToken: unknown, clientId: string): string | null {
  if (typeof idToken !== 'string') return null
  const parties = idToken.split('.')
  if (parties.length !== 3) return null
  try {
    const charge = JSON.parse(Buffer.from(parties[1], 'base64url').toString('utf-8')) as Record<string, unknown>
    const aud = charge.aud
    const audOk = aud === clientId || (Array.isArray(aud) && aud.includes(clientId))
    const issOk = charge.iss === 'https://accounts.google.com' || charge.iss === 'accounts.google.com'
    if (!audOk || !issOk) return null
    return typeof charge.email === 'string' && charge.email.includes('@') ? charge.email : null
  } catch {
    return null
  }
}

function analyserReponseJetons(corps: unknown, maintenant: number, clientId: string): ReponseJetons {
  const o = (corps && typeof corps === 'object' ? corps : {}) as Record<string, unknown>
  if (typeof o.access_token !== 'string' || !o.access_token) {
    throw new ErreurGoogle('http', { raison: 'reponse_sans_jeton', detail: 'Google a répondu sans jeton d’accès.' })
  }
  const duree = typeof o.expires_in === 'number' && o.expires_in > 0 ? o.expires_in : 3600
  return {
    jetonAcces: o.access_token,
    expireA: maintenant + duree * 1000,
    jetonRafraichissement: typeof o.refresh_token === 'string' && o.refresh_token ? o.refresh_token : null,
    portees: typeof o.scope === 'string' ? o.scope.split(/\s+/).filter(Boolean) : [],
    compte: lireIdToken(o.id_token, clientId)
  }
}

async function appelerPointJeton(
  recuperer: Recuperateur,
  champs: Record<string, string>,
  contexte: 'echange' | 'renouvellement',
  maintenant: number,
  clientId: string
): Promise<ReponseJetons> {
  const r = await posterFormulaire(recuperer, URL_JETON, champs)
  const corps = await lireJson(r)
  if (!r.ok) {
    const brute = lireErreurOAuth(corps)
    if (brute) throw analyserErreurOAuth(brute, contexte)
    if (r.status >= 500) throw new ErreurGoogle('reseau', { statut: r.status, detail: `Google a répondu ${r.status}. Réessaie.` })
    throw new ErreurGoogle(contexte === 'renouvellement' ? 'reconnexion' : 'echange', { statut: r.status, raison: `HTTP ${r.status}` })
  }
  return analyserReponseJetons(corps, maintenant, clientId)
}

export function echangerCode(p: {
  client: ClientGoogle
  code: string
  verifieur: string
  redirectUri: string
  recuperer: Recuperateur
  maintenant: number
}): Promise<ReponseJetons> {
  return appelerPointJeton(
    p.recuperer,
    {
      code: p.code,
      client_id: p.client.clientId,
      client_secret: p.client.clientSecret,
      redirect_uri: p.redirectUri,
      grant_type: 'authorization_code',
      code_verifier: p.verifieur
    },
    'echange',
    p.maintenant,
    p.client.clientId
  )
}

export function renouvelerJeton(p: {
  client: ClientGoogle
  jetonRafraichissement: string
  recuperer: Recuperateur
  maintenant: number
}): Promise<ReponseJetons> {
  return appelerPointJeton(
    p.recuperer,
    {
      client_id: p.client.clientId,
      client_secret: p.client.clientSecret,
      refresh_token: p.jetonRafraichissement,
      grant_type: 'refresh_token'
    },
    'renouvellement',
    p.maintenant,
    p.client.clientId
  )
}

/** Révocation du jeton chez Google. Renvoie false si Google n'a pas pu être joint (l'effacement local a lieu quand même). */
export async function revoquerJeton(recuperer: Recuperateur, jeton: string): Promise<boolean> {
  try {
    const r = await posterFormulaire(recuperer, URL_REVOCATION, { token: jeton })
    // 400 invalid_token : déjà révoqué ou expiré, le résultat est le même.
    return r.ok || r.status === 400
  } catch {
    return false
  }
}

/** Libellés des portées métier non accordées (consentement granulaire : l'utilisateur peut en décocher). */
export function porteesManquantes(accordees: readonly string[]): string[] {
  const ok = new Set(accordees)
  return Object.keys(LIBELLES_PORTEES)
    .filter((p) => !ok.has(p))
    .map((p) => LIBELLES_PORTEES[p])
}
