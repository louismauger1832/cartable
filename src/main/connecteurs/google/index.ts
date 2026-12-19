import { codeGoogle, ligneJournal } from '../../../shared/codes'
import { app, net, shell } from 'electron'
import { join } from 'node:path'
import type { EtatGoogle, ResultatTestGoogle } from '../../../shared/connecteurs'
import { chiffreur } from '../../chiffrement/moteur'
import log from '../../journal'
import { ErreurGoogle, versErreurGoogle } from './erreurs'
import type { Recuperateur } from './oauth'
import { creerRequeteGoogle, lireJsonGoogle, type OptionsRequete, type RequeteGoogle } from './requete'
import { SessionGoogle } from './session'
import { creerStockageGoogle } from './stockage'

/**
 * Module Google réutilisable par les jalons suivants (Cours, Gmail, Agenda, Drive), processus principal seulement :
 *   - `obtenirJetonGoogle()` : jeton d'accès valide (renouvelé automatiquement) ;
 *   - `etatGoogle()` / `surChangementGoogle(rappel)` : état de la connexion et événement de changement ;
 *   - `requeteGoogle(url, options)` / `requeteGoogleJson(url, options)` : appel d'une API Google avec le jeton,
 *     renouvellement unique sur 401 et erreurs typées (`ErreurGoogle`, champ `code`).
 * Les requêtes passent par `net.fetch` (pile réseau de Chromium : proxy système du lycée respecté).
 */

export { ErreurGoogle } from './erreurs'
export type { OptionsRequete } from './requete'

// `no-store` : les réponses de Google ne passent jamais par le cache disque (non chiffré) de Chromium.
const recuperer: Recuperateur = (url, init) => net.fetch(url, { ...init, cache: 'no-store' })

let session: SessionGoogle | null = null
let requete: RequeteGoogle | null = null

/** Session unique, créée au premier usage (après `app.whenReady`). */
export function sessionGoogle(): SessionGoogle {
  if (session) return session
  const dossier = app.getPath('userData')
  const stockage = creerStockageGoogle({
    cheminClient: join(dossier, 'google-client.chiffre'),
    cheminClientClair: join(dossier, 'google-client.json'),
    cheminConnexion: join(dossier, 'google-connexion.chiffre'),
    chiffreur,
    avertir: (m) => log.warn(m)
  })
  // Fichier client posé en clair : chiffré dès maintenant, et l'original effacé dès que la clé est enregistrée (~10 s).
  stockage.lireClient()
  const effacerClair = (essais: number): void => {
    if (stockage.effacerClientClair() || essais === 0) return
    setTimeout(() => effacerClair(essais - 1), 5_000).unref()
  }
  effacerClair(12)
  session = new SessionGoogle({
    stockage,
    recuperer,
    ouvrirNavigateur: (url) => shell.openExternal(url),
    journal: { info: (m) => log.info(m), warn: (m) => log.warn(m) }
  })
  return session
}

export function obtenirJetonGoogle(): Promise<string> {
  return sessionGoogle().obtenirJeton()
}

export function etatGoogle(): EtatGoogle {
  return sessionGoogle().etat()
}

export function surChangementGoogle(rappel: (etat: EtatGoogle) => void): () => void {
  return sessionGoogle().surChangement(rappel)
}

export function requeteGoogle(url: string, options?: OptionsRequete): Promise<Response> {
  requete ??= creerRequeteGoogle((forcer) => sessionGoogle().obtenirJeton(forcer), recuperer)
  return requete(url, options)
}

export function requeteGoogleJson<T>(url: string, options?: OptionsRequete): Promise<T> {
  return lireJsonGoogle<T>(requeteGoogle, url, options)
}

/** Bouton « Tester » : la preuve que l'API Classroom répond pour le compte connecté. */
export async function testerGoogle(): Promise<ResultatTestGoogle> {
  const debut = performance.now()
  try {
    const r = await requeteGoogleJson<{ courses?: unknown[]; nextPageToken?: string }>(
      'https://classroom.googleapis.com/v1/courses?pageSize=5'
    )
    const ms = Math.round(performance.now() - debut)
    const n = Array.isArray(r.courses) ? r.courses.length : 0
    const titre =
      n === 0
        ? 'Classroom répond : aucune classe trouvée'
        : r.nextPageToken
          ? `Classroom répond : ${n} classes ou plus`
          : `Classroom répond : ${n} classe${n > 1 ? 's' : ''} trouvée${n > 1 ? 's' : ''}`
    log.info(`Google : test Classroom réussi (${n} classe(s), ${ms} ms)`)
    return { ok: true, titre, nombre: n, ms, detail: n === 0 ? 'Le compte est peut-être inscrit à aucune classe active.' : undefined, code: 'CAR-200' }
  } catch (e) {
    const err = versErreurGoogle(e)
    const code = codeGoogle(err.code)
    log.warn(ligneJournal(code, `Google : test Classroom échoué (${err.message})`))
    return { ok: false, titre: err.titre, detail: err.detail, code }
  }
}

export function estErreurGoogle(e: unknown): e is ErreurGoogle {
  return e instanceof ErreurGoogle
}
