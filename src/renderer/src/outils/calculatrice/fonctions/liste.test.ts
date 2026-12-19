import { describe, expect, it } from 'vitest'
import {
  COULEURS,
  LISTE_DEPART,
  ajouter,
  changerTexte,
  couleurDe,
  exempleDe,
  nomDeRang,
  nomLibre,
  rangDeNom,
  rangEtudie,
  supprimable,
  supprimer,
  voisin,
  type FonctionSaisie
} from './liste'

const noms = (l: readonly FonctionSaisie[]): string[] => l.map((d) => d.nom)

describe('noms des fonctions', () => {
  it('f, g, h, p, q, r, s, t, v, w puis f₁, g₁… (sans k)', () => {
    expect(Array.from({ length: 10 }, (_, k) => nomDeRang(k))).toEqual(['f', 'g', 'h', 'p', 'q', 'r', 's', 't', 'v', 'w'])
    expect(nomDeRang(10)).toBe('f₁')
    expect(nomDeRang(11)).toBe('g₁')
    expect(nomDeRang(19)).toBe('w₁')
    expect(nomDeRang(20)).toBe('f₂')
    expect(nomDeRang(100)).toBe('f₁₀')
  })

  it('aucune lettre réservée (e, i, k, n, u, x, y)', () => {
    const premiers = Array.from({ length: 40 }, (_, k) => nomDeRang(k)[0])
    for (const c of 'eiknuxy') expect(premiers).not.toContain(c)
  })

  it('rang ↔ nom', () => {
    for (const k of [0, 3, 10, 11, 25, 110, 131]) expect(rangDeNom(nomDeRang(k))).toBe(k)
    expect(rangDeNom('x')).toBe(-1)
    expect(rangDeNom('k')).toBe(-1)
    expect(rangDeNom('f₀')).toBe(-1)
    expect(rangDeNom('fa')).toBe(-1)
  })

  it('couleurs en boucle, fixes par nom ; f, g, h gardent celles de J5a', () => {
    expect(couleurDe('f')).toBe('#8fa8d8')
    expect(couleurDe('g')).toBe('#7ed4c9')
    expect(couleurDe('h')).toBe('#f0a3c6')
    expect(couleurDe(nomDeRang(COULEURS.length))).toBe(COULEURS[0])
    expect(couleurDe(nomDeRang(COULEURS.length + 1))).toBe(COULEURS[1])
  })

  it('un exemple pour chaque nom', () => {
    expect(exempleDe('f')).toBe('x^3 - 3x')
    expect(exempleDe('w₃').length).toBeGreaterThan(0)
  })
})

describe('ajout et suppression', () => {
  it('au départ, seulement f', () => {
    expect(noms(LISTE_DEPART)).toEqual(['f'])
    expect(supprimable(LISTE_DEPART)).toBe(false)
  })

  it('ajouter : premier nom libre, saisie vide, sans plafond', () => {
    let l: readonly FonctionSaisie[] = LISTE_DEPART
    for (let i = 0; i < 14; i++) l = ajouter(l)
    expect(noms(l)).toEqual(['f', 'g', 'h', 'p', 'q', 'r', 's', 't', 'v', 'w', 'f₁', 'g₁', 'h₁', 'p₁', 'q₁'])
    expect(l[1].texte).toBe('')
  })

  it('un nom supprimé redevient libre (le premier libre est repris)', () => {
    const l = ajouter(ajouter(LISTE_DEPART)) // f, g, h
    const sans = supprimer(l, 'g')
    expect(noms(sans)).toEqual(['f', 'h'])
    expect(nomLibre(sans)).toBe('g')
    expect(noms(ajouter(sans))).toEqual(['f', 'h', 'g'])
  })

  it('on peut supprimer f tant qu’il en reste une autre', () => {
    const l = supprimer(ajouter(LISTE_DEPART), 'f')
    expect(noms(l)).toEqual(['g'])
    expect(noms(ajouter(l))).toEqual(['g', 'f'])
  })

  it('la dernière restante n’est jamais supprimée ; nom inconnu : rien', () => {
    expect(supprimer(LISTE_DEPART, 'f')).toBe(LISTE_DEPART)
    const l = ajouter(LISTE_DEPART)
    expect(supprimer(l, 'z')).toBe(l)
  })

  it('voisin qui prend le focus après suppression : suivant, sinon précédent', () => {
    const l = ajouter(ajouter(LISTE_DEPART)) // f, g, h
    expect(voisin(l, 'f')).toBe('g')
    expect(voisin(l, 'g')).toBe('h')
    expect(voisin(l, 'h')).toBe('g')
    expect(voisin(LISTE_DEPART, 'f')).toBeNull()
    expect(voisin(l, 'z')).toBeNull()
  })

  it('changer une saisie ne touche pas les autres', () => {
    const l = changerTexte(ajouter(LISTE_DEPART), 'g', 'ln(x)')
    expect(l).toEqual([
      { nom: 'f', texte: 'x^3 - 3x' },
      { nom: 'g', texte: 'ln(x)' }
    ])
  })
})

describe('fonction étudiée', () => {
  const l: FonctionSaisie[] = [
    { nom: 'f', texte: '' },
    { nom: 'g', texte: 'x' },
    { nom: 'h', texte: 'x^2' }
  ]
  it('la choisie si elle est lisible', () => {
    expect(rangEtudie(l, [false, true, true], 'h')).toBe(2)
  })
  it('sinon la première lisible (choisie illisible ou supprimée)', () => {
    expect(rangEtudie(l, [false, true, true], 'f')).toBe(1)
    expect(rangEtudie(l, [false, true, true], 'p')).toBe(1)
  })
  it('aucune lisible : −1', () => {
    expect(rangEtudie(l, [false, false, false], 'g')).toBe(-1)
  })
})
