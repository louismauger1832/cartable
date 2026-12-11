import { ErreurGoogle, analyserErreurApi } from './erreurs'
import type { Recuperateur } from './oauth'

/**
 * Petit client des API Google (testé) : ajoute le jeton d'accès, renouvelle une fois sur 401, remonte des
 * ErreurGoogle typées. Le jeton n'est envoyé qu'aux domaines `*.googleapis.com` (jamais ailleurs).
 */

export interface OptionsRequete {
  method?: string
  headers?: Record<string, string>
  /** Corps JSON (sérialisé, `Content-Type: application/json`). */
  json?: unknown
  /** Corps brut (chaîne ou octets : il doit pouvoir être renvoyé tel quel après un 401). */
  body?: string | Uint8Array
  signal?: AbortSignal
  /** Délai de la requête (20 s par défaut). */
  delaiMs?: number
}

export type ObtenirJeton = (forcer?: boolean) => Promise<string>
export type RequeteGoogle = (url: string, options?: OptionsRequete) => Promise<Response>

const DELAI_DEFAUT_MS = 20_000

/** Le jeton ne part que vers les API Google en HTTPS. */
export function urlGoogleAutorisee(url: string): boolean {
  try {
    const u = new URL(url)
    return u.protocol === 'https:' && (u.hostname === 'googleapis.com' || u.hostname.endsWith('.googleapis.com'))
  } catch {
    return false
  }
}

export function creerRequeteGoogle(obtenirJeton: ObtenirJeton, recuperer: Recuperateur): RequeteGoogle {
  return async (url, options = {}) => {
    if (!urlGoogleAutorisee(url)) throw new ErreurGoogle('inconnue', { raison: 'url_refusee', titre: 'Adresse non autorisée pour le jeton Google' })
    const entetes: Record<string, string> = { Accept: 'application/json', ...options.headers }
    let corps: string | Uint8Array | undefined = options.body
    if (options.json !== undefined) {
      corps = JSON.stringify(options.json)
      entetes['Content-Type'] = 'application/json; charset=utf-8'
    }

    for (let tentative = 0; ; tentative++) {
      const jeton = await obtenirJeton(tentative > 0)
      const delai = AbortSignal.timeout(options.delaiMs ?? DELAI_DEFAUT_MS)
      let r: Response
      try {
        r = await recuperer(url, {
          method: options.method ?? 'GET',
          headers: { ...entetes, Authorization: `Bearer ${jeton}` },
          body: corps as RequestInit['body'],
          signal: options.signal ? AbortSignal.any([options.signal, delai]) : delai
        })
      } catch (e) {
        if (options.signal?.aborted) throw new ErreurGoogle('annule', { raison: 'requete_annulee' })
        const delaiDepasse = e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError')
        throw new ErreurGoogle('reseau', {
          raison: e instanceof Error ? e.name : 'reseau',
          detail: delaiDepasse ? 'Google n’a pas répondu à temps. Réessaie.' : undefined
        })
      }
      // 401 : jeton refusé (expiré plus tôt que prévu, révoqué…) → un seul renouvellement forcé puis nouvel essai.
      if (r.status === 401 && tentative === 0) {
        await r.body?.cancel().catch(() => undefined)
        continue
      }
      if (!r.ok) {
        let json: unknown = null
        try {
          json = await r.json()
        } catch {
          // Corps non JSON : l'analyse se fait sur le statut seul.
        }
        throw analyserErreurApi(r.status, json)
      }
      return r
    }
  }
}

/** Variante qui lit directement la réponse JSON. */
export async function lireJsonGoogle<T>(requete: RequeteGoogle, url: string, options?: OptionsRequete): Promise<T> {
  const r = await requete(url, options)
  try {
    return (await r.json()) as T
  } catch {
    throw new ErreurGoogle('http', { statut: r.status, raison: 'json_invalide', titre: 'Réponse de Google illisible' })
  }
}
