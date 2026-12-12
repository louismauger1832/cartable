import { app, safeStorage } from 'electron'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Chiffrement lié à la session Windows (safeStorage : clé protégée par DPAPI). Seul fichier qui touche à safeStorage
 * pour les données Google ; remplacé par un chiffreur simulé dans les tests (vitest.setup.ts).
 */
export interface Chiffreur {
  disponible(): boolean
  chiffrer(texte: string): Buffer
  dechiffrer(octets: Buffer): string
  /**
   * La clé est-elle enregistrée sur le disque ? Au premier lancement sur un PC, Chromium ne l'écrit dans « Local State »
   * qu'après 10 s environ : une coupure avant ce moment rend illisible tout ce qui vient d'être chiffré. Ne jamais
   * effacer un original en clair avant que ce soit vrai. Absent : toujours vrai.
   */
  perenne?(): boolean
}

export const chiffreur: Chiffreur = {
  disponible: () => safeStorage.isEncryptionAvailable(),
  chiffrer: (texte) => safeStorage.encryptString(texte),
  dechiffrer: (octets) => safeStorage.decryptString(octets),
  perenne: () => {
    try {
      const etat = JSON.parse(readFileSync(join(app.getPath('userData'), 'Local State'), 'utf-8')) as { os_crypt?: { encrypted_key?: unknown } }
      return typeof etat.os_crypt?.encrypted_key === 'string'
    } catch {
      return false
    }
  }
}
