import type { CodeCartable } from '../../shared/codes'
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
  /**
   * `ignores` : parties secondaires ignorées ou rendues « inconnues » (CAR-124) ; `corrections` : valeurs de sonde
   * remplacées par null ou bornées (CAR-125). Vides si la réponse était parfaite.
   */
  | { type: 'succes'; donnees: ReponseCartable; ms: number; ignores: string[]; corrections: string[] }
  | { type: 'refus'; code: 401 | 403; ms: number }
  /**
   * `message` : cause lisible, en minuscule (« délai de 5 s dépassé », « réponse HTTP 500 »…).
   * `sansReponse` : vrai seulement si le serveur n'a rien répondu (délai, connexion refusée, injoignable…) ;
   * faux s'il a répondu quelque chose d'inutilisable (code HTTP inattendu, corps illisible ou hors contrat).
   */
  | { type: 'echec'; message: string; sansReponse: boolean; code?: number; codeErreur: CodeCartable; ms: number }

const TAILLE_MAX = 1024 * 1024

function messageReseau(erreur: unknown, delaiMs: number): { message: string; codeErreur: CodeCartable } {
  const e = erreur as { name?: string; cause?: { code?: string } }
  if (e?.name === 'TimeoutError' || e?.name === 'AbortError') {
    return { message: `délai de ${String(Math.round(delaiMs / 100) / 10).replace('.', ',')} s dépassé`, codeErreur: 'CAR-110' }
  }
  const code = e?.cause?.code ?? ''
  if (code === 'ECONNREFUSED') return { message: 'connexion refusée', codeErreur: 'CAR-111' }
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return { message: 'serveur introuvable', codeErreur: 'CAR-112' }
  if (code === 'EHOSTUNREACH' || code === 'ENETUNREACH') return { message: 'serveur injoignable', codeErreur: 'CAR-113' }
  if (code === 'ECONNRESET') return { message: 'connexion coupée', codeErreur: 'CAR-114' }
  if (code === 'ETIMEDOUT' || code === 'UND_ERR_CONNECT_TIMEOUT') return { message: 'délai de connexion dépassé', codeErreur: 'CAR-110' }
  return { message: 'pas de réponse', codeErreur: 'CAR-115' }
}

export async function interrogerServeur(options: OptionsRequete): Promise<ResultatRequete> {
  const debut = performance.now()
  const ms = (): number => Math.round(performance.now() - debut)
  const delai = options.delaiMs ?? DELAI_REQUETE_MS
  const incorrecte = (message: string, code: number, codeErreur: CodeCartable): ResultatRequete => ({
    type: 'echec',
    message,
    sansReponse: false,
    code,
    codeErreur,
    ms: ms()
  })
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
      return incorrecte(`réponse HTTP ${reponse.status}`, reponse.status, 'CAR-120')
    }
    const annoncee = Number(reponse.headers.get('content-length') ?? 0)
    if (annoncee > TAILLE_MAX) {
      await reponse.body?.cancel().catch(() => undefined)
      return incorrecte('réponse trop volumineuse', 200, 'CAR-121')
    }
    const octets = await reponse.arrayBuffer()
    if (octets.byteLength > TAILLE_MAX) return incorrecte('réponse trop volumineuse', 200, 'CAR-121')
    const validation = analyserCorps(new TextDecoder('utf-8').decode(octets))
    if (!validation.ok) {
      return incorrecte(`réponse illisible (${validation.raison})`, 200, validation.raison === 'JSON mal formé' ? 'CAR-122' : 'CAR-123')
    }
    return { type: 'succes', donnees: validation.donnees, ms: ms(), ignores: validation.ignores, corrections: validation.corrections }
  } catch (erreur) {
    return { type: 'echec', ...messageReseau(erreur, delai), sansReponse: true, ms: ms() }
  }
}
