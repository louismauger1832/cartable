import { describe, expect, it } from 'vitest'
import { bornerFraction, calculerDisposition, rectangleAEnvoyer, rectangleFenetre, type EntreeDisposition } from './disposition'

// Zone typique : à droite de la barre latérale repliée (64 px), sous la barre de titre (40) et la barre web (36).
const zone = { x: 64, y: 76, width: 1216, height: 724 }
const base: EntreeDisposition = { zone, lecteur: null, fraction: 0.5, largeurSeparateur: 8, minVue: 360, minLecteur: 380 }
const ok = { presente: true, gelee: false, pleinEcran: false, stable: true }

describe('calculerDisposition', () => {
  it('sans lecteur : la vue prend toute la zone', () => {
    const d = calculerDisposition(base)
    expect(d.vue).toEqual({ x: 0, y: 0, width: 1216, height: 724 })
    expect(d.lecteur).toBeNull()
    expect(rectangleAEnvoyer(zone, d, ok)).toEqual({ x: 64, y: 76, width: 1216, height: 724 })
  })
  it('lecteur plein : pas de vue', () => {
    const d = calculerDisposition({ ...base, lecteur: 'plein' })
    expect(d.vue).toBeNull()
    expect(d.lecteur).toEqual({ x: 0, y: 0, width: 1216, height: 724 })
    expect(rectangleAEnvoyer(zone, d, ok)).toBeNull()
  })
  it('côte à côte : vue à gauche, séparateur, lecteur à droite, sans trou ni chevauchement', () => {
    const d = calculerDisposition({ ...base, lecteur: 'cote-a-cote', fraction: 0.45 })
    expect(d.replie).toBe(false)
    expect(d.vue!.x).toBe(0)
    expect(d.separateur!.x).toBe(d.vue!.width)
    expect(d.lecteur!.x).toBe(d.vue!.width + 8)
    expect(d.vue!.width + 8 + d.lecteur!.width).toBe(1216)
    expect(d.lecteur!.width).toBe(Math.round(1208 * 0.45))
    expect(rectangleAEnvoyer(zone, d, ok)).toEqual({ x: 64, y: 76, width: d.vue!.width, height: 724 })
  })
  it('côte à côte borné par les largeurs minimales', () => {
    expect(calculerDisposition({ ...base, lecteur: 'cote-a-cote', fraction: 0.95 }).vue!.width).toBe(360)
    expect(calculerDisposition({ ...base, lecteur: 'cote-a-cote', fraction: 0.02 }).lecteur!.width).toBe(380)
  })
  it('zone trop étroite : le lecteur se replie en plein', () => {
    const d = calculerDisposition({ ...base, zone: { ...zone, width: 700 }, lecteur: 'cote-a-cote' })
    expect(d.replie).toBe(true)
    expect(d.vue).toBeNull()
    expect(d.lecteur!.width).toBe(700)
  })
  it('bornerFraction', () => {
    expect(bornerFraction(0.5, 1000, 0, 400, 400)).toBe(0.5)
    expect(bornerFraction(0.9, 1000, 0, 400, 400)).toBe(0.6)
    expect(bornerFraction(NaN, 1000, 0, 400, 400)).toBe(0.5)
    expect(bornerFraction(0.3, 500, 0, 400, 400)).toBe(0.5)
  })
})

describe('rectangle envoyé à la vue', () => {
  it('arrondi au pixel (zones fractionnaires)', () => {
    expect(rectangleFenetre({ x: 64.4, y: 76.5, width: 100, height: 100 }, { x: 0, y: 0, width: 300.3, height: 200.6 })).toEqual({
      x: 64,
      y: 77,
      width: 301,
      height: 200
    })
  })
  it('caché quand la page sort, quand la vue est gelée, en plein écran, ou avant la stabilité', () => {
    const d = calculerDisposition(base)
    expect(rectangleAEnvoyer(zone, d, { ...ok, presente: false })).toBeNull()
    expect(rectangleAEnvoyer(zone, d, { ...ok, gelee: true })).toBeNull()
    expect(rectangleAEnvoyer(zone, d, { ...ok, pleinEcran: true })).toBeNull()
    expect(rectangleAEnvoyer(zone, d, { ...ok, stable: false })).toBeNull()
    expect(rectangleAEnvoyer(null, d, ok)).toBeNull()
    expect(rectangleAEnvoyer({ ...zone, width: 0 }, calculerDisposition({ ...base, zone: { ...zone, width: 0 } }), ok)).toBeNull()
  })
})
