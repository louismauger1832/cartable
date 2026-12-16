import { describe, expect, it } from 'vitest'
import { MAX_COTE_CAPTURE, MAX_PIXELS_CAPTURE } from '../../../../shared/captures'
import { PT_VERS_CSS, disposerPages } from './calculs'
import {
  COTE_MIN_ZONE,
  decalageRendu,
  echelleCapture,
  intersection,
  matriceVue,
  normaliserRotation,
  pointFeuille,
  rectDepuisPoints,
  tailleCssZone,
  versPdf,
  versVue,
  zoneDansPage,
  zoneEnPdf,
  type PlacePage
} from './captureZone'

const A4 = { largeur: 595, hauteur: 842 }

/** Emplacement de la page i tel que le moteur le pose (pages centrées dans la feuille). */
function place(zoom: number, i = 0, n = 3, largeurFeuille = 1200): PlacePage {
  const d = disposerPages(Array.from({ length: n }, () => A4), zoom, 12, 16)
  return { gauche: Math.round((largeurFeuille - d.largeurs[i]) / 2), haut: d.hauts[i], largeur: d.largeurs[i], hauteur: d.hauteurs[i] }
}

describe('pointFeuille (défilement)', () => {
  it('le rectangle de la feuille à l’écran porte déjà le défilement', () => {
    // Feuille défilée de 500 px vers le bas et 30 px à droite, conteneur à (200, 100) dans la fenêtre.
    const feuille = { left: 200 - 30, top: 100 - 500 }
    expect(pointFeuille(260, 150, feuille)).toEqual({ x: 90, y: 550 })
  })
})

describe('rectDepuisPoints / intersection', () => {
  it('normalise un tracé dans tous les sens', () => {
    expect(rectDepuisPoints(50, 80, 10, 20)).toEqual({ x: 10, y: 20, width: 40, height: 60 })
    expect(rectDepuisPoints(10, 80, 50, 20)).toEqual({ x: 10, y: 20, width: 40, height: 60 })
  })
  it('intersection vide → null', () => {
    expect(intersection({ x: 0, y: 0, width: 10, height: 10 }, { x: 10, y: 0, width: 5, height: 5 })).toBeNull()
    expect(intersection({ x: 0, y: 0, width: 10, height: 10 }, { x: 5, y: 5, width: 10, height: 10 })).toEqual({ x: 5, y: 5, width: 5, height: 5 })
  })
})

describe('zoneDansPage (zoom, défilement, bornes)', () => {
  it('zoom 100 % : px CSS → points (÷ 96/72)', () => {
    const p = place(1)
    const z = zoneDansPage({ x: p.gauche + 96, y: p.haut + 192, width: 192, height: 96 }, p, A4)!
    expect(z.x).toBeCloseTo(72, 0)
    expect(z.y).toBeCloseTo(144, 0)
    expect(z.width).toBeCloseTo(144, 0)
    expect(z.height).toBeCloseTo(72, 0)
  })

  it('même zone du PDF à 200 % : mêmes points', () => {
    const p1 = place(1)
    const p2 = place(2)
    const a = zoneDansPage({ x: p1.gauche + 96, y: p1.haut + 192, width: 192, height: 96 }, p1, A4)!
    const b = zoneDansPage({ x: p2.gauche + 192, y: p2.haut + 384, width: 384, height: 192 }, p2, A4)!
    for (const k of ['x', 'y', 'width', 'height'] as const) expect(b[k]).toBeCloseTo(a[k], 0)
  })

  it('page 2 : la zone est relative au haut de SA page (défilement de la feuille compris)', () => {
    const p = place(1.5, 1)
    const z = zoneDansPage({ x: p.gauche, y: p.haut, width: 150, height: 150 }, p, A4)!
    expect(z.x).toBe(0)
    expect(z.y).toBe(0)
    expect(z.width).toBeCloseTo(150 / (1.5 * PT_VERS_CSS), 0)
  })

  it('tracé qui déborde de la page : borné à la page', () => {
    const p = place(1)
    const z = zoneDansPage({ x: p.gauche - 100, y: p.haut - 50, width: p.largeur + 300, height: p.hauteur + 400 }, p, A4)!
    expect(z).toEqual({ x: 0, y: 0, width: A4.largeur, height: A4.hauteur })
  })

  it('zone hors de la page ou minuscule : null', () => {
    const p = place(1)
    expect(zoneDansPage({ x: 0, y: 0, width: 10, height: 10 }, p, A4)).toBeNull()
    expect(zoneDansPage({ x: p.gauche + 10, y: p.haut + 10, width: COTE_MIN_ZONE - 1, height: 50 }, p, A4)).toBeNull()
  })

  it('taille CSS de la zone au zoom affiché', () => {
    expect(tailleCssZone({ x: 0, y: 0, width: 72, height: 36 }, 1)).toEqual({ largeur: 96, hauteur: 48 })
    expect(tailleCssZone({ x: 0, y: 0, width: 72, height: 36 }, 2)).toEqual({ largeur: 192, hauteur: 96 })
  })
})

describe('echelleCapture (pleine résolution, bornes)', () => {
  const zone = { x: 0, y: 0, width: 100, height: 50 }
  it('écran 100 % : 2 pixels par pixel CSS', () => {
    const r = echelleCapture(zone, 1, 1)
    expect(r.echelle).toBeCloseTo(2 * PT_VERS_CSS)
    expect(r).toMatchObject({ largeur: 266, hauteur: 133 })
  })
  it('écran plus dense que 2 : densité de l’écran', () => {
    expect(echelleCapture(zone, 1, 3)).toMatchObject({ largeur: 400, hauteur: 200 })
  })
  it('zoom affiché pris en compte, jamais sous 100 %', () => {
    expect(echelleCapture(zone, 2, 1.25)).toMatchObject({ largeur: 533, hauteur: 266 })
    expect(echelleCapture(zone, 0.5, 1)).toEqual(echelleCapture(zone, 1, 1))
  })
  it('page entière à 500 % sur écran dense : bornée en côté et en pixels, proportions gardées', () => {
    const page = { x: 0, y: 0, width: 595, height: 842 }
    const r = echelleCapture(page, 5, 2)
    expect(r.largeur).toBeLessThanOrEqual(MAX_COTE_CAPTURE)
    expect(r.hauteur).toBeLessThanOrEqual(MAX_COTE_CAPTURE)
    expect(r.largeur * r.hauteur).toBeLessThanOrEqual(MAX_PIXELS_CAPTURE)
    expect(r.largeur / r.hauteur).toBeCloseTo(595 / 842, 2)
  })
  it('bande très longue : bornée en côté', () => {
    const r = echelleCapture({ x: 0, y: 0, width: 4000, height: 10 }, 3, 2)
    expect(r.largeur).toBeLessThanOrEqual(MAX_COTE_CAPTURE)
    expect(r.hauteur).toBeGreaterThanOrEqual(1)
  })
  it('valeurs absurdes : repli sûr', () => {
    const r = echelleCapture(zone, Number.NaN, 0)
    expect(r).toMatchObject({ largeur: 266, hauteur: 133 })
  })
})

describe('repère PDF (rotation de la page)', () => {
  // viewBox décalé exprès : [10 20 610 820] (600 × 800 points).
  const vb = [10, 20, 610, 820]

  it('normaliserRotation', () => {
    expect(normaliserRotation(-90)).toBe(270)
    expect(normaliserRotation(450)).toBe(90)
    expect(() => normaliserRotation(45)).toThrow()
  })

  it('matrices identiques à PageViewport de pdf.js', () => {
    expect(matriceVue(vb, 0)).toEqual([1, 0, 0, -1, -10, 820])
    expect(matriceVue(vb, 90)).toEqual([0, 1, 1, 0, -20, -10])
    expect(matriceVue(vb, 180)).toEqual([-1, 0, 0, 1, 610, -20])
    expect(matriceVue(vb, 270)).toEqual([0, -1, -1, 0, 820, 610])
    expect(matriceVue(vb, 0, 2)).toEqual([2, 0, 0, -2, -20, 1640])
  })

  it('le coin haut gauche de la vue est le bon coin du PDF', () => {
    expect(versPdf(matriceVue(vb, 0), 0, 0)).toEqual([10, 820])
    expect(versPdf(matriceVue(vb, 90), 0, 0)).toEqual([10, 20])
    expect(versPdf(matriceVue(vb, 180), 0, 0)).toEqual([610, 20])
    expect(versPdf(matriceVue(vb, 270), 0, 0)).toEqual([610, 820])
  })

  it('aller-retour vue ↔ PDF exact pour toutes les rotations et échelles', () => {
    for (const r of [0, 90, 180, 270]) {
      for (const e of [1, 2.5]) {
        const m = matriceVue(vb, r, e)
        const [x, y] = versPdf(m, 123.5, 77.25)
        const [vx, vy] = versVue(m, x, y)
        expect(vx).toBeCloseTo(123.5, 9)
        expect(vy).toBeCloseTo(77.25, 9)
      }
    }
  })

  it('zone en coordonnées PDF selon la rotation', () => {
    const zone = { x: 100, y: 50, width: 200, height: 100 }
    expect(zoneEnPdf(zone, vb, 0)).toEqual([110, 670, 310, 770])
    expect(zoneEnPdf(zone, vb, 90)).toEqual([60, 120, 160, 320])
    expect(zoneEnPdf(zone, vb, 180)).toEqual([310, 70, 510, 170])
    expect(zoneEnPdf(zone, vb, 270)).toEqual([460, 520, 560, 720])
  })

  it('zone tracée à 200 % sur une page tournée de 90° : même zone PDF qu’à 100 %', () => {
    // Page tournée : la vue fait 800 × 600 points.
    const tourne = { largeur: 800, hauteur: 600 }
    const d1 = disposerPages([tourne], 1, 12, 16)
    const d2 = disposerPages([tourne], 2, 12, 16)
    const p1: PlacePage = { gauche: 20, haut: d1.hauts[0], largeur: d1.largeurs[0], hauteur: d1.hauteurs[0] }
    const p2: PlacePage = { gauche: 20, haut: d2.hauts[0], largeur: d2.largeurs[0], hauteur: d2.hauteurs[0] }
    const z1 = zoneDansPage({ x: 20 + 100 * PT_VERS_CSS, y: p1.haut + 50 * PT_VERS_CSS, width: 200 * PT_VERS_CSS, height: 100 * PT_VERS_CSS }, p1, tourne)!
    const z2 = zoneDansPage({ x: 20 + 200 * PT_VERS_CSS, y: p2.haut + 100 * PT_VERS_CSS, width: 400 * PT_VERS_CSS, height: 200 * PT_VERS_CSS }, p2, tourne)!
    const a = zoneEnPdf(z1, vb, 90)
    const b = zoneEnPdf(z2, vb, 90)
    a.forEach((v, k) => expect(b[k]).toBeCloseTo(v, 0))
    a.forEach((v, k) => expect(v).toBeCloseTo([60, 120, 160, 320][k], 0))
  })

  it('décalage du rendu : le coin de la zone tombe au pixel (0, 0)', () => {
    const e = 4
    const zone = { x: 100, y: 50, width: 200, height: 100 }
    const { offsetX, offsetY } = decalageRendu(zone, e)
    const m = matriceVue(vb, 90, e)
    const coin = versPdf(matriceVue(vb, 90), zone.x, zone.y)
    const [px, py] = versVue(m, coin[0], coin[1])
    expect(px + offsetX).toBeCloseTo(0, 9)
    expect(py + offsetY).toBeCloseTo(0, 9)
  })
})
