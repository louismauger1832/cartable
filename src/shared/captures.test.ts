import { describe, expect, it } from 'vitest'
import {
  COTE_MIN_FENETRE,
  MAX_COTE_CAPTURE,
  MAX_OCTETS_CAPTURE,
  PAS_CASCADE,
  PAS_CASCADE_MAX,
  avecExtensionPng,
  dimensionsPng,
  dimensionsValides,
  estIdCapture,
  idDepuisHash,
  nomFichierCapture,
  positionCascade,
  tailleInitiale,
  tailleMinimale,
  titreCapture,
  validerDemande
} from './captures'

/** En-tête PNG minimal (signature + bloc IHDR) pour largeur × hauteur. */
function png(l: number, h: number, extra = 16): Uint8Array {
  const o = new Uint8Array(33 + extra)
  o.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52])
  const v = new DataView(o.buffer)
  v.setUint32(16, l)
  v.setUint32(20, h)
  return o
}

const ok = () => ({
  png: png(400, 200),
  largeur: 400,
  hauteur: 200,
  largeurCss: 150,
  hauteurCss: 75,
  nomPdf: 'Maths.pdf',
  page: 3,
  google: true,
  lecteur: { x: 300, y: 40, width: 700, height: 600 }
})

describe('identifiants', () => {
  it('UUID v4 seulement : jamais un chemin', () => {
    expect(estIdCapture('3f2b8c1e-9d4a-4f6b-8a2c-1e5d7f9b0a3c')).toBe(true)
    expect(estIdCapture('../../etc/passwd')).toBe(false)
    expect(estIdCapture('C:\\Users\\Louis\\x.png')).toBe(false)
    expect(estIdCapture('3F2B8C1E-9D4A-4F6B-8A2C-1E5D7F9B0A3C')).toBe(false)
    expect(estIdCapture(42)).toBe(false)
  })
  it('lu dans l’adresse de la fenêtre', () => {
    expect(idDepuisHash('#capture=3f2b8c1e-9d4a-4f6b-8a2c-1e5d7f9b0a3c')).toBe('3f2b8c1e-9d4a-4f6b-8a2c-1e5d7f9b0a3c')
    expect(idDepuisHash('#capture=abc')).toBeNull()
    expect(idDepuisHash('#outil=calculatrice')).toBeNull()
  })
})

describe('validerDemande (bornes)', () => {
  it('demande correcte : copie propre', () => {
    const d = validerDemande({ ...ok(), autre: 'ignoré' })!
    expect(d).not.toBeNull()
    expect(Object.keys(d).sort()).toEqual(['google', 'hauteur', 'hauteurCss', 'largeur', 'largeurCss', 'lecteur', 'nomPdf', 'page', 'png'])
  })
  it('en-tête PNG lu', () => {
    expect(dimensionsPng(png(7, 9))).toEqual({ width: 7, height: 9 })
    expect(dimensionsPng(new Uint8Array(40))).toBeNull()
    expect(dimensionsPng(new Uint8Array(4))).toBeNull()
  })
  it('refuse : pas un PNG, dimensions qui ne correspondent pas, trop grand', () => {
    expect(validerDemande({ ...ok(), png: new Uint8Array(100) })).toBeNull()
    expect(validerDemande({ ...ok(), largeur: 401 })).toBeNull()
    expect(validerDemande({ ...ok(), png: png(MAX_COTE_CAPTURE + 1, 10), largeur: MAX_COTE_CAPTURE + 1, hauteur: 10 })).toBeNull()
    expect(validerDemande({ ...ok(), png: png(5000, 5000), largeur: 5000, hauteur: 5000 })).toBeNull() // 25 Mpx
    const gros = png(400, 200, MAX_OCTETS_CAPTURE)
    expect(validerDemande({ ...ok(), png: gros })).toBeNull()
  })
  it('refuse les types inattendus', () => {
    expect(validerDemande(null)).toBeNull()
    expect(validerDemande({ ...ok(), png: Array.from(png(400, 200)) })).toBeNull()
    expect(validerDemande({ ...ok(), page: 0 })).toBeNull()
    expect(validerDemande({ ...ok(), page: 1.5 })).toBeNull()
    expect(validerDemande({ ...ok(), google: 'oui' })).toBeNull()
    expect(validerDemande({ ...ok(), largeurCss: Number.NaN })).toBeNull()
    expect(validerDemande({ ...ok(), lecteur: { x: 0, y: 0, width: -1, height: 1 } })).toBeNull()
    expect(validerDemande({ ...ok(), nomPdf: 3 })).toBeNull()
  })
  it('nom du PDF tronqué', () => {
    expect(validerDemande({ ...ok(), nomPdf: 'a'.repeat(1000) })!.nomPdf).toHaveLength(300)
  })
  it('dimensionsValides', () => {
    expect(dimensionsValides(4096, 4096)).toBe(true)
    expect(dimensionsValides(0, 10)).toBe(false)
    expect(dimensionsValides(10.5, 10)).toBe(false)
  })
})

describe('titres et noms de fichier', () => {
  it('titre = nom du PDF + page', () => {
    expect(titreCapture('Physique  chap 2.pdf', 4)).toBe('Physique chap 2.pdf · page 4')
    expect(titreCapture('\u0000\n', 1)).toBe('Document.pdf · page 1')
  })
  it('nom de fichier sûr pour Windows', () => {
    expect(nomFichierCapture('Maths.pdf', 3)).toBe('Maths - page 3.png')
    expect(nomFichierCapture('a/b:c*?.PDF', 1)).toBe('a_b_c__ - page 1.png')
    expect(nomFichierCapture('CON.pdf', 2)).toBe('Capture_CON - page 2.png')
    expect(nomFichierCapture('', 2)).toBe('Document - page 2.png')
    expect(nomFichierCapture('x'.repeat(400), 1).length).toBeLessThanOrEqual(140)
  })
  it('extension .png forcée', () => {
    expect(avecExtensionPng('C:\\Images\\a')).toBe('C:\\Images\\a.png')
    expect(avecExtensionPng('C:\\Images\\a.PNG')).toBe('C:\\Images\\a.PNG')
  })
})

describe('taille et cascade des fenêtres', () => {
  const ecran = { x: 0, y: 0, width: 1920, height: 1040 }
  it('taille d’origine = zone à l’écran', () => {
    expect(tailleInitiale(300, 150, ecran)).toEqual({ width: 300, height: 150 })
  })
  it('zone plus grande que l’écran : réduite à 80 %, proportions gardées', () => {
    const t = tailleInitiale(4000, 2000, ecran)
    expect(t.width).toBe(1536)
    expect(t.height).toBe(768)
  })
  it('zone minuscule : agrandie à la taille minimale', () => {
    const t = tailleInitiale(20, 10, ecran)
    expect(t.height).toBe(COTE_MIN_FENETRE)
    expect(t.width).toBe(COTE_MIN_FENETRE * 2)
    expect(tailleMinimale(0.5)).toEqual({ width: COTE_MIN_FENETRE, height: COTE_MIN_FENETRE * 2 })
  })
  it('cascade depuis le coin du lecteur, puis retour au départ', () => {
    const lecteur = { x: 600, y: 80, width: 900, height: 800 }
    const taille = { width: 300, height: 200 }
    const p0 = positionCascade(0, lecteur, taille, ecran)
    const p1 = positionCascade(1, lecteur, taille, ecran)
    expect(p0).toEqual({ x: 632, y: 128 })
    expect(p1).toEqual({ x: 632 + PAS_CASCADE, y: 128 + PAS_CASCADE })
    expect(positionCascade(PAS_CASCADE_MAX, lecteur, taille, ecran)).toEqual(p0)
  })
  it('toujours dans la zone de travail (second écran compris)', () => {
    const second = { x: 1920, y: 0, width: 1280, height: 1000 }
    const p = positionCascade(7, { x: 3000, y: 900, width: 200, height: 100 }, { width: 400, height: 300 }, second)
    expect(p.x + 400).toBeLessThanOrEqual(1920 + 1280)
    expect(p.y + 300).toBeLessThanOrEqual(1000)
    expect(p.x).toBeGreaterThanOrEqual(1920)
  })
})
