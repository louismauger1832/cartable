import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { Chiffreur } from '../../chiffrement/moteur'
import { ErreurGoogle } from './erreurs'
import { serialiserClient, validerFichierClient, type ClientGoogle } from './client'

/**
 * Stockage de la connexion Google dans `userData` (testé avec un chiffrement simulé). Les deux fichiers sont
 * ENTIÈREMENT CHIFFRÉS (safeStorage / DPAPI) :
 * - `google-client.chiffre` : fichier client importé (identifiant et secret du projet Google Cloud) ;
 * - `google-connexion.chiffre` : jeton de rafraîchissement, adresse du compte, portées.
 * Un `google-client.json` en clair (posé à la main, ou laissé par une version précédente) est repris, chiffré, relu
 * pour vérification, puis effacé (seulement quand la clé de chiffrement est enregistrée sur le disque, voir `perenne`).
 * Le jeton d'accès n'est jamais écrit sur le disque (mémoire du processus principal seulement).
 */

export type { Chiffreur } from '../../chiffrement/moteur'

export interface ConnexionStockee {
  jetonRafraichissement: string
  compte: string | null
  portees: string[]
}

interface FichierConnexion {
  jeton: string | null
  compte: string | null
  portees: string[]
}

export interface StockageGoogle {
  lireClient(): ClientGoogle | null
  /** Lève ErreurGoogle('chiffrement') si le chiffrement est indisponible : jamais d'écriture en clair. */
  ecrireClient(client: ClientGoogle): void
  effacerClient(): void
  /**
   * Efface le fichier client en clair si sa copie chiffrée est sûre. Renvoie vrai s'il n'en reste plus.
   * À rappeler plus tard si faux (clé de chiffrement pas encore enregistrée).
   */
  effacerClientClair(): boolean
  /** Connexion enregistrée, ou null (absente ou indéchiffrable). */
  lireConnexion(): ConnexionStockee | null
  /** Dernier compte connu, même si le jeton a été effacé (pour proposer le même compte). */
  dernierCompte(): string | null
  /** Lève ErreurGoogle('chiffrement') si le chiffrement est indisponible : jamais d'écriture en clair. */
  ecrireConnexion(c: ConnexionStockee): void
  /** Efface le jeton (garde l'adresse pour la reconnexion si `garderCompte`). */
  effacerConnexion(garderCompte?: boolean): void
  chiffrementDisponible(): boolean
}

export function creerStockageGoogle(options: {
  cheminClient: string
  /** Ancien emplacement en clair du fichier client (repris puis effacé). */
  cheminClientClair?: string
  cheminConnexion: string
  chiffreur: Chiffreur
  avertir?: (message: string) => void
}): StockageGoogle {
  const { cheminClient, cheminClientClair, cheminConnexion, chiffreur } = options
  const avertir = options.avertir ?? (() => undefined)
  let client: ClientGoogle | null | undefined
  let connexion: ConnexionStockee | null | undefined
  let indechiffrableSignale = false

  const disponible = (): boolean => {
    try {
      return chiffreur.disponible()
    } catch {
      return false
    }
  }

  const ecrireChiffre = (chemin: string, contenu: string): void => {
    if (!disponible()) throw new ErreurGoogle('chiffrement')
    mkdirSync(dirname(chemin), { recursive: true })
    const temporaire = `${chemin}.tmp`
    writeFileSync(temporaire, chiffreur.chiffrer(contenu), { mode: 0o600 })
    renameSync(temporaire, chemin)
  }

  const lireOctets = (chemin: string): Buffer | null => {
    try {
      return readFileSync(chemin)
    } catch {
      return null
    }
  }

  const lireFichierConnexion = (): FichierConnexion => {
    const vide: FichierConnexion = { jeton: null, compte: null, portees: [] }
    const octets = lireOctets(cheminConnexion)
    if (!octets) return vide
    try {
      const o = JSON.parse(chiffreur.dechiffrer(octets)) as Record<string, unknown>
      return {
        jeton: typeof o.jeton === 'string' && o.jeton ? o.jeton : null,
        compte: typeof o.compte === 'string' && o.compte ? o.compte : null,
        portees: Array.isArray(o.portees) ? o.portees.filter((p): p is string => typeof p === 'string') : []
      }
    } catch {
      if (!indechiffrableSignale) avertir('Google : connexion enregistrée indéchiffrable (profil Windows changé ?) : à reconnecter')
      indechiffrableSignale = true
      return vide
    }
  }

  const lireClientChiffre = (): ClientGoogle | null => {
    const octets = lireOctets(cheminClient)
    if (!octets) return null
    try {
      const r = validerFichierClient(chiffreur.dechiffrer(octets))
      if (r.ok) return r.client
    } catch {
      // Signalé ci-dessous.
    }
    avertir('Google : fichier client enregistré illisible, à importer de nouveau')
    return null
  }

  const effacerClientClair = (): boolean => {
    if (!cheminClientClair || !lireOctets(cheminClientClair)) return true
    const r = validerFichierClient(lireOctets(cheminClientClair)?.toString('utf-8') ?? '')
    if (!r.ok || !disponible() || chiffreur.perenne?.() === false) return false
    const relu = lireClientChiffre()
    if (relu?.clientId !== r.client.clientId || relu.clientSecret !== r.client.clientSecret) return false
    try {
      rmSync(cheminClientClair, { force: true })
      return true
    } catch {
      return false
    }
  }

  /** Fichier client en clair : repris et chiffré ; effacé tout de suite si c'est sûr, sinon plus tard. */
  const reprendreClientClair = (): ClientGoogle | null => {
    const octets = cheminClientClair ? lireOctets(cheminClientClair) : null
    if (!cheminClientClair || !octets) return null
    const r = validerFichierClient(octets.toString('utf-8'))
    if (!r.ok) {
      avertir('Google : fichier client illisible, à importer de nouveau')
      return null
    }
    try {
      ecrireChiffre(cheminClient, serialiserClient(r.client))
      effacerClientClair()
    } catch {
      avertir('Google : fichier client encore en clair (chiffrement impossible pour le moment)')
    }
    return r.client
  }

  return {
    lireClient() {
      if (client !== undefined) return client
      // Un fichier en clair est toujours plus récent : il vient d'être posé à la main.
      client = reprendreClientClair() ?? lireClientChiffre()
      return client
    },
    ecrireClient(c) {
      ecrireChiffre(cheminClient, serialiserClient(c))
      if (cheminClientClair) rmSync(cheminClientClair, { force: true })
      client = c
    },
    effacerClient() {
      rmSync(cheminClient, { force: true })
      if (cheminClientClair) rmSync(cheminClientClair, { force: true })
      client = null
    },
    effacerClientClair,
    lireConnexion() {
      if (connexion !== undefined) return connexion
      const f = lireFichierConnexion()
      connexion = f.jeton ? { jetonRafraichissement: f.jeton, compte: f.compte, portees: f.portees } : null
      return connexion
    },
    dernierCompte() {
      return connexion?.compte ?? lireFichierConnexion().compte
    },
    ecrireConnexion(c) {
      const fichier: FichierConnexion = { jeton: c.jetonRafraichissement, compte: c.compte, portees: c.portees }
      ecrireChiffre(cheminConnexion, JSON.stringify(fichier))
      connexion = { ...c, portees: [...c.portees] }
    },
    effacerConnexion(garderCompte = false) {
      const compte = garderCompte ? (connexion?.compte ?? lireFichierConnexion().compte) : null
      // Le jeton part d'abord : il ne reste jamais, même si l'adresse ne peut pas être réécrite.
      rmSync(cheminConnexion, { force: true })
      connexion = null
      if (!compte || !disponible()) return
      ecrireChiffre(cheminConnexion, JSON.stringify({ jeton: null, compte, portees: [] } satisfies FichierConnexion))
    },
    chiffrementDisponible: disponible
  }
}
