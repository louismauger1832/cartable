import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto'

/**
 * Gros fichiers chiffrés par morceaux (copies hors ligne du Nextcloud, J3c) : jamais tout le fichier en mémoire.
 * AES-256-GCM, une clé par fichier dérivée (HKDF) de la clé durable des copies, d'un sel au hasard et de l'identifiant
 * du fichier. Chaque morceau a son numéro et une marque « dernier » dans le vecteur d'initialisation : un fichier coupé,
 * réordonné, modifié ou échangé avec un autre est refusé.
 *
 * Format : « CTC1 », sel (32 octets), puis des morceaux de 1 Mo chiffrés suivis de leur marque (16 octets). Le dernier
 * peut être plus court, ou vide.
 */

const ENTETE = Buffer.from('CTC1', 'ascii')
const TAILLE_SEL = 32
const TAILLE_MARQUE = 16
export const TAILLE_MORCEAU = 1024 * 1024
const TAILLE_CLE = 32

export class CopieIllisible extends Error {
  constructor() {
    super('copie chiffrée illisible')
    this.name = 'CopieIllisible'
  }
}

/** Clé durable des copies, à garder avec `sceller`. */
export function nouvelleCleCopies(): Buffer {
  return randomBytes(TAILLE_CLE)
}

function cleFichier(cle: Buffer, sel: Buffer, id: string): Buffer {
  if (cle.length !== TAILLE_CLE) throw new CopieIllisible()
  return Buffer.from(hkdfSync('sha256', cle, sel, `cartable-copie:${id}`, TAILLE_CLE))
}

function vecteur(numero: number, dernier: boolean): Buffer {
  const iv = Buffer.alloc(12)
  iv.writeUInt32BE(numero, 7)
  iv[11] = dernier ? 1 : 0
  return iv
}

/** Regroupe un flux en morceaux de `taille` octets exactement ; le dernier (toujours rendu) est marqué. */
async function* decouper(source: AsyncIterable<Uint8Array>, taille: number): AsyncGenerator<{ octets: Buffer; dernier: boolean }> {
  let reserve: Buffer[] = []
  let total = 0
  for await (const recu of source) {
    if (recu.byteLength === 0) continue
    reserve.push(Buffer.from(recu.buffer, recu.byteOffset, recu.byteLength))
    total += recu.byteLength
    // Strictement plus : on ne sait qu'un morceau n'est pas le dernier que si quelque chose le suit.
    if (total <= taille) continue
    const tout = Buffer.concat(reserve, total)
    let pos = 0
    for (; total - pos > taille; pos += taille) yield { octets: tout.subarray(pos, pos + taille), dernier: false }
    reserve = [tout.subarray(pos)]
    total -= pos
  }
  yield { octets: Buffer.concat(reserve, total), dernier: true }
}

export async function* chiffrerFlux(source: AsyncIterable<Uint8Array>, cle: Buffer, id: string): AsyncGenerator<Buffer> {
  const sel = randomBytes(TAILLE_SEL)
  const k = cleFichier(cle, sel, id)
  yield Buffer.concat([ENTETE, sel])
  let numero = 0
  for await (const { octets, dernier } of decouper(source, TAILLE_MORCEAU)) {
    const c = createCipheriv('aes-256-gcm', k, vecteur(numero++, dernier))
    const corps = c.update(octets)
    c.final()
    yield Buffer.concat([corps, c.getAuthTag()])
  }
}

/** Lève `CopieIllisible` dès le premier morceau abîmé ; un fichier coupé n'arrive jamais au bout sans erreur. */
export async function* dechiffrerFlux(source: AsyncIterable<Uint8Array>, cle: Buffer, id: string): AsyncGenerator<Buffer> {
  let debut = Buffer.alloc(0)
  let k: Buffer | null = null
  const corps = async function* (): AsyncGenerator<Uint8Array> {
    for await (const recu of source) {
      if (k) {
        yield recu
        continue
      }
      debut = Buffer.concat([debut, recu])
      const fin = ENTETE.length + TAILLE_SEL
      if (debut.length < fin) continue
      if (!debut.subarray(0, ENTETE.length).equals(ENTETE)) throw new CopieIllisible()
      k = cleFichier(cle, debut.subarray(ENTETE.length, fin), id)
      yield debut.subarray(fin)
    }
  }
  let numero = 0
  for await (const { octets, dernier } of decouper(corps(), TAILLE_MORCEAU + TAILLE_MARQUE)) {
    if (!k || octets.length < TAILLE_MARQUE) throw new CopieIllisible()
    const coupe = octets.length - TAILLE_MARQUE
    const d = createDecipheriv('aes-256-gcm', k, vecteur(numero++, dernier))
    d.setAuthTag(octets.subarray(coupe))
    let clair: Buffer
    try {
      clair = Buffer.concat([d.update(octets.subarray(0, coupe)), d.final()])
    } catch {
      throw new CopieIllisible()
    }
    yield clair
  }
}
