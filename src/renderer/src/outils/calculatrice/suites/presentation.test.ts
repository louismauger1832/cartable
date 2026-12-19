import { describe, expect, it } from 'vitest'
import type { Definition, EtudeSuite, LectureSuite, Suite } from '../logique/suites/contrat'
import {
  echecsDe,
  estArrondi,
  formaterTerme,
  indice,
  limiteFinie,
  lireDefinition,
  lireNombreTermes,
  lireRang,
  nombreCopie,
  termesSecours,
  texLimite,
  texPointFixe,
  texRaison,
  texteNature,
  texteSansLimite,
  texteSens,
  texteTable
} from './presentation'

const suite = (terme: (n: number) => number, n0 = 0): Suite => ({ type: 'explicite', n0, tex: 'u_n = …', f: null, terme })

describe('lireRang', () => {
  it('lit un entier positif ou nul, vide → 0', () => {
    expect(lireRang('')).toBe(0)
    expect(lireRang(' 3 ')).toBe(3)
    expect(lireRang('0')).toBe(0)
  })
  it('refuse décimaux, négatifs, texte, trop grand', () => {
    expect(lireRang('1,5')).toBeNull()
    expect(lireRang('-1')).toBeNull()
    expect(lireRang('abc')).toBeNull()
    expect(lireRang('2000000')).toBeNull()
  })
})

describe('lireNombreTermes', () => {
  it('10 par défaut, borné de 1 à 100', () => {
    expect(lireNombreTermes('')).toEqual({ valeur: 10 })
    expect(lireNombreTermes('25')).toEqual({ valeur: 25 })
    expect(lireNombreTermes('100')).toEqual({ valeur: 100 })
    expect(lireNombreTermes('150').valeur).toBe(100)
    expect(lireNombreTermes('150').erreur).toBeDefined()
    expect(lireNombreTermes('0').valeur).toBe(1)
    expect(lireNombreTermes('2,5').erreur).toBeDefined()
  })
})

describe('lireDefinition', () => {
  const ok: (d: Definition) => LectureSuite = (d) => ({ ok: true, s: { ...suite((n) => n), type: d.type, n0: d.n0, tex: `tex:${d.expression}` } })

  it('vide si pas d’expression', () => {
    expect(lireDefinition('explicite', { expression: '  ', premier: '', n0: '0' }, ok)).toEqual({ etat: 'vide' })
  })
  it('passe n0 lu et le premier terme au moteur', () => {
    let recu: Definition | null = null
    const l = lireDefinition('recurrente', { expression: '0,5u + 3', premier: '1', n0: '2' }, (d) => {
      recu = d
      return ok(d)
    })
    expect(recu).toEqual({ type: 'recurrente', expression: '0,5u + 3', premier: '1', n0: 2 })
    expect(l.etat).toBe('ok')
    if (l.etat === 'ok') expect(l.tex).toBe('tex:0,5u + 3')
  })
  it('explicite : le premier terme est ignoré', () => {
    let recu: Definition | null = null
    lireDefinition('explicite', { expression: '3n', premier: 'zzz', n0: '' }, (d) => {
      recu = d
      return ok(d)
    })
    expect(recu).toEqual({ type: 'explicite', expression: '3n', n0: 0 })
  })
  it('erreur sur n0 avant le moteur', () => {
    const l = lireDefinition('explicite', { expression: '3n', premier: '', n0: '1,5' }, () => {
      throw new Error('ne doit pas être appelé')
    })
    expect(l).toMatchObject({ etat: 'erreur', champ: 'n0' })
  })
  it('récurrente sans premier terme', () => {
    expect(lireDefinition('recurrente', { expression: 'u+1', premier: ' ', n0: '0' }, ok)).toMatchObject({ etat: 'erreur', champ: 'premier' })
  })
  it('reprend l’erreur du moteur avec son champ et sa position', () => {
    const l = lireDefinition('recurrente', { expression: 'u+1', premier: '1/', n0: '0' }, () => ({ ok: false, erreur: 'Expression incomplète.', champ: 'premier', position: 2 }))
    expect(l).toEqual({ etat: 'erreur', champ: 'premier', message: 'Expression incomplète.', position: 2 })
  })
  it('moteur qui lève → message propre', () => {
    const l = lireDefinition('explicite', { expression: '3n', premier: '', n0: '0' }, () => {
      throw new Error('à écrire')
    })
    expect(l).toEqual({ etat: 'erreur', champ: 'expression', message: 'Le moteur de calcul n’est pas encore prêt.' })
  })
})

describe('indice', () => {
  it('chiffres souscrits', () => {
    expect(indice(0)).toBe('₀')
    expect(indice(12)).toBe('₁₂')
  })
})

describe('termes', () => {
  it('termesSecours : de n0 à n0 + nombre − 1, NaN si le terme n’existe pas ou si terme lève', () => {
    const t = termesSecours(
      suite((n) => {
        if (n === 3) throw new Error('x')
        return n === 2 ? Infinity : 1 / n
      }, 1),
      4
    )
    expect(t.map((x) => x.n)).toEqual([1, 2, 3, 4])
    expect(t[0].valeur).toBe(1)
    expect(t[1].valeur).toBeNaN()
    expect(t[2].valeur).toBeNaN()
    expect(t[3].valeur).toBe(0.25)
  })
  it('formaterTerme : entiers exacts, sinon arrondis, « — » si inexistant', () => {
    expect(formaterTerme(1234567890123)).toBe('1234567890123')
    expect(formaterTerme(-5)).toBe('−5')
    expect(formaterTerme(0)).toBe('0')
    expect(formaterTerme(0.5)).toBe('0,5')
    expect(formaterTerme(1 / 3)).toBe('0,333333')
    expect(formaterTerme(NaN)).toBe('—')
    expect(formaterTerme(Infinity)).toBe('—')
  })
  it('estArrondi', () => {
    expect(estArrondi(5)).toBe(false)
    expect(estArrondi(0.5)).toBe(false)
    expect(estArrondi(1 / 3)).toBe(true)
    expect(estArrondi(NaN)).toBe(false)
  })
  it('copie : tabulations, virgule décimale, vide si inexistant', () => {
    expect(nombreCopie(2.5)).toBe('2,5')
    expect(nombreCopie(-3)).toBe('-3')
    expect(nombreCopie(NaN)).toBe('')
    expect(nombreCopie(1 / 3)).toBe('0,333333333333')
    expect(
      texteTable([
        { n: 0, valeur: 2 },
        { n: 1, valeur: 5.5 },
        { n: 2, valeur: NaN }
      ])
    ).toBe('n\tu(n)\n0\t2\n1\t5,5\n2\t')
  })
})

describe('étude', () => {
  it('raison exacte ou approchée', () => {
    expect(texRaison('r', '3', 3)).toBe('r = 3')
    expect(texRaison('q', '\\frac{1}{2}', 0.5)).toBe('q = \\frac{1}{2}')
    expect(texRaison('q', '\\approx 1{,}414', Math.SQRT2)).toBe('q \\approx 1{,}414')
    expect(texRaison('r', '', 0.5)).toBe('r = 0{,}5')
  })
  it('nature', () => {
    expect(texteNature({ type: 'arithmetique', raison: 3, raisonTex: '3' })).toBe('Arithmétique')
    expect(texteNature({ type: 'geometrique', raison: 2, raisonTex: '2' })).toBe('Géométrique')
    expect(texteNature({ type: 'autre' })).toBe('Ni arithmétique ni géométrique')
  })
  it('sens avec le rang', () => {
    expect(texteSens({ valeur: 'croissante', aPartirDe: 0 }, 0)).toBe('Croissante')
    expect(texteSens({ valeur: 'decroissante', aPartirDe: 3 }, 1)).toBe('Décroissante à partir du rang 3')
    expect(texteSens({ valeur: 'non monotone', aPartirDe: 5 }, 0)).toBe('Ni croissante ni décroissante')
    expect(texteSens({ valeur: 'inconnu', aPartirDe: 0 }, 0)).toBe('Sens de variation non établi')
  })
  it('limite en LaTeX', () => {
    expect(texLimite({ valeur: 6, tex: '6' })).toBe('\\lim\\limits_{n \\to +\\infty} u_n = 6')
    expect(texLimite({ valeur: '+inf', tex: '' })).toBe('\\lim\\limits_{n \\to +\\infty} u_n = +\\infty')
    expect(texLimite({ valeur: 2, tex: '\\approx 2{,}0001' })).toBe('\\lim\\limits_{n \\to +\\infty} u_n \\approx 2{,}0001')
    expect(texLimite({ valeur: 0, tex: '\\lim u_n = 0' })).toBe('\\lim u_n = 0')
    expect(texLimite({ valeur: 'aucune', tex: '' })).toBeNull()
    expect(texteSansLimite('aucune')).toBe('La suite n’a pas de limite.')
    expect(texteSansLimite('inconnue')).toBe('Limite non établie.')
    expect(texteSansLimite(3)).toBeNull()
  })
  it('limite finie pour le graphe', () => {
    expect(limiteFinie(6)).toBe(6)
    expect(limiteFinie('+inf')).toBeNull()
    expect(limiteFinie('aucune')).toBeNull()
  })
  it('points fixes', () => {
    expect(texPointFixe(0, 1, '6', 6)).toEqual({ tex: '\\ell = 6' })
    expect(texPointFixe(1, 2, '\\sqrt{2}', Math.SQRT2)).toEqual({ tex: '\\ell_{2} = \\sqrt{2}', approx: '1,41421' })
    expect(texPointFixe(0, 1, '\\approx 0{,}739', 0.739)).toEqual({ tex: '\\ell \\approx 0{,}739' })
  })
  it('échecs par point', () => {
    const e = {
      echecs: [
        { point: 'limite', raison: 'a', questionWolfram: 'q1' },
        { point: 'sens', raison: 'b', questionWolfram: 'q2' }
      ]
    } as unknown as EtudeSuite
    expect(echecsDe(e, 'limite').map((x) => x.questionWolfram)).toEqual(['q1'])
    expect(echecsDe(null, 'limite')).toEqual([])
  })
})
