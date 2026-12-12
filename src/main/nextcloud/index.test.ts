import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { BrowserWindow } from 'electron'
import { CANAUX_NEXTCLOUD as C } from '../../shared/nextcloud'

/** Branchement IPC avec un faux Electron. */
const m = vi.hoisted(() => ({
  dossier: '',
  ipc: new Map<string, (e: unknown, ...args: unknown[]) => unknown>(),
  fetch: vi.fn(),
  externe: vi.fn(),
  valide: true
}))
vi.mock('electron', () => ({
  app: { getPath: () => m.dossier },
  dialog: {},
  ipcMain: { handle: (c: string, f: never) => m.ipc.set(c, f), on: (c: string, f: never) => m.ipc.set(c, f) },
  net: { fetch: m.fetch },
  shell: { openExternal: m.externe }
}))
vi.mock('../ipc', () => ({ expediteurValide: () => m.valide }))
vi.mock('../journal', () => ({ default: { info: vi.fn(), warn: vi.fn() } }))
vi.mock('../google/pdf', () => ({ annoncerOuverturePdf: vi.fn(), ouvrirPdfOctets: vi.fn(), signalerEchecPdf: vi.fn() }))

const contenu = { send: vi.fn() }
const principale = { isDestroyed: () => false, webContents: contenu } as unknown as BrowserWindow
const appeler = (canal: string, ...args: unknown[]): unknown => m.ipc.get(canal)?.({ sender: contenu }, ...args)

beforeEach(async () => {
  m.dossier = mkdtempSync(join(tmpdir(), 'cartable-ipc-'))
  m.valide = true
  const { demarrerNextcloud } = await import('./index')
  demarrerNextcloud(principale)
})
afterEach(() => rmSync(m.dossier, { recursive: true, force: true }))

it('tous les canaux sont branchés, et rien n’est demandé au réseau au lancement', async () => {
  const evenements: string[] = [C.etatChangement, C.envoisChangement, C.copiesChangement]
  expect([...m.ipc.keys()].sort()).toEqual(Object.values(C).filter((c) => !evenements.includes(c)).sort())
  await appeler(C.verifierCopies)
  expect(m.fetch).not.toHaveBeenCalled()
})

it('message d’une autre page ou d’une autre fenêtre : ignoré', async () => {
  expect(await m.ipc.get(C.etat)?.({ sender: {} })).toBeNull()
  m.valide = false
  for (const canal of m.ipc.keys()) expect((await appeler(canal)) ?? null, canal).toBeNull()
  expect(contenu.send).not.toHaveBeenCalledWith('navigation:aller', expect.anything())
})

it('dans l’appli livrée, http est refusé même pour 127.0.0.1, sans aucune requête', async () => {
  expect(await appeler(C.connecter, 'http://127.0.0.1:1/cloud')).toMatchObject({ ok: false, erreur: { code: 'adresse' } })
  expect(m.fetch).not.toHaveBeenCalled()
})

it('déposer des fichiers sans être connecté : refusé, les valeurs bizarres aussi', async () => {
  for (const v of [null, 'x', {}, [1, 2]]) expect(await appeler(C.envoyerDepot, null, v)).toMatchObject({ ok: false, erreur: { code: 'non_connecte' } })
})
