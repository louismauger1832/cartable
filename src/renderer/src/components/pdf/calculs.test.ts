import { describe, expect, it } from 'vitest'
import {
  PT_VERS_CSS,
  ajouterSurlignage,
  bornerZoom,
  chevaucheSurlignage,
  construireTextePage,
  dimensionsCanvas,
  disposerPages,
  localiser,
  normaliserPourRecherche,
  pageALaPosition,
  pageCourante,
  pagesVisibles,
  retirerSurlignage,
  trouverOccurrences,
  zoomAjusteLargeur,
  zoomAjustePage,
  zoomSuivant
} from './calculs'

const A4 = { largeur: 595, hauteur: 842 }

describe('zoom', () => {
  it('borne', () => {
    expect(bornerZoom(10)).toBe(5)
    expect(bornerZoom(0.01)).toBe(0.25)
    expect(bornerZoom(NaN)).toBe(1)
  })
  it('paliers', () => {
    expect(zoomSuivant(1, 1)).toBe(1.1)
    expect(zoomSuivant(1, -1)).toBe(0.9)
    expect(zoomSuivant(1.03, 1)).toBe(1.1)
    expect(zoomSuivant(1.03, -1)).toBe(1)
    expect(zoomSuivant(5, 1)).toBe(5)
    expect(zoomSuivant(0.25, -1)).toBe(0.25)
  })
  it('ajuster à la largeur et à la page', () => {
    // 595 pt × 4/3 = 793,3 px à 100 %.
    expect(zoomAjusteLargeur(793.33 + 32, 595, 16)).toBeCloseTo(1, 2)
    expect(zoomAjustePage(2000, 842 * PT_VERS_CSS + 32, A4, 16)).toBeCloseTo(1, 2)
    expect(zoomAjustePage(400, 2000, A4, 0)).toBeCloseTo(400 / (595 * PT_VERS_CSS), 5)
  })
})

describe('disposition des pages', () => {
  const d = disposerPages([A4, A4, { largeur: 842, hauteur: 595 }], 1, 12, 16)
  it('empile avec marges et écarts', () => {
    expect(d.hauts[0]).toBe(16)
    expect(d.hauteurs[0]).toBe(Math.round(842 * PT_VERS_CSS))
    expect(d.hauts[1]).toBe(16 + d.hauteurs[0] + 12)
    expect(d.hauteurTotale).toBe(d.hauts[2] + d.hauteurs[2] + 16)
    expect(d.largeurMax).toBe(Math.round(842 * PT_VERS_CSS))
  })
  it('document vide', () => {
    expect(disposerPages([], 1, 12, 16)).toMatchObject({ hauts: [], hauteurTotale: 32, largeurMax: 0 })
  })
})

describe('pages visibles', () => {
  // 100 pages de 1000 px, écart 10, marge 10 : la page i commence à 10 + 1010 i.
  const n = 100
  const hauts = Array.from({ length: n }, (_, i) => 10 + 1010 * i)
  const hauteurs = Array.from({ length: n }, () => 1000)

  it('début du document', () => {
    expect(pagesVisibles(hauts, hauteurs, 0, 800)).toEqual({ premiere: 0, derniere: 0, debut: 0, fin: 1 })
  })
  it('deux pages à cheval', () => {
    expect(pagesVisibles(hauts, hauteurs, 900, 800)).toEqual({ premiere: 0, derniere: 1, debut: 0, fin: 2 })
  })
  it('milieu, marge 1 de chaque côté', () => {
    const y = hauts[50] + 100
    expect(pagesVisibles(hauts, hauteurs, y, 800)).toEqual({ premiere: 50, derniere: 50, debut: 49, fin: 51 })
  })
  it('vue haute qui montre plusieurs pages', () => {
    expect(pagesVisibles(hauts, hauteurs, hauts[10], 3000)).toEqual({ premiere: 10, derniere: 12, debut: 9, fin: 13 })
  })
  it('fin du document et dépassement', () => {
    expect(pagesVisibles(hauts, hauteurs, hauts[99] + 500, 800)).toEqual({ premiere: 99, derniere: 99, debut: 98, fin: 99 })
    expect(pagesVisibles(hauts, hauteurs, 1e9, 800)).toEqual({ premiere: 99, derniere: 99, debut: 98, fin: 99 })
  })
  it('écart entre deux pages', () => {
    // y dans l'écart après la page 3 : la première page visible est la 4.
    expect(pageALaPosition(hauts, hauteurs, hauts[3] + 1005)).toBe(4)
  })
  it('cas limites', () => {
    expect(pagesVisibles([], [], 0, 800)).toBeNull()
    expect(pagesVisibles(hauts, hauteurs, 0, 0)).toBeNull()
    expect(pagesVisibles(hauts, hauteurs, 0, 800, 0)).toEqual({ premiere: 0, derniere: 0, debut: 0, fin: 0 })
  })
  it('page courante = tiers haut de la vue', () => {
    expect(pageCourante(hauts, hauteurs, hauts[7] + 900, 900)).toBe(8)
    expect(pageCourante(hauts, hauteurs, hauts[7] + 600, 900)).toBe(7)
  })
})

describe('taille des canvases', () => {
  it('net en devicePixelRatio', () => {
    expect(dimensionsCanvas(800, 1000, 1.5)).toEqual({ largeur: 1200, hauteur: 1500, echelle: 1.5 })
  })
  it('plafonné pour les très grands zooms', () => {
    const d = dimensionsCanvas(4000, 5000, 2, 16_777_216)
    expect(d.largeur * d.hauteur).toBeLessThanOrEqual(16_777_216)
    expect(d.echelle).toBeLessThan(2)
  })
})

describe('texte et recherche', () => {
  const page = construireTextePage([
    { str: 'Théorème de ', hasEOL: false },
    { str: 'Pythagore', hasEOL: true },
    { str: '', hasEOL: false },
    { str: 'Énoncé : a² + b² = c²', hasEOL: true }
  ])
  it('concatène et repère les débuts', () => {
    expect(page.texte).toBe('Théorème de Pythagore\n' + 'Énoncé : a² + b² = c²\n')
    expect(page.debuts).toEqual([0, 12, 22, 22])
    expect(page.normalise.length).toBe(page.texte.length)
  })
  it('normalise sans changer les longueurs', () => {
    expect(normaliserPourRecherche('ÉLÈVE Œuvre\tfin')).toBe('eleve œuvre fin')
    const s = 'ﬁn 😀 ß'
    expect(normaliserPourRecherche(s).length).toBe(s.length)
  })
  it('trouve les occurrences (insensible aux accents et à la casse)', () => {
    expect(trouverOccurrences(page.normalise, normaliserPourRecherche('THEOREME'))).toEqual([0])
    expect(trouverOccurrences(page.normalise, 'pythagore enonce')).toEqual([12])
    expect(trouverOccurrences('aaaa', 'aa')).toEqual([0, 2])
    expect(trouverOccurrences('abc', '')).toEqual([])
  })
  it('localise une position dans les éléments', () => {
    expect(localiser(page.debuts, 0)).toEqual({ index: 0, decalage: 0 })
    expect(localiser(page.debuts, 14)).toEqual({ index: 1, decalage: 2 })
    // Élément vide en 22 : la position 22 revient au dernier élément qui commence là.
    expect(localiser(page.debuts, 22)).toEqual({ index: 3, decalage: 0 })
    expect(localiser([], 3)).toEqual({ index: -1, decalage: 0 })
  })
})

describe('surlignages', () => {
  it('ajoute et fusionne', () => {
    let l = ajouterSurlignage([], { page: 0, debut: 10, fin: 20 })
    l = ajouterSurlignage(l, { page: 0, debut: 15, fin: 30 })
    l = ajouterSurlignage(l, { page: 1, debut: 0, fin: 5 })
    l = ajouterSurlignage(l, { page: 0, debut: 30, fin: 35 }) // touche : fusion
    expect(l).toEqual([
      { page: 0, debut: 10, fin: 35 },
      { page: 1, debut: 0, fin: 5 }
    ])
    expect(ajouterSurlignage(l, { page: 0, debut: 5, fin: 5 })).toEqual(l)
  })
  it('retire en coupant', () => {
    const l = [{ page: 0, debut: 10, fin: 40 }]
    expect(retirerSurlignage(l, { page: 0, debut: 20, fin: 30 })).toEqual([
      { page: 0, debut: 10, fin: 20 },
      { page: 0, debut: 30, fin: 40 }
    ])
    expect(retirerSurlignage(l, { page: 0, debut: 0, fin: 50 })).toEqual([])
    expect(retirerSurlignage(l, { page: 1, debut: 0, fin: 50 })).toEqual(l)
  })
  it('chevauchement', () => {
    const l = [{ page: 2, debut: 10, fin: 20 }]
    expect(chevaucheSurlignage(l, { page: 2, debut: 19, fin: 25 })).toBe(true)
    expect(chevaucheSurlignage(l, { page: 2, debut: 20, fin: 25 })).toBe(false)
    expect(chevaucheSurlignage(l, { page: 1, debut: 0, fin: 50 })).toBe(false)
  })
})
