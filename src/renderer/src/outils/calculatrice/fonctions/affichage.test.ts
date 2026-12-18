import { describe, expect, it } from 'vitest'
import type { NoeudVariation, Troncon } from '../logique/fonctions/contrat'
import { celluleNoeud, formaterNombre, limites, messageErreur, signeAuNoeud, signeTroncon, texNombre, texRacine, texteValeur, texValeur } from './affichage'

const noeud = (x: NoeudVariation['x'], autre: Partial<NoeudVariation> = {}): NoeudVariation => ({
  x,
  xTex: x === '+inf' ? '+\\infty' : x === '-inf' ? '-\\infty' : String(x),
  interdit: false,
  gauche: 'aucune',
  droite: 'aucune',
  valeur: 'aucune',
  ...autre
})
const monte: Troncon = { signe: '+', sens: 'monte' }
const descend: Troncon = { signe: '-', sens: 'descend' }

describe('nombres à la française', () => {
  it('entiers, décimaux, signe moins', () => {
    expect(formaterNombre(3)).toBe('3')
    expect(formaterNombre(-2)).toBe('−2')
    expect(formaterNombre(2.9999999999999996)).toBe('3')
    expect(formaterNombre(-0)).toBe('0')
    expect(formaterNombre(1.5)).toBe('1,5')
    expect(formaterNombre(Math.PI)).toBe('3,14159')
    expect(formaterNombre(-Math.E, 3)).toBe('−2,72')
  })
  it('très grands, très petits, infinis', () => {
    expect(formaterNombre(1.23456e-7)).toBe('1,235×10⁻⁷')
    expect(formaterNombre(2.5e12)).toBe('2500000000000')
    expect(formaterNombre(2.5e15 + 0.5)).toBe('2,5×10¹⁵')
    expect(formaterNombre(Infinity)).toBe('+∞')
    expect(formaterNombre(-Infinity)).toBe('−∞')
    expect(formaterNombre(NaN)).toBe('?')
  })
  it('LaTeX : virgule entre accolades, puissances de 10', () => {
    expect(texNombre(-1.5)).toBe('-1{,}5')
    expect(texNombre(1.23456e-7)).toBe('1{,}235 \\times 10^{-7}')
    expect(texNombre(1e-9)).toBe('10^{-9}')
    expect(texNombre(-Infinity)).toBe('-\\infty')
  })
  it('valeurs et limites', () => {
    expect(texteValeur('+inf')).toBe('+∞')
    expect(texteValeur('-inf')).toBe('−∞')
    expect(texteValeur(0.5)).toBe('0,5')
    expect(texteValeur('inconnue')).toBe('?')
    expect(texValeur('aucune')).toBe('\\text{pas de limite}')
    expect(texValeur(2)).toBe('2')
  })
})

describe('tableau de variations : x³ − 3x', () => {
  const noeuds = [
    noeud('-inf', { droite: '-inf' }),
    noeud(-1, { gauche: 2, droite: 2, valeur: 2 }),
    noeud(1, { gauche: -2, droite: -2, valeur: -2 }),
    noeud('+inf', { gauche: '+inf' })
  ]
  const troncons = [monte, descend, monte]
  it('limites aux bornes, maximum en haut, minimum en bas', () => {
    expect(celluleNoeud(noeuds, troncons, 0)).toEqual({ interdit: false, unique: { texte: '−∞', niveau: 'bas' } })
    expect(celluleNoeud(noeuds, troncons, 1)).toEqual({ interdit: false, unique: { texte: '2', niveau: 'haut' } })
    expect(celluleNoeud(noeuds, troncons, 2)).toEqual({ interdit: false, unique: { texte: '−2', niveau: 'bas' } })
    expect(celluleNoeud(noeuds, troncons, 3)).toEqual({ interdit: false, unique: { texte: '+∞', niveau: 'haut' } })
  })
  it('f’ s’annule aux extremums', () => {
    const d = (x: number): number => 3 * x * x - 3
    expect(signeAuNoeud(noeuds[1], d)).toBe('0')
    expect(signeAuNoeud(noeuds[0], d)).toBe('')
  })
  it('limites listées aux infinis seulement', () => {
    expect(limites(noeuds)).toEqual(['\\lim\\limits_{x \\to -\\infty} f(x) = -\\infty', '\\lim\\limits_{x \\to +\\infty} f(x) = +\\infty'])
  })
})

describe('tableau de variations : 1/x (valeur interdite)', () => {
  const noeuds = [
    noeud('-inf', { droite: 0 }),
    noeud(0, { interdit: true, gauche: '-inf', droite: '+inf' }),
    noeud('+inf', { gauche: 0 })
  ]
  const troncons = [descend, descend]
  it('limites de part et d’autre des doubles barres', () => {
    expect(celluleNoeud(noeuds, troncons, 1)).toEqual({
      interdit: true,
      gauche: { texte: '−∞', niveau: 'bas' },
      droite: { texte: '+∞', niveau: 'haut' }
    })
    expect(celluleNoeud(noeuds, troncons, 0).unique).toEqual({ texte: '0', niveau: 'haut' })
  })
  it('double barre sur la ligne de f’', () => {
    expect(signeAuNoeud(noeuds[1], (x) => -1 / (x * x))).toBe('‖')
  })
  it('limites à gauche et à droite de 0', () => {
    expect(limites(noeuds, 'g')).toEqual([
      '\\lim\\limits_{x \\to -\\infty} g(x) = 0',
      '\\lim\\limits_{x \\to {0}^{-}} g(x) = -\\infty',
      '\\lim\\limits_{x \\to {0}^{+}} g(x) = +\\infty',
      '\\lim\\limits_{x \\to +\\infty} g(x) = 0'
    ])
  })
})

describe('cas limites du tableau', () => {
  it('ln : borne ouverte en 0, limite à droite', () => {
    const noeuds = [noeud(0, { droite: '-inf' }), noeud('+inf', { gauche: '+inf' })]
    expect(celluleNoeud(noeuds, [monte], 0).unique).toEqual({ texte: '−∞', niveau: 'bas' })
    expect(limites(noeuds)[0]).toBe('\\lim\\limits_{x \\to {0}^{+}} f(x) = -\\infty')
  })
  it('√x : borne fermée, valeur affichée', () => {
    const noeuds = [noeud(0, { valeur: 0, droite: 0 }), noeud('+inf', { gauche: '+inf' })]
    expect(celluleNoeud(noeuds, [monte], 0).unique).toEqual({ texte: '0', niveau: 'bas' })
    expect(limites(noeuds)).toHaveLength(1)
  })
  it('point d’inflexion à tangente horizontale (x³) : au milieu si les sens diffèrent, sinon suivi', () => {
    const noeuds = [noeud('-inf', { droite: '-inf' }), noeud(0, { valeur: 0 }), noeud('+inf', { gauche: '+inf' })]
    expect(celluleNoeud(noeuds, [monte, monte], 1).unique?.niveau).toBe('milieu')
    expect(signeAuNoeud(noeuds[1], (x) => 3 * x * x)).toBe('0')
  })
  it('|x| en 0 : f’ non définie → double barre sur la ligne de f’', () => {
    expect(signeAuNoeud(noeud(0, { valeur: 0 }), () => NaN)).toBe('‖')
  })
  it('dérivée qui lève : rien', () => {
    expect(
      signeAuNoeud(noeud(1, { valeur: 1 }), () => {
        throw new Error('x')
      })
    ).toBe('')
  })
  it('un seul nœud', () => {
    expect(celluleNoeud([noeud(2, { valeur: 5 })], [], 0).unique).toEqual({ texte: '5', niveau: 'milieu' })
  })
})

describe('messages d’erreur du moteur', () => {
  it('moteur pas encore écrit', () => {
    expect(messageErreur(new Error('à écrire'))).toBe('Le moteur de calcul n’est pas encore prêt.')
  })
  it('autre erreur', () => {
    expect(messageErreur(new Error('division'))).toBe('Le calcul a échoué : division')
    expect(messageErreur(undefined)).toBe('Le calcul a échoué.')
  })
})

// ---------- Corrections v1 (I1 à I3) ----------

const trou: Troncon = { signe: '+', sens: 'monte', horsDf: true }
const constante: Troncon = { signe: '0', sens: 'constante' }

describe('I1 : trou de Df (√(x²−1))', () => {
  // Df = ]−∞ ; −1] ∪ [1 ; +∞[ : décroissante puis trou puis croissante.
  const noeuds = [
    noeud('-inf', { droite: '+inf' }),
    noeud(-1, { valeur: 0, gauche: 0, droite: 'aucune' }),
    noeud(1, { valeur: 0, gauche: 'aucune', droite: 0 }),
    noeud('+inf', { gauche: '+inf' })
  ]
  const troncons = [descend, trou, monte]
  it('tronçon hors Df : ni signe ni flèche', () => {
    expect(signeTroncon(trou)).toBe('')
  })
  it('bords du trou : la valeur, placée selon le seul tronçon étudié', () => {
    expect(celluleNoeud(noeuds, troncons, 1)).toEqual({ interdit: false, unique: { texte: '0', niveau: 'bas' } })
    expect(celluleNoeud(noeuds, troncons, 2)).toEqual({ interdit: false, unique: { texte: '0', niveau: 'bas' } })
  })
  it('limites : seulement en ±∞, rien au bord du trou', () => {
    expect(limites(noeuds, 'f', troncons)).toEqual(['\\lim\\limits_{x \\to -\\infty} f(x) = +\\infty', '\\lim\\limits_{x \\to +\\infty} f(x) = +\\infty'])
  })
})

describe('I1 : trou de Df à bornes ouvertes (ln(x²−1))', () => {
  const noeuds = [
    noeud('-inf', { droite: '+inf' }),
    noeud(-1, { interdit: true, gauche: '-inf', droite: 'aucune' }),
    noeud(1, { interdit: true, gauche: 'aucune', droite: '-inf' }),
    noeud('+inf', { gauche: '+inf' })
  ]
  const troncons = [descend, trou, monte]
  it('pas de « pas de limite » du côté du trou', () => {
    expect(celluleNoeud(noeuds, troncons, 1)).toEqual({ interdit: true, gauche: { texte: '−∞', niveau: 'bas' }, droite: undefined })
    expect(celluleNoeud(noeuds, troncons, 2)).toEqual({ interdit: true, gauche: undefined, droite: { texte: '−∞', niveau: 'bas' } })
  })
  it('limites listées : côté étudié seulement', () => {
    expect(limites(noeuds, 'f', troncons)).toEqual([
      '\\lim\\limits_{x \\to -\\infty} f(x) = +\\infty',
      '\\lim\\limits_{x \\to {-1}^{-}} f(x) = -\\infty',
      '\\lim\\limits_{x \\to {1}^{+}} f(x) = -\\infty',
      '\\lim\\limits_{x \\to +\\infty} f(x) = +\\infty'
    ])
    expect(limites(noeuds, 'f', troncons).some((l) => l.includes('pas de limite'))).toBe(false)
  })
  it('un nœud ordinaire valant « aucune » au bord d’un trou n’affiche rien', () => {
    const n = [noeud(0, { valeur: 'aucune', gauche: 'aucune', droite: 'aucune' }), noeud(1, { valeur: 1 })]
    expect(celluleNoeud(n, [trou], 0)).toEqual({ interdit: false })
  })
})

describe('I2 : fonction constante', () => {
  it('« 0 » sur la ligne du signe', () => {
    expect(signeTroncon(constante)).toBe('0')
    expect(signeTroncon({ signe: '+', sens: 'constante' })).toBe('0')
    expect(signeTroncon(monte)).toBe('+')
    expect(signeTroncon(descend)).toBe('−')
  })
  it('valeurs au milieu (flèche horizontale)', () => {
    const noeuds = [noeud('-inf', { droite: 5 }), noeud('+inf', { gauche: 5 })]
    expect(celluleNoeud(noeuds, [constante], 0).unique).toEqual({ texte: '5', niveau: 'milieu' })
    expect(celluleNoeud(noeuds, [constante], 1).unique).toEqual({ texte: '5', niveau: 'milieu' })
  })
  it('x/|x| : −1 puis 1, doubles barres en 0', () => {
    const noeuds = [noeud('-inf', { droite: -1 }), noeud(0, { interdit: true, gauche: -1, droite: 1 }), noeud('+inf', { gauche: 1 })]
    expect(celluleNoeud(noeuds, [constante, constante], 1)).toEqual({
      interdit: true,
      gauche: { texte: '−1', niveau: 'milieu' },
      droite: { texte: '1', niveau: 'milieu' }
    })
  })
})

describe('I3 : racines', () => {
  it('valeur approchée du moteur : pas de « = » ni de valeur ajoutée', () => {
    expect(texRacine(0, '\\approx 0{,}739085', 0.739085)).toEqual({ tex: 'x_{1} \\approx 0{,}739085' })
  })
  it('forme exacte : « = » et valeur approchée à côté', () => {
    expect(texRacine(1, '\\sqrt{3}', Math.sqrt(3))).toEqual({ tex: 'x_{2} = \\sqrt{3}', approx: '1,73205' })
  })
  it('nombre simple ou tex absent : « = » seul', () => {
    expect(texRacine(0, '2', 2)).toEqual({ tex: 'x_{1} = 2' })
    expect(texRacine(2, undefined, -1.5)).toEqual({ tex: 'x_{3} = -1{,}5' })
  })
})