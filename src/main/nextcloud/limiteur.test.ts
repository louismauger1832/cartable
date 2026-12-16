import { expect, it } from 'vitest'
import { Limiteur } from './limiteur'

const tic = (): Promise<void> => new Promise((suite) => setTimeout(suite, 0))

it('3 places au plus, le fond n’en prend jamais plus de 2', async () => {
  const l = new Limiteur()
  const f1 = await l.prendre('fond')
  await l.prendre('fond')
  let fond3 = false
  void l.prendre('fond').then(() => (fond3 = true))
  const louis = await l.prendre('louis')
  expect(l.occupees).toBe(3)
  let louis2 = false
  void l.prendre('louis').then(() => (louis2 = true))
  await tic()
  expect([fond3, louis2]).toEqual([false, false])
  // Une place se libère : Louis passe avant le fond qui attendait.
  louis()
  await tic()
  expect([fond3, louis2, l.occupees]).toEqual([false, true, 3])
  f1()
  f1() // rendue deux fois : comptée une fois
  await tic()
  expect([fond3, l.occupees]).toEqual([false, 2])
})

it('annulée pendant l’attente : ne part jamais, et ne garde pas de place', async () => {
  const l = new Limiteur(1, 0)
  const rendre = await l.prendre('fond')
  const controle = new AbortController()
  const attente = l.prendre('fond', controle.signal)
  controle.abort()
  await expect(attente).rejects.toMatchObject({ code: 'annule' })
  rendre()
  expect(l.occupees).toBe(0)
  await expect(l.prendre('fond', controle.signal)).rejects.toMatchObject({ code: 'annule' })
})

it('chacun dans l’ordre d’arrivée', async () => {
  const l = new Limiteur(1, 0)
  const ordre: number[] = []
  const rendre = await l.prendre('fond')
  const suivants = [1, 2, 3].map((n) => l.prendre('fond').then((r) => (ordre.push(n), r)))
  rendre()
  for (const s of suivants) (await s)()
  expect(ordre).toEqual([1, 2, 3])
})
