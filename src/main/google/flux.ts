/** Lecture bornée d'un corps de réponse (logique pure, testée par vitest). */

/** Taille maximale d'un PDF ouvert dans le lecteur (décision de l'engineer : 150 Mo, Louis pourra l'augmenter). */
export const TAILLE_MAX_PDF = 150 * 1024 * 1024

/** Le PDF dépasse la taille maximale : il reste dans Google. */
export class PdfTropGros extends Error {
  constructor() {
    super('PDF trop gros')
    this.name = 'PdfTropGros'
  }
}

/**
 * Lit un flux en mémoire morceau par morceau et s'arrête DÈS que `max` octets sont dépassés (sans attendre la fin,
 * même sans Content-Length) : le flux est annulé, `surDepassement` est appelé (abandon de la requête) et
 * `PdfTropGros` est levée.
 */
export async function lireFluxBorne(
  flux: ReadableStream<Uint8Array>,
  max: number,
  surDepassement: () => void = () => undefined
): Promise<Uint8Array> {
  const lecteur = flux.getReader()
  const morceaux: Uint8Array[] = []
  let total = 0
  try {
    for (;;) {
      const { done, value } = await lecteur.read()
      if (done) break
      if (!value) continue
      total += value.byteLength
      if (total > max) {
        surDepassement()
        await lecteur.cancel().catch(() => undefined)
        throw new PdfTropGros()
      }
      morceaux.push(value)
    }
  } finally {
    lecteur.releaseLock()
  }
  const sortie = new Uint8Array(total)
  let pos = 0
  for (const m of morceaux) {
    sortie.set(m, pos)
    pos += m.byteLength
  }
  return sortie
}

/** Taille annoncée (Content-Length / getTotalBytes) qui dépasse déjà la limite ; 0 ou inconnu → non. */
export function tailleAnnonceeTropGrosse(annoncee: number | string | null | undefined, max: number): boolean {
  const n = typeof annoncee === 'string' ? Number(annoncee) : (annoncee ?? 0)
  return Number.isFinite(n) && n > max
}
