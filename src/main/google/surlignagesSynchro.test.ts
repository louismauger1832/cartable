import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, expect, it, vi } from 'vitest'

const { racine } = vi.hoisted(() => ({ racine: { dossier: '' } }))
vi.mock('electron', () => ({
  app: { getPath: () => racine.dossier, on: () => undefined, whenReady: () => new Promise(() => undefined) },
  shell: {}, net: {}, session: {}, ipcMain: { handle: () => undefined, on: () => undefined }, BrowserWindow: { getAllWindows: () => [] },
  safeStorage: { isEncryptionAvailable: () => true, encryptString: (s: string) => Buffer.from(s, 'utf8'), decryptString: (b: Buffer) => b.toString('utf8') }
}))

racine.dossier = mkdtempSync(join(tmpdir(), 'cartable-surl-'))
afterAll(() => rmSync(racine.dossier, { recursive: true, force: true }))

it('surlignages : listés pour l’autre PC, écrits là-bas avec leur date, identiques', async () => {
  const { ecrireSurlignages, ecrireSurlignagesRecus, lireSurlignages, listerSurlignages } = await import('./pdf')
  const liste = [{ page: 0, debut: 12, fin: 40 }]
  expect(await ecrireSurlignages('drive:abc', liste)).toBe(true)
  const lus = await lireSurlignages('drive:abc')
  expect(lus.length).toBe(1)
  const [e] = await listerSurlignages()
  const dossier = join(racine.dossier, 'surlignages')
  expect(readdirSync(dossier)[0]).toContain(e.id)

  rmSync(dossier, { recursive: true })
  const maj = e.maj - 5000
  await ecrireSurlignagesRecus(JSON.parse(JSON.stringify(e.contenu)), maj)
  expect(await lireSurlignages('drive:abc')).toEqual(lus)
  expect(await listerSurlignages()).toMatchObject([{ id: e.id, maj }])
})
