import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: { getPath: () => '' } }))
const { ChoixDevoirs, choixValides } = await import('./choix')
const dossier = mkdtempSync(join(tmpdir(), 'cartable-choix-'))
afterAll(() => rmSync(dossier, { recursive: true, force: true }))

it('choisir, retirer, relire après redémarrage, prévenir', () => {
  const f = join(dossier, 'c.json')
  const c = new ChoixDevoirs(() => f)
  const vus: string[][] = []
  c.surChangement((x) => vus.push(x))
  expect(c.lire()).toEqual([])
  c.choisir('m1', 'd1', true)
  c.choisir('m1', 'd1', true)
  c.choisir('m2', 'd9', true)
  expect(new ChoixDevoirs(() => f).lire()).toEqual(['m1/d1', 'm2/d9'])
  expect(c.choisir('m1', 'd1', false)).toEqual(['m2/d9'])
  expect(vus.at(-1)).toEqual(['m2/d9'])
})

it('fichier abîmé ou clés invalides : ignorés', () => {
  const f = join(dossier, 'x.json')
  writeFileSync(f, '{pas du json')
  const c = new ChoixDevoirs(() => f)
  expect(c.lire()).toEqual([])
  expect(c.choisir('../x', 'd', true)).toEqual([])
  expect(choixValides(['a/b', 'a/b', 3, 'a', 'a/b/c'])).toEqual(['a/b'])
})
