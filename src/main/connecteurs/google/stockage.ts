import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { ErreurGoogle } from './erreurs'
import { serialiserClient, validerFichierClient, type ClientGoogle } from './client'

/**
 * Stockage de la connexion Google dans `userData` (testé avec un chiffrement simulé) :
 * - `google-client.json` : fichier client importé (format de Google, jamais dans le dépôt) ;
 * - `google-connexion.json` : jeton de rafraîchissement CHIFFRÉ (safeStorage / DPAPI), adresse du compte, portées.
 * Le jeton d'accès n'est jamais écrit sur le disque (mémoire du processus principal seulement).
 */

/** Chiffrement injecté : safeStorage dans l'appli, simulé dans les tests. */
export interface Chiffreur {
  disponible(): boolean
  chiffrer(texte: string): Buffer
  dechiffrer(octets: Buffer): string
}

export interface ConnexionStockee {
  jetonRafraichissement: string
  compte: string | null
  portees: string[]
}

interface FichierConnexion {
  /** Jeton de rafraîchissement chiffré, en base64. */
  jetonChiffre: string | null
  compte: string | null
  portees: string[]
}

export interface StockageGoogle {
  lireClient(): ClientGoogle | null
  ecrireClient(client: ClientGoogle): void
  effacerClient(): void
  /** Connexion enregistrée, ou null (absente ou jeton indéchiffrable). */
  lireConnexion(): ConnexionStockee | null
  /** Dernier compte connu, même si le jeton a été effacé (pour proposer le même compte). */
  dernierCompte(): string | null
  /** Lève ErreurGoogle('chiffrement') si le chiffrement est indisponible : jamais d'écriture en clair. */
  ecrireConnexion(c: ConnexionStockee): void
  /** Efface le jeton (garde l'adresse pour la reconnexion si `garderCompte`). */
  effacerConnexion(garderCompte?: boolean): void
  chiffrementDisponible(): boolean
}

function ecrireAtomique(chemin: string, contenu: string): void {
  mkdirSync(dirname(chemin), { recursive: true })
  const temporaire = `${chemin}.tmp`
  writeFileSync(temporaire, contenu, { encoding: 'utf-8', mode: 0o600 })
  renameSync(temporaire, chemin)
}

export function creerStockageGoogle(options: {
  cheminClient: string
  cheminConnexion: string
  chiffreur: Chiffreur
  avertir?: (message: string) => void
}): StockageGoogle {
  const { cheminClient, cheminConnexion, chiffreur } = options
  const avertir = options.avertir ?? (() => undefined)
  let client: ClientGoogle | null | undefined
  let connexion: ConnexionStockee | null | undefined

  const lireFichierConnexion = (): FichierConnexion => {
    try {
      const o = JSON.parse(readFileSync(cheminConnexion, 'utf-8')) as Record<string, unknown>
      return {
        jetonChiffre: typeof o.jetonChiffre === 'string' && o.jetonChiffre ? o.jetonChiffre : null,
        compte: typeof o.compte === 'string' && o.compte ? o.compte : null,
        portees: Array.isArray(o.portees) ? o.portees.filter((p): p is string => typeof p === 'string') : []
      }
    } catch {
      return { jetonChiffre: null, compte: null, portees: [] }
    }
  }

  const disponible = (): boolean => {
    try {
      return chiffreur.disponible()
    } catch {
      return false
    }
  }

  return {
    lireClient() {
      if (client !== undefined) return client
      try {
        const r = validerFichierClient(readFileSync(cheminClient, 'utf-8'))
        client = r.ok ? r.client : null
        if (!r.ok) avertir('Google : fichier client enregistré illisible, à importer de nouveau')
      } catch {
        client = null
      }
      return client
    },
    ecrireClient(c) {
      ecrireAtomique(cheminClient, serialiserClient(c))
      client = c
    },
    effacerClient() {
      rmSync(cheminClient, { force: true })
      client = null
    },
    lireConnexion() {
      if (connexion !== undefined) return connexion
      const f = lireFichierConnexion()
      if (!f.jetonChiffre) return (connexion = null)
      try {
        const jeton = chiffreur.dechiffrer(Buffer.from(f.jetonChiffre, 'base64'))
        connexion = jeton ? { jetonRafraichissement: jeton, compte: f.compte, portees: f.portees } : null
      } catch {
        avertir('Google : jeton enregistré indéchiffrable (profil Windows changé ?) : à reconnecter')
        connexion = null
      }
      return connexion
    },
    dernierCompte() {
      return connexion?.compte ?? lireFichierConnexion().compte
    },
    ecrireConnexion(c) {
      if (!disponible()) throw new ErreurGoogle('chiffrement')
      const fichier: FichierConnexion = {
        jetonChiffre: chiffreur.chiffrer(c.jetonRafraichissement).toString('base64'),
        compte: c.compte,
        portees: c.portees
      }
      ecrireAtomique(cheminConnexion, JSON.stringify(fichier, null, 2))
      connexion = { ...c, portees: [...c.portees] }
    },
    effacerConnexion(garderCompte = false) {
      const compte = garderCompte ? (connexion?.compte ?? lireFichierConnexion().compte) : null
      if (compte) ecrireAtomique(cheminConnexion, JSON.stringify({ jetonChiffre: null, compte, portees: [] }, null, 2))
      else rmSync(cheminConnexion, { force: true })
      connexion = null
    },
    chiffrementDisponible: disponible
  }
}
