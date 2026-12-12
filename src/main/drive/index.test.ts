import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { BrowserWindow } from 'electron'
import { CANAUX_DRIVE as C } from '../../shared/drive'

/** Câblage IPC de l'onglet Drive avec un faux Electron et un faux Google : ce que le rendu peut vraiment demander. */
const m = vi.hoisted(() => ({
  ipc: new Map<string, (e: unknown, ...args: unknown[]) => unknown>(),
  etat: { phase: 'connecte', compte: 'a@lycee.fr' as string | null },
  rappels: [] as Array<(etat: unknown) => void>,
  json: vi.fn(),
  ouvrir: vi.fn(),
  externe: vi.fn(),
  lire: vi.fn(),
  ecrire: vi.fn(),
  effacer: vi.fn(),
  valide: true
}))
vi.mock('electron', () => ({
  app: { getPath: () => 'userData' },
  ipcMain: { handle: (c: string, f: never) => m.ipc.set(c, f), on: (c: string, f: never) => m.ipc.set(c, f) },
  shell: { openExternal: m.externe }
}))
vi.mock('../ipc', () => ({ expediteurValide: () => m.valide }))
vi.mock('../journal', () => ({ default: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('../connecteurs/google', () => ({
  etatGoogle: () => m.etat,
  requeteGoogleJson: m.json,
  surChangementGoogle: (r: (etat: unknown) => void) => m.rappels.push(r)
}))
vi.mock('../google/pdf', async () => ({ ...(await import('../google/ouvertures')), ouvrirFichierDrive: m.ouvrir }))
vi.mock('./cache', () => ({
  CacheDrive: class {
    generation = 0
    lire = m.lire
    ecrire = m.ecrire
    async effacer(): Promise<void> {
      this.generation++
      m.effacer()
    }
  }
}))

import { OuvertureRemplacee } from '../google/ouvertures'
import { demarrerDrive } from './index'

const webContents = { send: vi.fn() }
const appeler = async (canal: string, ...args: unknown[]): Promise<unknown> => m.ipc.get(canal)?.({ sender: webContents }, ...args)
const demande = (dossier: string | null = null, recherche = ''): unknown => ({ espace: 'mon-drive', dossier, recherche })
const changer = (phase: string, compte: string | null): void => {
  m.etat = { phase, compte }
  for (const r of m.rappels) r(m.etat)
}

beforeEach(() => {
  vi.clearAllMocks()
  m.ipc.clear()
  m.rappels.length = 0
  m.valide = true
  m.etat = { phase: 'connecte', compte: 'a@lycee.fr' }
  m.json.mockResolvedValue({
    files: [
      { id: 'pdf1', name: 'TD', mimeType: 'application/pdf' },
      { id: 'dos1', name: 'Maths', mimeType: 'application/vnd.google-apps.folder' }
    ]
  })
  m.ouvrir.mockResolvedValue({ id: 'uuid' })
  m.lire.mockResolvedValue(null)
  m.ecrire.mockResolvedValue(undefined)
  demarrerDrive({ isDestroyed: () => false, webContents } as unknown as BrowserWindow)
})

describe('liste blanche des ids', () => {
  it('refuse tout id jamais servi : ouvrir, navigateur, dossier (aucun appel à Google)', async () => {
    expect(await appeler(C.ouvrir, 'pdf1')).toBeNull()
    await appeler(C.ouvrirNavigateur, 'pdf1')
    expect(await appeler(C.lister, demande('dos1'))).toMatchObject({ ok: false })
    expect(await appeler(C.cache, demande('dos1'))).toBeNull()
    for (const f of [m.ouvrir, m.externe, m.json, m.lire]) expect(f).not.toHaveBeenCalled()
  })
  it('accepte les ids listés, et eux seuls', async () => {
    await appeler(C.lister, demande())
    expect(await appeler(C.ouvrir, 'pdf1')).toBe('pdf')
    expect(await appeler(C.ouvrir, 'inconnu')).toBeNull()
    expect(m.ouvrir.mock.calls).toEqual([['pdf1', 'drive']])
    expect(await appeler(C.lister, demande('dos1'))).toMatchObject({ ok: true })
    await appeler(C.ouvrirNavigateur, 'dos1')
    expect(m.externe).toHaveBeenCalledWith('https://drive.google.com/open?id=dos1')
  })
  it('accepte les ids venus de la recherche et du cache', async () => {
    await appeler(C.lister, demande(null, 'td'))
    expect(await appeler(C.ouvrir, 'pdf1')).toBe('pdf')
    m.lire.mockResolvedValue({ fichiers: [{ id: 'cache1', dossierCible: 'cible1' }], misAJour: '', complet: true })
    await appeler(C.cache, demande())
    expect(await appeler(C.ouvrir, 'cache1')).toBe('pdf')
    expect(await appeler(C.lister, demande('cible1'))).toMatchObject({ ok: true })
  })
  it('vidée à la déconnexion (même compte reconnecté) et au changement de compte', async () => {
    await appeler(C.lister, demande())
    changer('deconnecte', null)
    expect(await appeler(C.ouvrir, 'pdf1')).toBeNull()
    changer('connecte', 'a@lycee.fr')
    expect(await appeler(C.ouvrir, 'pdf1')).toBeNull()
    await appeler(C.lister, demande())
    changer('connecte', 'b@lycee.fr')
    expect(await appeler(C.ouvrir, 'pdf1')).toBeNull()
    expect(m.ouvrir).not.toHaveBeenCalled()
  })
  it('expéditeur refusé : rien', async () => {
    await appeler(C.lister, demande())
    m.valide = false
    expect(await appeler(C.ouvrir, 'pdf1')).toBeNull()
    expect(await appeler(C.lister, demande())).toBeNull()
  })
})

describe('réponses en retard', () => {
  it('déconnexion (puis reconnexion) pendant une liste : rien n’est servi, gardé ni écrit', async () => {
    let repondre: (v: unknown) => void = () => undefined
    m.json.mockReturnValue(new Promise((r) => (repondre = r)))
    const enCours = appeler(C.lister, demande())
    changer('deconnecte', null)
    changer('connecte', 'a@lycee.fr')
    repondre({ files: [{ id: 'pdf1', mimeType: 'application/pdf' }] })
    expect(await enCours).toMatchObject({ ok: false })
    expect(m.effacer).toHaveBeenCalledTimes(1)
    expect(m.ecrire).not.toHaveBeenCalled()
    expect(await appeler(C.ouvrir, 'pdf1')).toBeNull()
  })
  it('ouverture : pas-pdf, échec, remplacée', async () => {
    await appeler(C.lister, demande())
    m.ouvrir.mockResolvedValueOnce('pas-pdf')
    expect(await appeler(C.ouvrir, 'pdf1')).toBe('pas-pdf')
    m.ouvrir.mockRejectedValueOnce(new Error('x'))
    expect(await appeler(C.ouvrir, 'pdf1')).toBe('erreur')
    m.ouvrir.mockRejectedValueOnce(new OuvertureRemplacee())
    expect(await appeler(C.ouvrir, 'pdf1')).toBe('remplacee')
  })
})
