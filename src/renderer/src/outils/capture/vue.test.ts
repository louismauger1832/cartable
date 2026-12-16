import { describe, expect, it } from 'vitest'
import {
  VUE_ORIGINE,
  ZOOM_MAX_IMAGE,
  bornerVue,
  cadreContenu,
  coefficientLissage,
  deplacer,
  estArrivee,
  facteurMolette,
  interpoler,
  transformCss,
  zoomAutour
} from './vue'

const cadre = { x: 0, y: 0, largeur: 400, hauteur: 200 }

describe('cadreContenu', () => {
  it('image contenue et centrée (bandes si les proportions diffèrent)', () => {
    expect(cadreContenu({ largeur: 400, hauteur: 400 }, { largeur: 800, hauteur: 400 })).toEqual({ x: 0, y: 100, largeur: 400, hauteur: 200 })
    expect(cadreContenu({ largeur: 400, hauteur: 200 }, { largeur: 1600, hauteur: 800 })).toEqual(cadre)
  })
  it('tailles nulles : pas de division par zéro', () => {
    expect(cadreContenu({ largeur: 0, hauteur: 0 }, { largeur: 10, hauteur: 10 })).toEqual({ x: 0, y: 0, largeur: 0, hauteur: 0 })
  })
})

describe('zoomAutour', () => {
  it('le point sous le curseur reste fixe', () => {
    const v = zoomAutour(VUE_ORIGINE, 2, 100, 50, cadre)
    expect(v.s).toBe(2)
    // Point de l'image sous (100, 50) avant : (100, 50) ; après : t + s·q = (100, 50).
    expect(v.tx + v.s * 100).toBeCloseTo(100)
    expect(v.ty + v.s * 50).toBeCloseTo(50)
  })
  it('zoom borné entre 1 et ZOOM_MAX_IMAGE', () => {
    expect(zoomAutour(VUE_ORIGINE, 0.2, 10, 10, cadre)).toEqual(VUE_ORIGINE)
    expect(zoomAutour({ s: 10, tx: 0, ty: 0 }, 5, 0, 0, cadre).s).toBe(ZOOM_MAX_IMAGE)
  })
  it('dézoomer jusqu’à 1 recentre l’image', () => {
    const v = zoomAutour({ s: 3, tx: -500, ty: -200 }, 0.1, 380, 190, cadre)
    expect(v).toEqual(VUE_ORIGINE)
  })
  it('avec un cadre décalé (bandes), le point fixe tient compte du cadre', () => {
    const c = { x: 0, y: 100, largeur: 400, hauteur: 200 }
    const v = zoomAutour(VUE_ORIGINE, 2, 200, 200, c)
    expect(c.x + v.tx + v.s * 200).toBeCloseTo(200)
    expect(c.y + v.ty + v.s * 100).toBeCloseTo(200)
  })
})

describe('deplacer / bornerVue', () => {
  it('à 100 %, l’image ne bouge pas', () => {
    expect(deplacer(VUE_ORIGINE, 50, -30, cadre)).toEqual(VUE_ORIGINE)
  })
  it('zoomée, elle couvre toujours le cadre', () => {
    const v = { s: 2, tx: -100, ty: -50 }
    expect(deplacer(v, 500, 500, cadre)).toEqual({ s: 2, tx: 0, ty: 0 })
    expect(deplacer(v, -5000, -5000, cadre)).toEqual({ s: 2, tx: -400, ty: -200 })
    expect(deplacer(v, -10, 20, cadre)).toEqual({ s: 2, tx: -110, ty: -30 })
  })
  it('valeurs non finies : vue d’origine', () => {
    expect(bornerVue({ s: Number.NaN, tx: Number.POSITIVE_INFINITY, ty: Number.NaN }, cadre)).toEqual(VUE_ORIGINE)
  })
})

describe('molette et lissage (vrai temps écoulé)', () => {
  it('molette vers le haut = zoom avant, symétrique', () => {
    const avant = facteurMolette(-100, 0)
    const arriere = facteurMolette(100, 0)
    expect(avant).toBeGreaterThan(1)
    expect(avant * arriere).toBeCloseTo(1)
    expect(facteurMolette(-3, 1)).toBeCloseTo(facteurMolette(-99, 0))
  })
  it('le lissage dépend du temps écoulé, pas du nombre d’images', () => {
    // 240 images de 1/240 s = 60 images de 1/60 s = 1 seconde.
    const k240 = coefficientLissage(1 / 240, 0.07)
    const k60 = coefficientLissage(1 / 60, 0.07)
    expect(1 - (1 - k240) ** 4).toBeCloseTo(k60, 10)
    expect(coefficientLissage(0, 0.07)).toBe(0)
    expect(coefficientLissage(0.1, 0)).toBe(1)
  })
  it('interpoler converge vers la cible', () => {
    const a = VUE_ORIGINE
    const b = { s: 4, tx: -300, ty: -100 }
    let v = a
    for (let i = 0; i < 240; i++) v = interpoler(v, b, coefficientLissage(1 / 240, 0.07))
    expect(estArrivee(v, b, cadre)).toBe(true)
    const milieu = interpoler(a, b, 0.5)
    expect(milieu.s).toBeCloseTo(2) // échelle logarithmique
  })
  it('transform CSS (translate + scale seulement)', () => {
    expect(transformCss({ s: 2, tx: -10, ty: -5 }, { x: 0, y: 30, largeur: 1, hauteur: 1 })).toBe('translate(-10px, 25px) scale(2)')
  })
})
