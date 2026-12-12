import type { ClientRequest, ClientRequestConstructorOptions } from 'electron'
import { adresseAutorisee, type ResoudreHote } from './adresses'

/**
 * Images des mails, téléchargées par le PROCESSUS PRINCIPAL puis données au rendu en data: URL (logique testée avec
 * un faux réseau). Le rendu n'a jamais le droit de charger une image distante (CSP `img-src 'self' data: blob:`) :
 * « Afficher les images » passe donc par ici, avec des limites de nombre, de taille et de type.
 * Chaque adresse est contrôlée avant de partir (adresses.ts), et chaque redirection l'est de la même façon.
 */

export const LIMITES_IMAGES = {
  nombre: 60,
  tailleImage: 5 * 1024 * 1024,
  tailleTotale: 25 * 1024 * 1024,
  delaiMs: 10_000,
  simultanees: 6,
  redirections: 3
}

/** Réponse à UNE requête : la redirection n'est pas suivie, elle est rendue à l'appelant. null : échec ou trop gros. */
export type ReponseImage = { redirection: string } | { contentType: string | null; octets: Uint8Array } | null

export interface ReseauImages {
  resoudre: ResoudreHote
  demander(url: string, max: number, signal: AbortSignal): Promise<ReponseImage>
}

/** Type d'image accepté (raster seulement : ni SVG, ni autre chose) ; null sinon. */
export function typeImage(contentType: string | null | undefined): string | null {
  const t = (contentType ?? '').split(';')[0].trim().toLowerCase()
  if (t === 'image/jpg' || t === 'image/pjpeg') return 'image/jpeg'
  return /^image\/(?:png|jpeg|gif|webp|bmp|avif)$/.test(t) ? t : null
}

export function versDataUrl(type: string, octets: Uint8Array): string {
  return `data:${type};base64,${Buffer.from(octets).toString('base64')}`
}

/** Télécharge une image : adresse contrôlée au départ et après chaque redirection, en nombre limité. */
async function chargerImage(
  depart: string,
  reseau: ReseauImages,
  max: number,
  redirections: number,
  signal: AbortSignal
): Promise<{ type: string; octets: Uint8Array } | null> {
  let url = depart
  for (let saut = 0; saut <= redirections; saut++) {
    if (!(await adresseAutorisee(url, reseau.resoudre)) || signal.aborted) return null
    const r = await reseau.demander(url, max, signal)
    if (!r) return null
    if ('redirection' in r) {
      url = new URL(r.redirection, url).href
      continue
    }
    const type = typeImage(r.contentType)
    return type && r.octets.byteLength > 0 ? { type, octets: r.octets } : null
  }
  return null
}

/** Télécharge les images (http/https seulement) ; renvoie adresse → data: URL pour celles qui ont réussi. */
export async function chargerImages(urls: string[], reseau: ReseauImages, limites = LIMITES_IMAGES): Promise<Map<string, string>> {
  const resultat = new Map<string, string>()
  const file = [...new Set(urls)].slice(0, limites.nombre)
  let total = 0
  const travailleur = async (): Promise<void> => {
    for (let url = file.shift(); url !== undefined; url = file.shift()) {
      const reste = limites.tailleTotale - total
      if (reste <= 0) return
      const signal = AbortSignal.timeout(limites.delaiMs)
      try {
        const image = await Promise.race([
          chargerImage(url, reseau, Math.min(limites.tailleImage, reste), limites.redirections, signal),
          new Promise<null>((fini) => signal.addEventListener('abort', () => fini(null), { once: true }))
        ])
        if (!image || total + image.octets.byteLength > limites.tailleTotale) continue
        total += image.octets.byteLength
        resultat.set(url, versDataUrl(image.type, image.octets))
      } catch {
        // Image injoignable : elle reste masquée.
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limites.simultanees, file.length) }, travailleur))
  return resultat
}

/**
 * Une requête GET avec `net.request` d'Electron. `net.fetch` ne convient pas : avec `redirect: 'manual'`, il échoue
 * sans donner l'adresse de la redirection. Ni cookies, ni identifiants, ni adresse de provenance.
 */
export function demanderImage(
  creer: (options: ClientRequestConstructorOptions) => ClientRequest,
  url: string,
  max: number,
  signal: AbortSignal
): Promise<ReponseImage> {
  return new Promise((resoudre) => {
    const requete = creer({ url, redirect: 'manual', credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' })
    let termine = false
    const finir = (r: ReponseImage, arreter: boolean): void => {
      if (termine) return
      termine = true
      signal.removeEventListener('abort', abandonner)
      resoudre(r)
      if (arreter) requete.abort()
    }
    const abandonner = (): void => finir(null, true)
    signal.addEventListener('abort', abandonner, { once: true })
    requete.on('error', () => finir(null, false))
    requete.on('redirect', (_statut, _methode, vers) => finir({ redirection: vers }, true))
    requete.on('response', (reponse) => {
      const entete = (nom: string): string | null => {
        const v = reponse.headers[nom] as string | string[] | undefined
        return (Array.isArray(v) ? v[0] : v) ?? null
      }
      const contentType = entete('content-type')
      if (reponse.statusCode !== 200 || !typeImage(contentType) || Number(entete('content-length')) > max) return abandonner()
      const morceaux: Buffer[] = []
      let total = 0
      reponse.on('data', (m: Buffer) => {
        total += m.byteLength
        if (total > max) abandonner()
        else morceaux.push(m)
      })
      reponse.on('end', () => finir({ contentType, octets: new Uint8Array(Buffer.concat(morceaux)) }, false))
      reponse.on('error', () => finir(null, false))
      reponse.on('aborted', () => finir(null, false))
    })
    if (signal.aborted) abandonner()
    else requete.end()
  })
}
