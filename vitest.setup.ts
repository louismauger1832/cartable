import { vi } from 'vitest'

// safeStorage n'existe que dans Electron : chiffreur simulé, réversible, dont la sortie ne contient jamais le texte clair.
vi.mock('./src/main/chiffrement/moteur', () => ({
  chiffreur: {
    disponible: () => true,
    chiffrer: (t: string) => Buffer.concat([Buffer.from('SIM1'), Buffer.from(Buffer.from(t, 'utf-8').map((o) => o ^ 0x5a))]),
    dechiffrer: (b: Buffer) => {
      if (b.subarray(0, 4).toString() !== 'SIM1') throw new Error('indéchiffrable')
      return Buffer.from(b.subarray(4).map((o) => o ^ 0x5a)).toString('utf-8')
    }
  }
}))
