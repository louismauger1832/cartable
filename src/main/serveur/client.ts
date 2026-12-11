import { DELAI_REQUETE_MS, type ReponseCartable } from '../../shared/serveur'
import { analyserCorps } from './validation'
import { nettoyerEnTete, urlCartable } from './reseau'

/**
 * Client HTTP de `GET /v2/cartable` (sans Electron : testé contre un faux serveur, client.test.ts).
 * Classe le résultat en succès (réponse valide), refus (401 / 403) ou échec (pas de réponse, délai de 5 s
 * dépassé, autre code HTTP, corps invalide).
 */

export interface OptionsRequete {
  adresse: string
  jeton: string
  /** Nom du PC (en-tête X-Monitoring-Appareil). */
  appareil: string
  /** Version de Cartable (en-tête X-Monitoring-Version : cartable-<version>). */
  version: string
  delaiMs?: number
}

export type ResultatRequete =
  | { type: 'succes'; donnees: ReponseCartable; ms: number }
  | { type: 'refus'; code: 401 | 403; ms: number }
  /**
   * `message` : cause lisible, en minuscule (« délai de 5 s dépassé », « réponse HTTP 500 »…).
   * `sansReponse` : vrai seulement si le serveur n'a rien répondu (délai, connexion refusée, injoignable…) ;
   * faux s'il a répondu quelque chose d'inutilisable (code HTTP inattendu, corps illisible ou hors contrat).
   */
  | { type: 'echec'; message: string; sansReponse: boolean; code?: number; ms: number }

const TAILLE_MAX = 1024 * 1024

function messageReseau(erreur: unknown, delaiMs: number): string {
  const e = erreur as { name?: string; cause?: { code?: string } }
  if (e?.name === 'TimeoutError' || e?.name === 'AbortError') {
    return `délai de ${String(Math.round(delaiMs / 100) / 10).replace('.', ',')} s dépassé`
  }
  const code = e?.cause?.code ?? ''
  if (code === 'ECONNREFUSED') return 'connexion refusée'
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return 'serveur introuvable'
  if (code === 'EHOSTUNREACH' || code === 'ENETUNREACH') return 'serveur injoignable'
  if (code === 'ECONNRESET') return 'connexion coupée'
  if (code === 'ETIMEDOUT' || code === 'UND_ERR_CONNECT_TIMEOUT') return 'délai de connexion dépassé'
  return 'pas de réponse'
}

export async function interrogerServeur(options: OptionsRequete): Promise<ResultatRequete> {
  const debut = performance.now()
  const ms = (): number => Math.round(performance.now() - debut)
  const delai = options.delaiMs ?? DELAI_REQUETE_MS
  const incorrecte = (message: string, code: number): ResultatRequete => ({ type: 'echec', message, sansReponse: false, code, ms: ms() })
  try {
    const reponse = await fetch(urlCartable(options.adresse), {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${options.jeton}`,
        'X-Monitoring-Appareil': nettoyerEnTete(options.appareil),
        'X-Monitoring-Version': nettoyerEnTete(`cartable-${options.version}`),
        Accept: 'application/json'
      },
      redirect: 'error',
      cache: 'no-store',
      // Le délai couvre la connexion, les en-têtes ET la lecture du corps.
      signal: AbortSignal.timeout(delai)
    })
    if (reponse.status === 401 || reponse.status === 403) {
      await reponse.body?.cancel().catch(() => undefined)
      return { type: 'refus', code: reponse.status === 401 ? 401 : 403, ms: ms() }
    }
    if (reponse.status !== 200) {
      await reponse.body?.cancel().catch(() => undefined)
      return incorrecte(`réponse HTTP ${reponse.status}`, reponse.status)
    }
    const annoncee = Number(reponse.headers.get('content-length') ?? 0)
    if (annoncee > TAILLE_MAX) {
      await reponse.body?.cancel().catch(() => undefined)
      return incorrecte('réponse trop volumineuse', 200)
    }
    const octets = await reponse.arrayBuffer()
    if (octets.byteLength > TAILLE_MAX) return incorrecte('réponse trop volumineuse', 200)
    const validation = analyserCorps(new TextDecoder('utf-8').decode(octets))
    if (!validation.ok) return incorrecte(`réponse illisible (${validation.raison})`, 200)
    return { type: 'succes', donnees: validation.donnees, ms: ms() }
  } catch (erreur) {
    return { type: 'echec', message: messageReseau(erreur, delai), sansReponse: true, ms: ms() }
  }
}
