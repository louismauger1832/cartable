import { describe, expect, it } from 'vitest'
import type { Integrale } from '../logique/fonctions/contrat'
import { calculerIntegrale, integrerEntre, lireBorne } from './bornes'

/** Lecture d'expression constante simulée (le moteur n'est pas nécessaire ici). */
const constante = (t: string): number | null => (t === 'pi/2' ? Math.PI / 2 : null)
const RACINES = [-Math.sqrt(3), 0, Math.sqrt(3)]
const lb = (t: string, racines: readonly number[] | null = RACINES) => lireBorne(t, racines, constante, 'f', 'a')
const valeur = (t: string, racines: readonly number[] | null = RACINES): number => {
  const b = lb(t, racines)
  if (!b.ok) throw new Error(b.message)
  return b.valeur
}

describe('bornes : nombres et expressions', () => {
  it('nombre à la française', () => {
    expect(lb('2,5')).toEqual({ ok: true, valeur: 2.5, tex: '2{,}5' })
    expect(valeur('−3')).toBe(-3)
  })
  it('expression constante lue par le moteur', () => {
    expect(valeur('pi/2')).toBeCloseTo(Math.PI / 2, 12)
  })
  it('vide ou illisible : message clair', () => {
    const vide = lb('  ')
    expect(vide.ok).toBe(false)
    const illisible = lb('2x')
    expect(illisible).toEqual({ ok: false, message: 'Borne a illisible : saisis un nombre (« 2,5 », « pi/2 »), une racine (« x1 ») ou « -inf » / « inf ».' })
  })
})

describe('bornes : infinis', () => {
  it('-inf = −∞ ; inf, +inf, ∞ = +∞', () => {
    expect(lb('-inf')).toEqual({ ok: true, valeur: -Infinity, tex: '-\\infty' })
    expect(lb('−inf')).toEqual({ ok: true, valeur: -Infinity, tex: '-\\infty' })
    expect(lb('-∞').ok).toBe(true)
    for (const t of ['inf', '+inf', '∞', '+∞', ' INF ']) expect(lb(t)).toEqual({ ok: true, valeur: Infinity, tex: '+\\infty' })
  })
})

describe('bornes : racines nommées', () => {
  it('x1, r1, x_2, x₃ : i-ième racine affichée', () => {
    expect(lb('x1')).toEqual({ ok: true, valeur: -Math.sqrt(3), tex: 'x_{1}' })
    expect(valeur('r1')).toBe(-Math.sqrt(3))
    expect(valeur('x_2')).toBe(0)
    expect(valeur('x₃')).toBe(Math.sqrt(3))
    expect(valeur('X3')).toBe(Math.sqrt(3))
  })
  it('index trop grand ou nul : message avec le nombre de racines', () => {
    expect(lb('x4')).toEqual({ ok: false, message: 'Borne a : f a 3 racines affichées (x1 à x3), « x4 » n’existe pas.' })
    expect(lb('x0').ok).toBe(false)
    expect(lb('x2', [1])).toEqual({ ok: false, message: 'Borne a : f a 1 racine affichée (x1 seulement), « x2 » n’existe pas.' })
  })
  it('aucune racine, étude pas prête, nom inconnu', () => {
    expect(lb('x1', [])).toEqual({ ok: false, message: 'Borne a : f n’a aucune racine affichée, « x1 » ne désigne rien.' })
    expect(lb('x1', null)).toEqual({ ok: false, message: 'Borne a : les racines de f ne sont pas encore connues.' })
    expect(lb('y1')).toEqual({ ok: false, message: 'Borne a : « y1 » est un nom inconnu. Écris x1, x2… (racines de f), -inf, inf ou un nombre.' })
  })
})

describe('calcul de l’intégrale', () => {
  const appels: Array<[number, number]> = []
  const integrer = (a: number, b: number): Integrale => {
    appels.push([a, b])
    return { ok: true, valeur: 1, erreur: 1e-9 }
  }
  const messageErreur = (e: unknown): string => (e instanceof Error ? e.message : '?')

  it('bornes infinies transmises telles quelles dans le bon sens', () => {
    appels.length = 0
    const c = calculerIntegrale('0', 'inf', RACINES, constante, 'f', integrer, messageErreur)
    expect(c).toMatchObject({ etat: 'calcul', a: 0, b: Infinity, texA: '0', texB: '+\\infty', r: { ok: true, valeur: 1 } })
    expect(appels).toEqual([[0, Infinity]])
  })

  it('à l’envers (a = +∞ ou b = −∞) : sens remis, signe changé', () => {
    appels.length = 0
    const r = integrerEntre(Infinity, 0, integrer)
    expect(r).toEqual({ ok: true, valeur: -1, erreur: 1e-9 })
    expect(integrerEntre(0, -Infinity, integrer)).toEqual({ ok: true, valeur: -1, erreur: 1e-9 })
    expect(appels).toEqual([[0, Infinity], [-Infinity, 0]])
  })

  it('échec du moteur rendu tel quel (divergence)', () => {
    const diverge = (): Integrale => ({ ok: false, raison: 'L’intégrale diverge', questionWolfram: 'q' })
    expect(integrerEntre(Infinity, 1, diverge)).toEqual({ ok: false, raison: 'L’intégrale diverge', questionWolfram: 'q' })
  })

  it('racines comme bornes, avec leur nom en LaTeX', () => {
    const c = calculerIntegrale('x1', 'x3', RACINES, constante, 'f', integrer, messageErreur)
    expect(c).toMatchObject({ etat: 'calcul', a: -Math.sqrt(3), b: Math.sqrt(3), texA: 'x_{1}', texB: 'x_{3}' })
  })

  it('message de la première borne fautive ; deux fois le même infini refusé', () => {
    expect(calculerIntegrale('0', 'x9', RACINES, constante, 'f', integrer, messageErreur)).toEqual({
      etat: 'bornes',
      message: 'Borne b : f a 3 racines affichées (x1 à x3), « x9 » n’existe pas.'
    })
    expect(calculerIntegrale('inf', '+∞', RACINES, constante, 'f', integrer, messageErreur)).toEqual({
      etat: 'bornes',
      message: 'Les deux bornes sont le même infini : choisis deux bornes différentes.'
    })
  })

  it('moteur qui lève : panne lisible', () => {
    const c = calculerIntegrale('0', '1', RACINES, constante, 'f', () => {
      throw new Error('boum')
    }, messageErreur)
    expect(c).toEqual({ etat: 'panne', message: 'boum' })
  })
})
