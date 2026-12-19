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
  memeCible,
  normaliser,
  messageMembres,
  oublier,
  proposeesDe,
  selectionActive,
  type FonctionEquation,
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

/** Sélection avec les fonctions nommées allumées. */
const sel = (noms: string[], relation: Relation | null = null): Selection => ({ allumees: noms, relation })
const FG = (r: Relation): Selection => sel(['f', 'g'], r)

/** Fonctions vues par le sélecteur (toutes lues par défaut). */
const fonctions = (etats: EtatMembre[], fs: Array<Expression | null> = etats.map(() => null), noms: string[] = NOMS): FonctionEquation[] =>
  etats.map((etat, i) => ({ nom: noms[i], etat, f: fs[i] ?? null }))

const intervalle = (de: Intervalle['de'], a: Intervalle['a'], deInclus = false, aInclus = false): Intervalle => ({ de, a, deInclus, aInclus })

describe('sélecteur (v4 : un bouton par fonction définie)', () => {
  it('rien par défaut, aucune aide avec deux fonctions', () => {
    expect(SELECTION_VIDE).toEqual({ allumees: [], relation: null })
    expect(membresDe(SELECTION_VIDE, NOMS)).toBeNull()
    expect(selectionActive(SELECTION_VIDE, NOMS)).toBe(false)
    expect(aideSelecteur(SELECTION_VIDE, NOMS)).toBeNull()
    expect(cibleEquation(SELECTION_VIDE, fonctions(['ok', 'ok', 'ok']))).toBeNull()
  })

  it('une seule fonction définie : aide pour en ajouter une deuxième', () => {
    expect(aideSelecteur(SELECTION_VIDE, ['f'])).toBe('Ajoute et saisis une deuxième fonction pour écrire une équation ou une inéquation.')
  })

  it('seules les fonctions non vides sont proposées, dans l’ordre de la liste', () => {
    expect(proposeesDe(fonctions(['ok', 'vide', 'erreur']))).toEqual(['f', 'h'])
  })

  it('membres pris dans l’ordre de la liste parmi les fonctions allumées', () => {
    expect(membresDe(sel(['f', 'g']), NOMS)).toEqual(['f', 'g'])
    expect(membresDe(sel(['h', 'f']), NOMS)).toEqual(['f', 'h'])
    expect(membresDe(sel(['f', 'g', 'h']), NOMS)).toEqual(['f', 'g', 'h'])
    // L'ordre d'allumage ne compte pas : h puis f donne f et h.
    expect(membresDe(basculer(basculer(SELECTION_VIDE, 'h', NOMS), 'f', NOMS), NOMS)).toEqual(['f', 'h'])
    // Une fonction allumée mais plus proposée (vidée) ne compte pas.
    expect(membresDe(sel(['f', 'g']), ['f', 'h'])).toBeNull()
  })

  it('autant de fonctions que la liste en compte : cinq membres', () => {
    const noms = ['f', 'g', 'h', 'p', 'q']
    expect(membresDe(sel(['q', 'p', 'h', 'g', 'f']), noms)).toEqual(noms)
  })

  it('0 ou 1 fonction allumée : pas de calcul, message court', () => {
    const aide = 'Choisis deux fonctions (ou plus pour une égalité).'
    expect(aideSelecteur(sel(['g']), NOMS)).toBe(aide)
    expect(aideSelecteur(sel([], '<'), NOMS)).toBe(aide)
    expect(aideSelecteur(sel(['h'], '='), NOMS)).toBe(aide)
    const x = expr('x')
    expect(cibleEquation(sel(['f'], '='), fonctions(['ok', 'ok', 'ok'], [x, x, x]))).toBeNull()
    expect(aideSelecteur(sel(['f', 'g']), NOMS)).toBe('Choisis =, <, ≤, > ou ≥.')
    expect(aideSelecteur(sel(['f', 'g', 'h']), NOMS)).toBe('Choisis = (seule relation possible dès trois fonctions).')
    expect(aideSelecteur(sel(['f', 'g'], '<='), NOMS)).toBeNull()
  })

  it('basculer allume puis éteint', () => {
    const s = basculer(SELECTION_VIDE, 'g', NOMS)
    expect(s).toEqual({ allumees: ['g'], relation: null })
    expect(basculer(s, 'g', NOMS)).toEqual(SELECTION_VIDE)
  })

  it('toutes les relations pour deux membres, seulement « = » dès trois', () => {
    for (const r of ['=', '<', '<=', '>', '>='] as const) expect(relationPermise(2, r)).toBe(true)
    for (const n of [3, 4, 7]) {
      expect(relationPermise(n, '=')).toBe(true)
      for (const r of ['<', '<=', '>', '>='] as const) expect(relationPermise(n, r)).toBe(false)
    }
  })

  it('choisir puis rechoisir la relation la retire', () => {
    const r = choisirRelation(sel(['f', 'g']), '<', NOMS)
    expect(r).toEqual(FG('<'))
    expect(choisirRelation(r, '<', NOMS).relation).toBeNull()
  })

  it('allumer la troisième ramène une inéquation à « = » ; une inéquation est refusée dès trois', () => {
    const s = basculer(sel(['f', 'g'], '<='), 'h', NOMS)
    expect(s).toEqual({ allumees: ['f', 'g', 'h'], relation: '=' })
    expect(choisirRelation(s, '>', NOMS)).toBe(s)
    // Éteindre l'une des trois garde « = ».
    expect(basculer(s, 'f', NOMS)).toEqual({ allumees: ['g', 'h'], relation: '=' })
  })

  it('verdict J5c : h vidée, « < » choisi, h ressaisie → retour à « = »', () => {
    let s = sel(['f', 'g', 'h'], '=')
    // h vidée : seules f et g sont proposées, « < » devient possible.
    s = choisirRelation(s, '<', ['f', 'g'])
    expect(s).toEqual(sel(['f', 'g', 'h'], '<'))
    expect(normaliser(s, ['f', 'g'])).toBe(s)
    // h ressaisie : trois membres, l'inéquation repasse à « = ».
    expect(normaliser(s, NOMS)).toEqual(sel(['f', 'g', 'h'], '='))
    const x = expr('x')
    const cible = cibleEquation(s, fonctions(['ok', 'ok', 'ok'], [x, expr('x^2'), expr('x^3')]))!
    expect(cible.relation).toBe('=')
    expect(cible.membres).toEqual(['f', 'g', 'h'])
  })

  it('oublier une fonction supprimée', () => {
    expect(oublier(sel(['f', 'g'], '<'), 'g')).toEqual(sel(['f'], '<'))
    const s = sel(['f'])
    expect(oublier(s, 'p')).toBe(s)
  })

  it('cible : membres et expressions dans l’ordre', () => {
    const [a, b, c] = [expr('x'), expr('x^2'), expr('x^3')]
    const cible = cibleEquation(sel(['h', 'f'], '>'), fonctions(['ok', 'ok', 'ok'], [a, b, c]))!
    expect(cible.membres).toEqual(['f', 'h'])
    expect(cible.fs).toEqual([a, c])
    expect(cible.message).toBeNull()
  })

  it('cible à quatre membres pour « = »', () => {
    const fs = ['x', 'x^2', 'x^3', 'x^4'].map(expr)
    const cible = cibleEquation(sel(['f', 'g', 'h', 'p'], '='), fonctions(['ok', 'ok', 'ok', 'ok'], fs, ['f', 'g', 'h', 'p']))!
    expect(cible.membres).toEqual(['f', 'g', 'h', 'p'])
    expect(cible.fs).toEqual(fs)
  })

  it('même cible : identité gardée si rien d’utile ne change', () => {
    const [a, b] = [expr('x'), expr('x^2')]
    const c1 = cibleEquation(FG('='), fonctions(['ok', 'ok', 'vide'], [a, b, null]))
    const c2 = cibleEquation(FG('='), fonctions(['ok', 'ok', 'ok'], [a, b, expr('x^3')]))
    expect(memeCible(c1, c2)).toBe(true)
    const c3 = cibleEquation(FG('='), fonctions(['ok', 'ok', 'vide'], [a, expr('x^3'), null]))
    expect(memeCible(c1, c3)).toBe(false)
    expect(memeCible(c1, cibleEquation(FG('<'), fonctions(['ok', 'ok', 'vide'], [a, b, null])))).toBe(false)
    expect(memeCible(null, null)).toBe(true)
    expect(memeCible(c1, null)).toBe(false)
  })

  it('libellés et LaTeX de l’équation', () => {
    expect(libelleMembres(['g', 'h'])).toBe('g et h')
    expect(libelleMembres(['f', 'g', 'h'])).toBe('f, g et h')
    expect(texEquation(['f', 'g'], '<=')).toBe('f(x) \\leq g(x)')
    expect(texEquation(['f', 'h'], '>')).toBe('f(x) > h(x)')
    expect(texEquation(['f', 'g', 'h', 'p'], '=')).toBe('f(x) = g(x) = h(x) = p(x)')
  })
})

describe('membres absents ou illisibles', () => {
  it('messages clairs', () => {
    expect(messageMembres(['f', 'g'], ['ok', 'vide'])).toBe('Saisis g pour résoudre f et g.')
    expect(messageMembres(['f', 'g', 'h'], ['ok', 'vide', 'vide'])).toBe('Saisis g et h pour résoudre f, g et h.')
    expect(messageMembres(['f', 'h'], ['erreur', 'ok'])).toBe('f est illisible : corrige la saisie.')
    expect(messageMembres(['g', 'h'], ['erreur', 'erreur'])).toBe('g et h sont illisibles : corrige la saisie.')
    expect(messageMembres(['f', 'g'], ['ok', 'ok'])).toBeNull()
  })

  it('la cible porte le message et résoudre ne lance pas le moteur', () => {
    const c = cibleEquation(FG('='), fonctions(['ok', 'erreur', 'ok'], [expr('x'), null, null]))
    expect(c).not.toBeNull()
    let appels = 0
    const r = resoudre(c!, () => {
      appels++
      throw new Error('ne doit pas être appelé')
    }, messageErreur)
    expect(r).toEqual({ etat: 'membres', message: 'g est illisible : corrige la saisie.' })
    expect(appels).toBe(0)
  })

  it('un moteur qui lève donne une panne lisible, jamais d’exception', () => {
    const c = cibleEquation(FG('<'), fonctions(['ok', 'ok', 'vide'], [expr('x'), expr('x^2'), null]))!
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
    const c = cibleEquation(FG(rel), fonctions(['ok', 'ok', 'vide'], [expr(a), expr(b), null]))!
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
    const c = cibleEquation(FG(rel), fonctions(['ok', 'ok', 'vide'], [expr(a), expr(b), null]))!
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
