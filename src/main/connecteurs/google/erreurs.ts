import type { CodeErreurGoogle, ErreurAffichee } from '../../../shared/connecteurs'
import { codeGoogle } from '../../../shared/codes'
import { signalerCode } from '../../codes'

/**
 * Erreurs Google typées (logique pure, testée) : analyse des erreurs OAuth (retour du navigateur, point de jeton)
 * et des erreurs des API (Classroom, Gmail…), messages lisibles en français.
 * Rien ici ne contient de jeton : seuls les codes et descriptions renvoyés par Google sont lus.
 */

export class ErreurGoogle extends Error {
  readonly code: CodeErreurGoogle
  readonly titre: string
  readonly detail?: string
  /** Statut HTTP, pour les erreurs des API. */
  readonly statut?: number
  /** Raison brute renvoyée par Google (`admin_policy_enforced`, `accessNotConfigured`…), pour le journal. */
  readonly raison?: string

  constructor(code: CodeErreurGoogle, options: { detail?: string; titre?: string; statut?: number; raison?: string } = {}) {
    const titre = options.titre ?? TITRES[code]
    super(`${code}${options.raison ? ` (${options.raison})` : ''}`)
    this.name = 'ErreurGoogle'
    this.code = code
    this.titre = titre
    this.detail = options.detail ?? DETAILS[code]
    this.statut = options.statut
    this.raison = options.raison
  }

  /** Erreur montrée à l'écran : écrite au journal avec son code `CAR-2xx` (sans doublon rapproché, J5c). */
  affichee(): ErreurAffichee {
    signalerCode(codeGoogle(this.code), `Google : ${this.titre} (${this.message}${this.statut ? `, HTTP ${this.statut}` : ''})`)
    return this.detail ? { code: this.code, titre: this.titre, detail: this.detail } : { code: this.code, titre: this.titre }
  }
}

const TITRES: Record<CodeErreurGoogle, string> = {
  non_configure: 'Importe d’abord le fichier client Google',
  non_connecte: 'Google n’est pas connecté',
  refus: 'Connexion refusée',
  blocage_admin: 'Ton lycée bloque les applis extérieures pour ton compte',
  testeur_manquant: 'Ton compte n’est pas dans la liste des testeurs',
  client_invalide: 'Google refuse ce fichier client',
  portee: 'Autorisation refusée par Google',
  reconnexion: 'Reconnecte Google',
  echange: 'La connexion n’a pas pu se terminer',
  delai: 'Pas de réponse de Google après 5 minutes',
  annule: 'Connexion annulée',
  reseau: 'Google est injoignable',
  api_desactivee: 'API non activée dans ton projet Google Cloud',
  api_bloquee_admin: 'Ton lycée a désactivé ce service pour les applis',
  permission: 'Accès refusé par Google',
  quota: 'Trop de requêtes, réessaie dans un moment',
  chiffrement: 'Chiffrement Windows indisponible',
  http: 'Réponse inattendue de Google',
  inconnue: 'Erreur inattendue'
}

const DETAILS: Partial<Record<CodeErreurGoogle, string>> = {
  non_configure: 'Paramètres > Connecteurs > Google : importe le fichier JSON du client « Application de bureau ».',
  non_connecte: 'Clique sur « Connecter » dans Paramètres > Connecteurs.',
  refus: 'Tu as refusé l’accès sur la page Google. Recommence et accepte toutes les autorisations.',
  blocage_admin:
    'L’administrateur Google du lycée n’autorise pas Cartable pour ton compte. Il peut l’autoriser (en lui donnant ' +
    'l’identifiant du client OAuth) ; sinon, Cartable ne pourra pas lire Classroom avec ce compte.',
  testeur_manquant:
    'L’appli Google Cloud est en mode « Test » : ajoute ton adresse dans Écran de consentement OAuth > Utilisateurs ' +
    'test, puis reconnecte-toi.',
  client_invalide:
    'Il faut un identifiant OAuth de type « Application de bureau », encore actif. Crée-le dans Google Cloud puis ' +
    'importe de nouveau son fichier JSON.',
  portee: 'Google a refusé une des autorisations demandées. Vérifie que les API sont activées dans ton projet.',
  reconnexion:
    'L’autorisation a expiré ou a été retirée (en mode « Test », Google la limite à 7 jours). Clique sur « Connecter ».',
  echange: 'Google n’a pas accepté le code de connexion. Recommence.',
  delai:
    'Si la page Google affichait « Accès bloqué », ton lycée bloque peut-être l’appli ou ton compte n’est pas testeur. ' +
    'Sinon, recommence et termine la connexion dans le navigateur.',
  reseau: 'Vérifie ta connexion à Internet puis réessaie.',
  chiffrement: 'Windows ne peut pas chiffrer le jeton : la connexion ne peut pas être gardée sur ce PC.'
}

/** Raccourci : erreur affichable depuis n'importe quelle exception. */
export function versErreurGoogle(e: unknown): ErreurGoogle {
  if (e instanceof ErreurGoogle) return e
  if (e instanceof Error && (e.name === 'AbortError' || e.name === 'TimeoutError')) {
    return new ErreurGoogle('reseau', { detail: 'Google n’a pas répondu à temps. Réessaie.' })
  }
  if (e instanceof TypeError) return new ErreurGoogle('reseau', { raison: e.message })
  return new ErreurGoogle('inconnue', { raison: e instanceof Error ? e.message : String(e) })
}

// ---------- Erreurs OAuth (retour du navigateur et point de jeton) ----------

export interface ErreurOAuthBrute {
  error: string
  error_description?: string
  error_subtype?: string
}

/** Contexte de l'erreur : `invalid_grant` ne veut pas dire la même chose à l'échange du code et au renouvellement. */
export type ContexteOAuth = 'consentement' | 'echange' | 'renouvellement'

const MOTIFS_ADMIN = /admin|policy|polic|administrat|org_internal|not allowed by your organi|organization|organisation|domain/i
const MOTIFS_TESTEUR = /verification process|not completed the google verification|developer-approved tester|test user|testeur|tester|has not been verified/i

export function analyserErreurOAuth(brute: ErreurOAuthBrute, contexte: ContexteOAuth): ErreurGoogle {
  const code = brute.error.trim().toLowerCase()
  const texte = `${brute.error_subtype ?? ''} ${brute.error_description ?? ''}`
  const raison = brute.error_subtype ? `${code}/${brute.error_subtype}` : code

  if (code === 'admin_policy_enforced' || code === 'org_internal' || code === 'disallowed_useragent_admin') {
    return new ErreurGoogle('blocage_admin', { raison })
  }
  if (code === 'access_denied') {
    if (MOTIFS_TESTEUR.test(texte)) return new ErreurGoogle('testeur_manquant', { raison })
    if (MOTIFS_ADMIN.test(texte)) return new ErreurGoogle('blocage_admin', { raison })
    return new ErreurGoogle('refus', { raison })
  }
  if (code === 'invalid_grant') {
    if (contexte === 'renouvellement') return new ErreurGoogle('reconnexion', { raison })
    return new ErreurGoogle('echange', { raison })
  }
  if (
    code === 'invalid_client' ||
    code === 'unauthorized_client' ||
    code === 'redirect_uri_mismatch' ||
    code === 'deleted_client' ||
    code === 'invalid_request'
  ) {
    // Un client supprimé pendant un renouvellement oblige aussi à reconnecter après réimport.
    return new ErreurGoogle('client_invalide', { raison })
  }
  if (code === 'invalid_scope' || code === 'restricted_client') return new ErreurGoogle('portee', { raison })
  if (MOTIFS_ADMIN.test(texte)) return new ErreurGoogle('blocage_admin', { raison })
  return new ErreurGoogle(contexte === 'renouvellement' ? 'reconnexion' : 'inconnue', {
    raison,
    detail: brute.error_description || undefined
  })
}

/** Lit un corps d'erreur du point de jeton (`{ error, error_description }`), sans jamais lever. */
export function lireErreurOAuth(corps: unknown): ErreurOAuthBrute | null {
  if (!corps || typeof corps !== 'object') return null
  const o = corps as Record<string, unknown>
  if (typeof o.error !== 'string' || !o.error) return null
  return {
    error: o.error,
    error_description: typeof o.error_description === 'string' ? o.error_description : undefined,
    error_subtype: typeof o.error_subtype === 'string' ? o.error_subtype : undefined
  }
}

// ---------- Erreurs des API Google (Classroom, Gmail, Drive, Agenda) ----------

interface CorpsErreurApi {
  error?: {
    code?: number
    message?: string
    status?: string
    errors?: Array<{ reason?: string; message?: string }>
    details?: Array<{ reason?: string; metadata?: Record<string, string> }>
  }
}

/** Nom lisible d'une API depuis son domaine (`classroom.googleapis.com` → « Google Classroom »). */
function nomApi(service: string | undefined, message: string): string {
  const texte = `${service ?? ''} ${message}`.toLowerCase()
  if (texte.includes('classroom')) return 'Google Classroom API'
  if (texte.includes('gmail')) return 'Gmail API'
  if (texte.includes('drive')) return 'Google Drive API'
  if (texte.includes('calendar')) return 'Google Calendar API'
  return 'l’API concernée'
}

export function analyserErreurApi(statut: number, corps: unknown): ErreurGoogle {
  const err = (corps && typeof corps === 'object' ? (corps as CorpsErreurApi).error : undefined) ?? {}
  const message = typeof err.message === 'string' ? err.message : ''
  const raisons = [
    ...(err.errors ?? []).map((x) => x.reason ?? ''),
    ...(err.details ?? []).map((x) => x.reason ?? ''),
    err.status ?? ''
  ].filter(Boolean)
  const raison = raisons[0] ?? `HTTP ${statut}`
  const a = (r: string): boolean => raisons.some((x) => x.toLowerCase() === r.toLowerCase())
  const service = (err.details ?? []).find((x) => x.metadata?.service)?.metadata?.service

  if (statut === 401) return new ErreurGoogle('reconnexion', { statut, raison })
  if (a('accessNotConfigured') || a('SERVICE_DISABLED') || /has not been used in project|is disabled/i.test(message)) {
    const api = nomApi(service, message)
    return new ErreurGoogle('api_desactivee', {
      statut,
      raison,
      detail: `Active « ${api} » dans Google Cloud (API et services > Bibliothèque), attends une minute, puis réessaie.`
    })
  }
  // Classroom : « @ClassroomApiDisabled » quand l'administrateur a coupé l'accès des applis à Classroom.
  if (/ClassroomApiDisabled/i.test(message) || a('ClassroomApiDisabled')) {
    return new ErreurGoogle('api_bloquee_admin', {
      statut,
      raison: 'ClassroomApiDisabled',
      detail: 'L’administrateur du lycée a désactivé l’accès des applis à Classroom pour ton compte.'
    })
  }
  if (statut === 403 && (a('insufficientPermissions') || a('ACCESS_TOKEN_SCOPE_INSUFFICIENT'))) {
    return new ErreurGoogle('portee', {
      statut,
      raison,
      detail: 'Une autorisation a été décochée à la connexion. Déconnecte puis reconnecte Google en cochant tout.'
    })
  }
  if (statut === 403 && (a('domainPolicy') || /admin|domain policy|administrat/i.test(message))) {
    return new ErreurGoogle('api_bloquee_admin', { statut, raison, detail: message || undefined })
  }
  if (statut === 429 || a('rateLimitExceeded') || a('userRateLimitExceeded') || a('RESOURCE_EXHAUSTED')) {
    return new ErreurGoogle('quota', { statut, raison })
  }
  if (statut === 403) return new ErreurGoogle('permission', { statut, raison, detail: message || undefined })
  return new ErreurGoogle('http', {
    statut,
    raison,
    titre: `Google a répondu ${statut}`,
    detail: message || undefined
  })
}
