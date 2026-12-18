import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import type { BrowserWindow } from 'electron'
import { CANAUX_WOLFRAM as C } from '../../shared/wolfram'

/** Branchement IPC avec un faux Electron : chaque canal validé, état envoyé à toutes les fenêtres. */
const m = vi.hoisted(() => ({
  dossier: '',
  ipc: new Map<string, (e: unknown, ...args: unknown[]) => unknown>(),
  fetch: vi.fn(),
  valide: true,
  fenetres: [] as { isDestroyed: () => boolean; webContents: { send: ReturnType<typeof vi.fn> } }[]
}))
vi.mock('electron', () => ({
  app: { getPath: () => m.dossier },
  BrowserWindow: { getAllWindows: () => m.fenetres },
  ipcMain: { handle: (c: string, f: never) => m.ipc.set(c, f), on: (c: string, f: never) => m.ipc.set(c, f) },
  net: { fetch: m.fetch }
}))
vi.mock('../ipc', () => ({ expediteurValide: () => m.valide }))
vi.mock('../journal', () => ({ default: { info: vi.fn(), warn: vi.fn() } }))

const CLE = 'ABCD12-EFGH34IJKL'
const appeler = (canal: string, ...args: unknown[]): unknown => m.ipc.get(canal)?.({ sender: {} }, ...args)

beforeAll(async () => {
  m.dossier = mkdtempSync(join(tmpdir(), 'cartable-wolfram-ipc-'))
  m.fenetres = [
    { isDestroyed: () => false, webContents: { send: vi.fn() } },
    { isDestroyed: () => false, webContents: { send: vi.fn() } }
  ]
  const { demarrerWolfram } = await import('./index')
  demarrerWolfram({} as BrowserWindow)
})
afterAll(() => rmSync(m.dossier, { recursive: true, force: true }))

it('tous les canaux sont branchés, aucune requête au lancement', () => {
  expect([...m.ipc.keys()].sort()).toEqual(Object.values(C).filter((c) => c !== C.changement).sort())
  expect(m.fetch).not.toHaveBeenCalled()
})

it('expéditeur refusé (fenêtre de capture, autre page) : rien ne se fait', async () => {
  m.valide = false
  for (const canal of m.ipc.keys()) expect(await appeler(canal, CLE), canal).toBeNull()
  m.valide = true
  expect((await appeler(C.etat)) as { configure: boolean }).toMatchObject({ configure: false })
  expect(m.fetch).not.toHaveBeenCalled()
})

it('enregistrer : état envoyé à toutes les fenêtres, sans la clé', async () => {
  const etat = await appeler(C.enregistrer, CLE)
  expect(etat).toMatchObject({ configure: true })
  for (const f of m.fenetres) {
    expect(f.webContents.send).toHaveBeenCalledWith(C.changement, expect.objectContaining({ configure: true }))
    expect(JSON.stringify(f.webContents.send.mock.calls)).not.toContain(CLE)
  }
})

it('clé mal formée : erreur au message lisible', async () => {
  await expect(async () => appeler(C.enregistrer, 'non')).rejects.toThrow(/AppID/)
})
