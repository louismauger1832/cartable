import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { chiffreur } from './moteur'

/**
 * Données Google gardées sur le PC (demande de Louis du 12/12/2026) : rien n'est écrit en clair.
 * - fichiers durables (copies locales de Cours, Gmail, Agenda et Drive, surlignages, fichier client, connexion) :
 *   `sceller` / `ouvrir`, clé protégée par la session Windows. Illisibles depuis un autre compte ou un autre PC ;
 * - PDF temporaires : `scellerPdf` / `ouvrirPdf`, clé tirée au hasard à chaque lancement et gardée en mémoire
 *   seulement. Un fichier oublié (coupure de courant) est illisible pour toujours.
 * - copies hors ligne du Nextcloud (J3c) : `chiffrerFlux` / `dechiffrerFlux`, par morceaux (morceaux.ts), avec une clé
 *   durable propre aux copies, elle-même gardée par `sceller`.
 * Chiffrement indisponible : `sceller` lève une erreur, l'appelant n'écrit rien (jamais de repli en clair).
 */

export { CopieIllisible, chiffrerFlux, dechiffrerFlux, nouvelleCleCopies } from './morceaux'

/** Extension des fichiers chiffrés. */
export const EXT = '.chiffre'

export class ChiffrementIndisponible extends Error {
  constructor() {
    super('chiffrement Windows indisponible')
    this.name = 'ChiffrementIndisponible'
  }
}

export function chiffrementDisponible(): boolean {
  try {
    return chiffreur.disponible()
  } catch {
    return false
  }
}

export function sceller(texte: string): Buffer {
  if (!chiffrementDisponible()) throw new ChiffrementIndisponible()
  return chiffreur.chiffrer(texte)
}

/** Lève une erreur si le contenu n'a pas été chiffré par cette session Windows (ou a été modifié). */
export function ouvrir(octets: Buffer): string {
  return chiffreur.dechiffrer(octets)
}

// ---------- PDF temporaires (AES-256-GCM, clé de la session de l'appli) ----------

const clePdf = randomBytes(32)
const TAILLE_IV = 12
const TAILLE_MARQUE = 16

export function scellerPdf(octets: Uint8Array): Buffer {
  const iv = randomBytes(TAILLE_IV)
  const c = createCipheriv('aes-256-gcm', clePdf, iv)
  const corps = Buffer.concat([c.update(octets), c.final()])
  return Buffer.concat([iv, c.getAuthTag(), corps])
}

export function ouvrirPdf(scelle: Buffer): Uint8Array {
  if (scelle.length < TAILLE_IV + TAILLE_MARQUE) throw new Error('PDF chiffré incomplet')
  const d = createDecipheriv('aes-256-gcm', clePdf, scelle.subarray(0, TAILLE_IV))
  d.setAuthTag(scelle.subarray(TAILLE_IV, TAILLE_IV + TAILLE_MARQUE))
  return new Uint8Array(Buffer.concat([d.update(scelle.subarray(TAILLE_IV + TAILLE_MARQUE)), d.final()]))
}

// ---------- Restes en clair des versions précédentes ----------

/** Copies locales en clair d'avant le chiffrement (et leurs fichiers provisoires). */
const ANCIENS = /^(?:gmail|cours|agenda|drive)-cache\.json(?:\.(?:\d+\.)?tmp)?$/

/**
 * Efface ce que les versions précédentes ont laissé en clair dans userData : copies locales, et session de l'ancienne
 * vue web Google (cookies et cache de la partition « google »). À appeler au lancement, avant d'ouvrir la moindre
 * session. Le fichier client est repris puis effacé par le stockage de la connexion. Renvoie ce qui a été effacé.
 */
export function effacerRestesEnClair(dossier: string): string[] {
  const effaces: string[] = []
  let noms: string[] = []
  try {
    noms = readdirSync(dossier)
  } catch {
    return effaces
  }
  for (const nom of noms) {
    if (!ANCIENS.test(nom)) continue
    rmSync(join(dossier, nom), { force: true })
    effaces.push(nom)
  }
  try {
    if (readdirSync(join(dossier, 'Partitions')).includes('google')) {
      rmSync(join(dossier, 'Partitions', 'google'), { recursive: true, force: true, maxRetries: 3 })
      effaces.push('Partitions/google')
    }
  } catch {
    // Pas de dossier Partitions : rien à effacer.
  }
  return effaces
}
