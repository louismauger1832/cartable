import { expect, it, vi } from 'vitest'
import { DELAI_ACTION_MS, PileBoites, clicVoulu } from './pile'

it('seule la boîte du dessus réagit ; la fermer rend la main à celle du dessous', () => {
  const pile = new PileBoites()
  const change = vi.fn()
  const fin = pile.abonner(change)
  const a = pile.entrer()
  const b = pile.entrer()
  expect([pile.dessus(a.marque), pile.dessus(b.marque), pile.nombre()]).toEqual([false, true, 2])
  b.sortir()
  b.sortir()
  expect([pile.dessus(a.marque), pile.nombre()]).toEqual([true, 1])
  a.sortir()
  expect(pile.nombre()).toBe(0)
  expect(change).toHaveBeenCalledTimes(4)
  fin()
  pile.entrer()
  expect(change).toHaveBeenCalledTimes(4)
})

it('fermer une boîte du dessous ne change pas celle du dessus', () => {
  const pile = new PileBoites()
  const a = pile.entrer()
  const b = pile.entrer()
  a.sortir()
  expect([pile.dessus(b.marque), pile.nombre()]).toEqual([true, 1])
})

it('clic trop tôt ou deuxième clic d’un double clic : sans effet ; Entrée au clavier (rang 0) : accepté après le délai', () => {
  expect(clicVoulu(1000, 1000 + DELAI_ACTION_MS - 1, 1)).toBe(false)
  expect(clicVoulu(1000, 1000 + DELAI_ACTION_MS, 1)).toBe(true)
  expect(clicVoulu(1000, 5000, 2)).toBe(false)
  expect(clicVoulu(1000, 1200, 0)).toBe(false)
  expect(clicVoulu(1000, 5000, 0)).toBe(true)
})
