import { describe, expect, it } from 'vitest'
import type { Comparaison, Expression, Intervalle, Relation } from '../logique/fonctions/contrat'
import { comparer, lire } from '../logique/fonctions/moteur'
import {
  SELECTION_VIDE,
  aideSelecteur,
  approxIntersection,
  bandes,
  basculer,
  choisirRelation,
  cibleEquation,
  libelleMembres,
  marquesDe,
  membresDe,
  messageMembres,
  selectionActive,
  type Selection,
  texteSansPoint,
  relationPermise,
  resoudre,
  texEquation,
  texIntersection,
  type EtatMembre
} from './selectionEquation'
import type { Vue } from './vue'

const NOMS = ['f', 'g', 'h']
const messageErreur = (e: unknown): string => (e instanceof Error ? e.message : 'panne')

function expr(t: string): Expression {
  const l = lire(t)
  if (!l.ok) throw new Error(l.erreur)
  return l.f
}

/** Sélection avec les fonctions de rangs donnés allumées. */
const sel = (rangs: number[], relation: Relation | null = null): Selection => ({
  allumees: [0, 1, 2].map((i) => rangs.includes(i)) as unknown as Selection['allumees'],
  relation
})
const FG = (r: Relation): Selection => sel([0, 1], r)

const intervalle = (de: Intervalle['de'], a: Intervalle['a'], deInclus = false, aInclus = false): Intervalle => ({ de, a, deInclus, aInclus })

describe('sélecteur (v3 : f, g, h à bascule)', () => {
  it('rien par défaut, aucune aide', () => {
    expect(SELECTION_VIDE).toEqual({ allumees: [false, false, false], relation: null })
    expect(membresDe(SELECTION_VIDE)).toBeNull()
    expect(selectionActive(SELECTION_VIDE)).toBe(false)
    expect(aideSelecteur(SELECTION_VIDE)).toBeNull()
    expect(cibleEquation(SELECTION_VIDE, ['ok', 'ok', 'ok'], [null, null, null], NOMS)).toBeNull()
  })

  it('membres pris dans l’ordre f, g, h parmi les fonctions allumées', () => {
    expect(membresDe(sel([0, 1]))).toBe('fg')
    expect(membresDe(sel([0, 2]))).toBe('fh')
    expect(membresDe(sel([1, 2]))).toBe('gh')
    expect(membresDe(sel([0, 1, 2]))).toBe('fgh')
    // L'ordre d'allumage ne compte pas : h puis f donne f et h.
    expect(membresDe(basculer(basculer(SELECTION_VIDE, 2), 0))).toBe('fh')
  })

  it('0 ou 1 fonction allumée : pas de calcul, message court', () => {
    const aide = 'Choisis deux fonctions (ou trois pour f = g = h).'
    expect(aideSelecteur(sel([1]))).toBe(aide)
    expect(aideSelecteur(sel([], '<'))).toBe(aide)
    expect(aideSelecteur(sel([2], '='))).toBe(aide)
    expect(cibleEquation(sel([0], '='), ['ok', 'ok', 'ok'], [expr('x'), expr('x'), expr('x')], NOMS)).toBeNull()
    expect(aideSelecteur(sel([0, 1]))).toBe('Choisis =, <, ≤, > ou ≥.')
    expect(aideSelecteur(sel([0, 1], '<='))).toBeNull()
  })

  it('basculer allume puis éteint', () => {
    const s = basculer(SELECTION_VIDE, 1)
    expect(s).toEqual({ allumees: [false, true, false], relation: null })
    expect(basculer(s, 1)).toEqual(SELECTION_VIDE)
  })

  it('toutes les relations pour deux membres, seulement « = » pour trois', () => {
    for (const r of ['=', '<', '<=', '>', '>='] as const) expect(relationPermise('fg', r)).toBe(true)
    expect(relationPermise('fgh', '=')).toBe(true)
    for (const r of ['<', '<=', '>', '>='] as const) expect(relationPermise('fgh', r)).toBe(false)
  })

  it('choisir puis rechoisir la relation la retire', () => {
    const r = choisirRelation(sel([0, 1]), '<')
    expect(r).toEqual(FG('<'))
    expect(choisirRelation(r, '<').relation).toBeNull()
  })

  it('allumer la troisième ramène une inéquation à « = » ; une inéquation est refusée pour trois', () => {
    const s = basculer(sel([0, 1], '<='), 2)
    expect(s).toEqual({ allumees: [true, true, true], relation: '=' })
    expect(choisirRelation(s, '>')).toBe(s)
    // Éteindre l'une des trois garde « = ».
    expect(basculer(s, 0)).toEqual({ allumees: [false, true, true], relation: '=' })
  })

  it('cible : membres et expressions dans l’ordre', () => {
    const [a, b, c] = [expr('x'), expr('x^2'), expr('x^3')]
    const cible = cibleEquation(sel([2, 0], '>'), ['ok', 'ok', 'ok'], [a, b, c], NOMS)!
    expect(cible.membres).toBe('fh')
    expect(cible.fs).toEqual([a, c])
    expect(cible.message).toBeNull()
  })

  it('libellés et LaTeX de l’équation', () => {
    expect(libelleMembres('gh', NOMS)).toBe('g et h')
    expect(libelleMembres('fgh', NOMS)).toBe('f, g et h')
    expect(texEquation('fg', '<=', NOMS)).toBe('f(x) \\leq g(x)')
    expect(texEquation('fh', '>', NOMS)).toBe('f(x) > h(x)')
    expect(texEquation('fgh', '=', NOMS)).toBe('f(x) = g(x) = h(x)')
  })
})

describe('membres absents ou illisibles', () => {
  it('messages clairs', () => {
    expect(messageMembres('fg', ['ok', 'vide', 'ok'], NOMS)).toBe('Saisis g pour résoudre f et g.')
    expect(messageMembres('fgh', ['ok', 'vide', 'vide'], NOMS)).toBe('Saisis g et h pour résoudre f, g et h.')
    expect(messageMembres('fh', ['erreur', 'ok', 'ok'], NOMS)).toBe('f est illisible : corrige la saisie.')
    expect(messageMembres('gh', ['ok', 'erreur', 'erreur'], NOMS)).toBe('g et h sont illisibles : corrige la saisie.')
    expect(messageMembres('fg', ['ok', 'ok', 'vide'], NOMS)).toBeNull()
  })

  it('la cible porte le message et résoudre ne lance pas le moteur', () => {
    const etats: EtatMembre[] = ['ok', 'vide', 'ok']
    const c = cibleEquation(FG('='), etats, [expr('x'), null, null], NOMS)
    expect(c).not.toBeNull()
    let appels = 0
    const r = resoudre(c!, () => {
      appels++
      throw new Error('ne doit pas être appelé')
    }, messageErreur)
    expect(r).toEqual({ etat: 'membres', message: 'Saisis g pour résoudre f et g.' })
    expect(appels).toBe(0)
  })

  it('un moteur qui lève donne une panne lisible, jamais d’exception', () => {
    const c = cibleEquation(FG('<'), ['ok', 'ok', 'vide'], [expr('x'), expr('x^2'), null], NOMS)!
    const r = resoudre(c, () => {
      throw new Error('comparer : à écrire')
    }, messageErreur)
    expect(r).toEqual({ etat: 'panne', message: 'comparer : à écrire' })
    const vide = resoudre(c, () => undefined as unknown as Comparaison, messageErreur)
    expect(vide.etat).toBe('panne')
  })
})

describe('ensemble solution (avec le moteur)', () => {
  const resultat = (a: string, b: string, rel: '=' | '<' | '<=' | '>' | '>='): Comparaison => {
    const c = cibleEquation(FG(rel), ['ok', 'ok', 'vide'], [expr(a), expr(b), null], NOMS)!
    const r = resoudre(c, comparer, messageErreur)
    if (r.etat !== 'ok') throw new Error(`résultat inattendu : ${JSON.stringify(r)}`)
    return r.c
  }

  it('x² = x + 2 : S = {−1 ; 2}, deux points d’intersection', () => {
    const c = resultat('x^2', 'x + 2', '=')
    expect(c.tex.startsWith('S =')).toBe(true)
    expect(c.egalites.points.map((p) => p.x)).toEqual([expect.closeTo(-1, 9), expect.closeTo(2, 9)])
    expect(c.egalites.points.map((p) => p.y)).toEqual([expect.closeTo(1, 9), expect.closeTo(4, 9)])
    expect(texIntersection(c.egalites.points[0])).toBe('x = -1 \\;;\\; y = 1')
  })

  it('x² < x + 2 : un intervalle ]−1 ; 2[ et sa bande', () => {
    const c = resultat('x^2', 'x + 2', '<')
    expect(c.intervalles).toHaveLength(1)
    expect(c.intervalles[0]).toMatchObject({ deInclus: false, aInclus: false })
    const v: Vue = { cx: 0, cy: 0, ux: 50, uy: 50 }
    const [b] = bandes(c.intervalles, v, 1000)
    expect(b.x0).toBeCloseTo(450, 6)
    expect(b.x1).toBeCloseTo(600, 6)
    expect(b.bordGauche).toBe('exclu')
    expect(b.bordDroit).toBe('exclu')
  })
})

describe('verdict v1 (E1, E2)', () => {
  const resultat = (a: string, b: string, rel: '=' | '<' | '<=' | '>' | '>='): Comparaison => {
    const c = cibleEquation(FG(rel), ['ok', 'ok', 'vide'], [expr(a), expr(b), null], NOMS)!
    const r = resoudre(c, comparer, messageErreur)
    if (r.etat !== 'ok') throw new Error(`résultat inattendu : ${JSON.stringify(r)}`)
    return r.c
  }
  const base: Comparaison = { relation: '=', egalites: { points: [], complet: true }, intervalles: [], tex: 'S = \\emptyset', certain: true, echecs: [] }

  it('E1 : membres identiques (2x et x + x) → égaux sur tout le domaine commun, avec = comme avec <', () => {
    for (const rel of ['=', '<', '<='] as const) {
      const c = resultat('2x', 'x + x', rel)
      expect(c.egalites.points).toHaveLength(0)
      expect(texteSansPoint(c)).toBe('Les deux membres sont égaux sur tout le domaine commun.')
    }
  })

  it('E1 : sans point, liste complète ou échecs : textes inchangés', () => {
    expect(texteSansPoint(base)).toBe('Aucun : les courbes ne se coupent pas.')
    const echec = { point: 'equation' as const, raison: 'r', questionWolfram: 'q' }
    expect(texteSansPoint({ ...base, egalites: { points: [], complet: false }, echecs: [echec] })).toBe('Aucun point trouvé.')
  })

  it('E2 : x² − 1 > 0 → aucun point d’égalité sur le graphe, bornes ±1 creuses', () => {
    const c = resultat('x^2 - 1', '0', '>')
    expect(c.egalites.points).toHaveLength(2)
    const m = marquesDe(c)
    expect(m.points).toEqual([])
    const bd = bandes(m.intervalles, { cx: 0, cy: 0, ux: 10, uy: 10 }, 400)
    expect(bd.map((b) => [b.bordGauche, b.bordDroit])).toEqual([[null, 'exclu'], ['exclu', null]])
    expect(marquesDe({ ...c, relation: '<' }).points).toEqual([])
  })

  it('E2 : =, ≤, ≥ gardent les points ; = sans bandes', () => {
    expect(marquesDe(resultat('x^2 - 1', '0', '>=')).points).toHaveLength(2)
    expect(marquesDe(resultat('x^2 - 1', '0', '<=')).points).toHaveLength(2)
    const eq = marquesDe(resultat('x^2 - 1', '0', '='))
    expect(eq.points).toHaveLength(2)
    expect(eq.intervalles).toEqual([])
  })
})

describe('points d’intersection', () => {
  it('forme exacte avec valeur approchée à côté', () => {
    const p = { x: Math.SQRT2, xTex: '\\sqrt{2}', y: 2 }
    expect(texIntersection(p)).toBe('x = \\sqrt{2} \\;;\\; y = 2')
    expect(approxIntersection(p)).toBe('1,41421')
  })

  it('valeur approchée du moteur : pas de « = » ni de doublon', () => {
    const p = { x: 0.739085, xTex: '\\approx 0{,}739085', y: 0.739085 }
    expect(texIntersection(p)).toBe('x \\approx 0{,}739085 \\;;\\; y \\approx 0{,}739085')
    expect(approxIntersection(p)).toBeNull()
  })

  it('entier : pas de valeur approchée', () => {
    expect(approxIntersection({ x: 2, xTex: '2', y: 4 })).toBeNull()
    expect(texIntersection({ x: 2, xTex: '', y: 4 })).toBe('x = 2 \\;;\\; y = 4')
  })
})

describe('bandes sur l’axe des x', () => {
  const v: Vue = { cx: 0, cy: 0, ux: 10, uy: 10 }
  const L = 400 // x visibles : [−20 ; 20]

  it('intervalle fini : bords inclus / exclus', () => {
    expect(bandes([intervalle(0, 1, false, true)], v, L)).toEqual([{ x0: 200, x1: 210, bordGauche: 'exclu', bordDroit: 'inclus' }])
  })

  it('infini : rogné à l’écran, sans point au bord', () => {
    expect(bandes([intervalle('-inf', 0, false, false)], v, L)).toEqual([{ x0: 0, x1: 200, bordGauche: null, bordDroit: 'exclu' }])
    expect(bandes([intervalle('-inf', '+inf')], v, L)).toEqual([{ x0: 0, x1: 400, bordGauche: null, bordDroit: null }])
  })

  it('bord hors écran : rogné et sans point', () => {
    expect(bandes([intervalle(-50, 5, true, true)], v, L)).toEqual([{ x0: 0, x1: 250, bordGauche: null, bordDroit: 'inclus' }])
  })

  it('hors écran ou vide : omis ; singleton inclus : bande nulle', () => {
    expect(bandes([intervalle(30, 40)], v, L)).toEqual([])
    expect(bandes([intervalle(1, 1, false, true)], v, L)).toEqual([])
    expect(bandes([intervalle(2, 1)], v, L)).toEqual([])
    expect(bandes([intervalle(1, 1, true, true)], v, L)).toEqual([{ x0: 210, x1: 210, bordGauche: 'inclus', bordDroit: 'inclus' }])
  })

  it('union : une bande par intervalle', () => {
    const r = bandes([intervalle('-inf', -1), intervalle(0, 1, false, true)], v, L)
    expect(r).toHaveLength(2)
    expect(r[0].x1).toBe(190)
    expect(r[1].x0).toBe(200)
  })
})
