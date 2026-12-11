import { describe, expect, it } from 'vitest'
import { PdfTropGros, TAILLE_MAX_PDF, lireFluxBorne, tailleAnnonceeTropGrosse } from './flux'

/** Flux qui produit `n` morceaux de `taille` octets (ou sans fin si n = Infinity) et compte les lectures. */
function fluxDe(taille: number, n: number): { flux: ReadableStream<Uint8Array>; lus: () => number; annule: () => boolean } {
  let lus = 0
  let annule = false
  const flux = new ReadableStream<Uint8Array>({
    pull(c) {
      if (lus >= n) {
        c.close()
        return
      }
      lus++
      c.enqueue(new Uint8Array(taille).fill(lus % 256))
    },
    cancel() {
      annule = true
    }
  })
  return { flux, lus: () => lus, annule: () => annule }
}

describe('lireFluxBorne', () => {
  it('lit tout sous la limite, dans l’ordre', async () => {
    const { flux } = fluxDe(4, 3)
    const octets = await lireFluxBorne(flux, 100)
    expect(octets.byteLength).toBe(12)
    expect([...octets.slice(0, 5)]).toEqual([1, 1, 1, 1, 2])
  })
  it('accepte exactement la limite', async () => {
    const { flux } = fluxDe(10, 10)
    expect((await lireFluxBorne(flux, 100)).byteLength).toBe(100)
  })
  it('s’arrête dès le dépassement, même sur un flux sans fin (pas de Content-Length)', async () => {
    const f = fluxDe(1024, Number.POSITIVE_INFINITY)
    let abandon = false
    await expect(lireFluxBorne(f.flux, 10 * 1024, () => (abandon = true))).rejects.toBeInstanceOf(PdfTropGros)
    expect(abandon).toBe(true)
    expect(f.annule()).toBe(true)
    // 11 morceaux lus (le 11e dépasse), quelques lectures d'avance du flux au plus : jamais tout le flux.
    expect(f.lus()).toBeLessThan(16)
  })
})

describe('tailleAnnonceeTropGrosse', () => {
  it('compare à la limite (150 Mo)', () => {
    expect(TAILLE_MAX_PDF).toBe(150 * 1024 * 1024)
    expect(tailleAnnonceeTropGrosse(String(TAILLE_MAX_PDF + 1), TAILLE_MAX_PDF)).toBe(true)
    expect(tailleAnnonceeTropGrosse(TAILLE_MAX_PDF, TAILLE_MAX_PDF)).toBe(false)
    expect(tailleAnnonceeTropGrosse(null, TAILLE_MAX_PDF)).toBe(false)
    expect(tailleAnnonceeTropGrosse('', TAILLE_MAX_PDF)).toBe(false)
    expect(tailleAnnonceeTropGrosse('abc', TAILLE_MAX_PDF)).toBe(false)
    expect(tailleAnnonceeTropGrosse(0, TAILLE_MAX_PDF)).toBe(false)
  })
})
