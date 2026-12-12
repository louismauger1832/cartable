import { randomBytes } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { CopieIllisible, TAILLE_MORCEAU, chiffrerFlux, dechiffrerFlux, nouvelleCleCopies } from './morceaux'

const cle = nouvelleCleCopies()

/** Flux découpé en bouts de `pas` octets. */
async function* flux(octets: Buffer, pas = 70_001): AsyncGenerator<Uint8Array> {
  for (let i = 0; i < octets.length; i += pas) yield octets.subarray(i, i + pas)
}
async function tout(source: AsyncIterable<Uint8Array>): Promise<Buffer> {
  const m: Uint8Array[] = []
  for await (const x of source) m.push(x)
  return Buffer.concat(m)
}
const chiffrer = (o: Buffer, id = 'a'): Promise<Buffer> => tout(chiffrerFlux(flux(o), cle, id))
const ouvrir = (o: Buffer, id = 'a', k = cle): Promise<Buffer> => tout(dechiffrerFlux(flux(o, 99_991), k, id))

describe('copies hors ligne chiffrées par morceaux', () => {
  it('aller-retour, tailles autour des limites de morceaux', async () => {
    for (const n of [0, 1, TAILLE_MORCEAU - 1, TAILLE_MORCEAU, TAILLE_MORCEAU + 1, 3 * TAILLE_MORCEAU, 3 * TAILLE_MORCEAU + 17]) {
      const clair = randomBytes(n)
      const scelle = await chiffrer(clair)
      expect((await ouvrir(scelle)).equals(clair), String(n)).toBe(true)
      expect(scelle.length).toBe(36 + n + 16 * Math.max(1, Math.ceil(n / TAILLE_MORCEAU)))
    }
  })

  it('aucun texte lisible, et deux chiffrements du même fichier diffèrent', async () => {
    const clair = Buffer.from('Contrôle de M. Dupont '.repeat(1000))
    const a = await chiffrer(clair)
    expect(a.includes('Dupont')).toBe(false)
    expect(a.equals(await chiffrer(clair))).toBe(false)
  })

  it('modifié, coupé, réordonné, échangé, rallongé ou mauvaise clé : refusé', async () => {
    const bloc = TAILLE_MORCEAU + 16
    const scelle = await chiffrer(randomBytes(2 * TAILLE_MORCEAU + 500))
    const modifie = Buffer.from(scelle)
    modifie[scelle.length - 100] ^= 1
    const morceau = (i: number): Buffer => scelle.subarray(36 + i * bloc, 36 + (i + 1) * bloc)
    const cas: Array<[string, Promise<Buffer>]> = [
      ['modifié', ouvrir(modifie)],
      ['coupé juste entre deux morceaux', ouvrir(scelle.subarray(0, 36 + 2 * bloc))],
      ['coupé au milieu', ouvrir(scelle.subarray(0, 5000))],
      ['en-tête seul', ouvrir(scelle.subarray(0, 36))],
      ['vide', ouvrir(Buffer.alloc(0))],
      ['réordonné', ouvrir(Buffer.concat([scelle.subarray(0, 36), morceau(1), morceau(0), morceau(2)]))],
      ['rallongé', ouvrir(Buffer.concat([scelle, Buffer.alloc(40)]))],
      ['autre fichier', ouvrir(scelle, 'b')],
      ['autre clé', ouvrir(scelle, 'a', nouvelleCleCopies())],
      ['autre format', ouvrir(Buffer.concat([Buffer.from('XXXX'), scelle.subarray(4)]))]
    ]
    for (const [nom, p] of cas) await expect(p, nom).rejects.toThrow(CopieIllisible)
  })
})
