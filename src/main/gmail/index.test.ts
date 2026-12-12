import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ouvrir, sceller } from '../chiffrement'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BrowserWindow } from 'electron'
import { CANAUX_GMAIL as C, type EtatGmail, type ListeFils, type ResultatLecture } from '../../shared/gmail'
import { VERSION_CACHE } from './fils'

/** Classes d'erreur du module en cours de test : il est rechargé à chaque démarrage, et elles avec lui. */
let ErreurGoogle: typeof import('../connecteurs/google/erreurs').ErreurGoogle
let OuvertureRemplacee: typeof import('../google/pdf').OuvertureRemplacee

/** Câblage du module Gmail avec un faux Electron et une fausse boîte Gmail ; le cache est écrit dans un vrai dossier. */
const m = vi.hoisted(() => ({
  dossier: '',
  ipc: new Map<string, (e: unknown, ...args: unknown[]) => unknown>(),
  google: { phase: 'connecte', compte: 'a@lycee.example' as string | null },
  rappels: [] as Array<(etat: unknown) => void>,
  json: vi.fn(),
  annoncer: vi.fn(),
  echec: vi.fn(),
  ouvrir: vi.fn(),
  requeteImage: vi.fn(),
  resoudre: vi.fn(),
  enregistrer: vi.fn()
}))
vi.mock('electron', () => ({
  app: { getPath: () => m.dossier },
  dialog: { showSaveDialog: m.enregistrer },
  ipcMain: { handle: (c: string, f: never) => m.ipc.set(c, f), on: (c: string, f: never) => m.ipc.set(c, f) },
  net: { request: m.requeteImage },
  session: { fromPartition: () => ({ resolveHost: m.resoudre }) },
  shell: { openExternal: vi.fn() }
}))
vi.mock('../ipc', () => ({ expediteurValide: () => true }))
vi.mock('../mode', () => ({ fenetresCachees: () => true }))
vi.mock('../journal', () => ({ default: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('../connecteurs/google', () => ({
  etatGoogle: () => m.google,
  requeteGoogleJson: m.json,
  surChangementGoogle: (r: (etat: unknown) => void) => m.rappels.push(r)
}))
vi.mock('../google/pdf', async () => ({
  ...(await import('../google/ouvertures')),
  ...(await import('../google/flux')),
  annoncerOuverturePdf: m.annoncer,
  signalerEchecPdf: m.echec,
  ouvrirPdfOctets: m.ouvrir,
  messageEchecPdf: () => 'échec lisible'
}))

// ---------- Fausse boîte Gmail ----------

const id = (n: number): string => `abc${String(n).padStart(5, '0')}`
/** Fils de la boîte de réception, dans l'ordre ; `version` change quand un fil est modifié. */
let boite: Array<{ id: string; version: number }>
/** Échec à renvoyer pour un chemin donné (testé avec `includes`). */
let pannes: Array<{ chemin: string; erreur: unknown }>
let appels: string[]
/** Réponses retenues : `retenir` bloque les requêtes dont le chemin contient ce texte jusqu'à `liberer()`. */
let retenir: string | null
let retenues: Array<() => void>
const liberer = (): void => {
  retenir = null
  for (const f of retenues.splice(0)) f()
}

async function gmail(url: string): Promise<unknown> {
  const u = new URL(url)
  const chemin = u.pathname.replace('/gmail/v1/users/me', '') + u.search
  appels.push(chemin)
  const reponse = repondre(u, chemin)
  if (retenir && chemin.includes(retenir)) await new Promise<void>((f) => retenues.push(f))
  const panne = pannes.find((p) => chemin.includes(p.chemin))
  if (panne) throw panne.erreur
  return reponse
}

function repondre(u: URL, chemin: string): unknown {
  const p = u.pathname.replace('/gmail/v1/users/me', '')
  if (p === '/profile') return { historyId: '100' }
  if (p === '/labels') return { labels: [{ id: 'INBOX', name: 'INBOX', type: 'system' }, { id: 'Label_1', name: 'Prof', type: 'user' }] }
  if (p.startsWith('/labels/')) return { id: p.slice(8), name: p.endsWith('Label_1') ? 'Prof' : 'INBOX', type: 'user', threadsUnread: 3 }
  if (p === '/threads') {
    const debut = Number(u.searchParams.get('pageToken') ?? 0)
    const fin = debut + Number(u.searchParams.get('maxResults'))
    const threads = boite.slice(debut, fin).map((f) => ({ id: f.id, historyId: String(f.version) }))
    return { ...(threads.length ? { threads } : {}), nextPageToken: fin < boite.length ? String(fin) : undefined }
  }
  if (p.includes('/attachments/')) return { data: Buffer.from(`octets de ${p.split('/').at(-1)}`).toString('base64url') }
  if (p.endsWith('/modify')) return {}
  const f = boite.find((x) => p === `/threads/${x.id}`)
  if (!f) throw new ErreurGoogle('http', { statut: 404 })
  const piece = (partId: string, filename: string, mimeType: string): unknown => ({ partId, filename, mimeType, body: { size: 10, attachmentId: `pj${partId}` } })
  const html = Buffer.from('<img src="http://127.0.0.1/a.png"><img src="https://piege.example/b.png">').toString('base64url')
  return {
    id: f.id,
    historyId: String(f.version),
    messages: [
      {
        id: f.id,
        labelIds: ['INBOX'],
        internalDate: '1797000000000',
        payload: {
          mimeType: 'multipart/mixed',
          headers: [{ name: 'Subject', value: `Objet ${f.id} v${f.version}` }, { name: 'From', value: 'Prof <p@lycee.example>' }],
          ...(chemin.includes('format=full') && {
            parts: [{ partId: '0', mimeType: 'text/html', body: { size: 9, data: html } }, piece('1', 'lent.pdf', 'application/pdf'), piece('2', 'vite.pdf', 'application/pdf'), piece('3', 'cours.docx', 'application/msword')]
          })
        }
      }
    ]
  }
}

// ---------- Appli ----------

const envois: Array<[string, unknown]> = []
const webContents = { send: (canal: string, v: unknown) => envois.push([canal, v]) }
const appeler = async <T = unknown>(canal: string, ...args: unknown[]): Promise<T> => (await m.ipc.get(canal)?.({ sender: webContents }, ...args)) as T
const liste = (dossier = 'INBOX'): Promise<ListeFils> => appeler<ListeFils>(C.fils, dossier)
const ids = async (): Promise<string[]> => (await liste()).fils.map((f) => f.id)
const changer = (phase: string, compte: string | null): void => {
  m.google = { phase, compte }
  for (const r of m.rappels) r(m.google)
}
const cheminCache = (): string => join(m.dossier, 'gmail-cache.chiffre')
/** Laisse finir les requêtes et les écritures en cours (les faux temporisateurs n'avancent pas). */
const laisserFinir = async (): Promise<void> => {
  for (let i = 0; i < 30; i++) await new Promise((f) => setImmediate(f))
}
/** Passe le délai d'écriture du cache, puis laisse le disque finir. */
const ecrireCache = async (): Promise<void> => {
  await vi.advanceTimersByTimeAsync(2000)
  const fin = performance.now() + 60
  while (performance.now() < fin) await laisserFinir()
}
async function demarrer(): Promise<void> {
  vi.resetModules()
  m.ipc.clear()
  m.rappels.length = 0
  const { demarrerGmail } = await import('./index')
  ;({ ErreurGoogle } = await import('../connecteurs/google/erreurs'))
  ;({ OuvertureRemplacee } = await import('../google/pdf'))
  demarrerGmail({ isDestroyed: () => false, webContents } as unknown as BrowserWindow)
}
const reseau = (): Error => new ErreurGoogle('reseau')

beforeEach(async () => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  m.dossier = mkdtempSync(join(tmpdir(), 'cartable-gmail-'))
  m.google = { phase: 'connecte', compte: 'a@lycee.example' }
  boite = Array.from({ length: 120 }, (_, i) => ({ id: id(i), version: 1 }))
  pannes = []
  appels = []
  envois.length = 0
  retenir = null
  retenues = []
  m.json.mockImplementation(gmail)
  m.resoudre.mockResolvedValue({ endpoints: [{ address: '192.168.1.1', family: 'ipv4' }] })
  let ticket = 0
  m.annoncer.mockImplementation(() => ++ticket)
  m.ouvrir.mockResolvedValue({ id: 'uuid' })
  await demarrer()
})
afterEach(async () => {
  await laisserFinir()
  vi.useRealTimers()
  rmSync(m.dossier, { recursive: true, force: true })
})

describe('une actualisation interrompue ou partielle ne remplace jamais le cache', () => {
  beforeEach(async () => {
    await appeler(C.actualiser)
    expect(await ids()).toHaveLength(25)
  })

  it('réseau coupé après la liste des fils : liste intacte, erreur affichée', async () => {
    const avant = await liste()
    boite.unshift({ id: id(900), version: 1 })
    for (const f of boite) f.version = 2
    pannes = [{ chemin: 'format=metadata', erreur: reseau() }]
    await appeler(C.actualiser)
    expect(await liste()).toEqual(avant)
    expect((await appeler<EtatGmail>(C.etat)).erreur?.code).toBe('reseau')
    pannes = []
    await appeler(C.actualiser)
    expect((await liste()).fils[0].id).toBe(id(900))
    expect((await appeler<EtatGmail>(C.etat)).erreur).toBeNull()
  })

  it('quota, jeton expiré, autorisation : même chose', async () => {
    for (const code of ['quota', 'reconnexion', 'permission', 'inconnue'] as const) {
      const avant = await liste()
      for (const f of boite) f.version++
      pannes = [{ chemin: `/threads/${id(7)}`, erreur: new ErreurGoogle(code) }]
      await appeler(C.actualiser)
      expect((await liste()).fils).toEqual(avant.fils)
    }
  })

  it('un seul fil illisible (erreur 500) : son ancien résumé est gardé, les autres sont à jour, et il est relu ensuite', async () => {
    for (const f of boite) f.version = 2
    pannes = [{ chemin: `/threads/${id(3)}`, erreur: new ErreurGoogle('http', { statut: 500 }) }]
    await appeler(C.actualiser)
    const l = await liste()
    expect(l.fils).toHaveLength(25)
    expect(l.fils[3].objet).toContain('v1')
    expect(l.fils[4].objet).toContain('v2')
    await ecrireCache()
    expect(JSON.parse(ouvrir(readFileSync(cheminCache()))).historyId).toBeNull()
  })

  it('un fil NOUVEAU illisible (erreur 500) : la liste précédente est gardée entière', async () => {
    const avant = await ids()
    boite.unshift({ id: id(901), version: 1 })
    pannes = [{ chemin: `/threads/${id(901)}`, erreur: new ErreurGoogle('http', { statut: 500 }) }]
    await appeler(C.actualiser)
    expect(await ids()).toEqual(avant)
  })

  it('un fil supprimé entre les deux requêtes (404) sort de la liste ; une boîte vraiment vide est affichée vide', async () => {
    boite[0].version = 2
    pannes = [{ chemin: `/threads/${id(0)}`, erreur: new ErreurGoogle('http', { statut: 404 }) }]
    await appeler(C.actualiser)
    expect((await ids())[0]).toBe(id(1))
    pannes = []
    boite = []
    await appeler(C.actualiser)
    expect(await ids()).toEqual([])
  })

  it('compteurs des dossiers gardés si leur lecture échoue', async () => {
    const arbre = await appeler(C.dossiers)
    for (const erreur of [reseau(), new ErreurGoogle('http', { statut: 500 })]) {
      pannes = [{ chemin: '/labels/Label_1', erreur }]
      await appeler(C.actualiser)
      expect(await appeler(C.dossiers)).toEqual(arbre)
    }
  })
})

describe('« Charger plus » : la profondeur est conservée', () => {
  beforeEach(async () => {
    await appeler(C.actualiser)
    await appeler(C.plus, 'INBOX')
    await appeler(C.plus, 'INBOX')
    expect(await ids()).toHaveLength(75)
  })

  it('un rafraîchissement garde 75 fils, sans ceux qui ont quitté le dossier', async () => {
    boite = boite.filter((f) => f.id !== id(2) && f.id !== id(60))
    boite.unshift({ id: id(900), version: 1 })
    await appeler(C.actualiser)
    expect(await ids()).toEqual(boite.slice(0, 75).map((f) => f.id))
    await appeler(C.actualiser)
    expect(await ids()).toHaveLength(75)
    // La suite reprend au bon endroit.
    await appeler(C.plus, 'INBOX')
    expect(await ids()).toEqual(boite.slice(0, 100).map((f) => f.id))
  })

  it('« Charger plus » pendant un rafraîchissement : rien n’est perdu', async () => {
    // Seul le rafraîchissement relit ce fil : sans file d'attente, il finirait après « Charger plus » et l'effacerait.
    retenir = `/threads/${id(0)}?`
    boite[0].version = 2
    const rafraichir = appeler(C.actualiser)
    await laisserFinir()
    const plus = appeler(C.plus, 'INBOX')
    await laisserFinir()
    liberer()
    await Promise.all([rafraichir, plus])
    expect(await ids()).toHaveLength(100)
  })

  it('conservée après un redémarrage', async () => {
    await ecrireCache()
    await demarrer()
    expect(await ids()).toHaveLength(75)
    await appeler(C.actualiser)
    expect(await ids()).toHaveLength(75)
  })
})

describe('déconnexion et changement de compte', () => {
  beforeEach(async () => {
    await appeler(C.actualiser)
    expect((await appeler<ResultatLecture>(C.lireFil, id(0))).ok).toBe(true)
    await ecrireCache()
    expect(existsSync(cheminCache())).toBe(true)
  })

  it.each(['deconnecte', 'non_configure'])('%s : fichier et mémoire effacés', async (phase) => {
    changer(phase, 'a@lycee.example')
    expect(existsSync(cheminCache())).toBe(false)
    expect(await liste()).toMatchObject({ fils: [], majA: null })
    expect(await appeler(C.dossiers)).toEqual({ boiteNonLus: 0, libelles: [] })
    expect(await appeler(C.nonLus)).toBeNull()
    expect(await appeler(C.afficherImages, id(0), id(0))).toBeNull()
    expect(await appeler(C.ouvrirPieceJointe, id(0), '1')).toMatchObject({ ok: false })
    await ecrireCache()
    expect(existsSync(cheminCache())).toBe(false)
  })

  it.each(['/profile', '/labels/Label_1', '/threads?', 'format=metadata'])('actualisation en vol (%s) : n’écrit et ne demande plus rien', async (etape) => {
    for (const f of boite) f.version = 2
    retenir = etape
    const enVol = appeler(C.actualiser)
    await laisserFinir()
    expect(retenues.length).toBeGreaterThan(0)
    changer('deconnecte', 'a@lycee.example')
    const demandes = appels.length
    envois.length = 0
    liberer()
    await enVol
    await ecrireCache()
    expect(appels).toHaveLength(demandes)
    expect(existsSync(cheminCache())).toBe(false)
    expect(await liste()).toMatchObject({ fils: [], majA: null })
    expect(envois.filter(([c]) => c === C.filsChangement)).toEqual([])
  })

  it('lecture et « marquer » en vol : rien n’est gardé', async () => {
    retenir = `/threads/${id(1)}`
    const lecture = appeler<ResultatLecture>(C.lireFil, id(1))
    const marque = appeler(C.marquer, id(1), true)
    await laisserFinir()
    changer('deconnecte', null)
    liberer()
    expect((await lecture).ok).toBe(false)
    expect(await marque).toBe(false)
    await ecrireCache()
    expect(existsSync(cheminCache())).toBe(false)
  })

  it('écriture du cache déjà programmée ou commencée : le fichier ne revient pas', async () => {
    await appeler(C.marquer, id(0), false)
    changer('deconnecte', null)
    await ecrireCache()
    expect(existsSync(cheminCache())).toBe(false)
    expect(existsSync(`${cheminCache()}.tmp`)).toBe(false)
  })

  it('autre compte, actualisation de l’ancien en vol : seules les données du nouveau restent', async () => {
    retenir = 'format=metadata'
    for (const f of boite) f.version = 2
    const enVol = appeler(C.actualiser)
    await laisserFinir()
    const ancienne = boite
    boite = [{ id: id(777), version: 1 }]
    retenir = null
    changer('connecte', 'b@lycee.example')
    await laisserFinir()
    liberer()
    await enVol
    await laisserFinir()
    expect(ancienne).toHaveLength(120)
    expect(await ids()).toEqual([id(777)])
    await ecrireCache()
    const disque = ouvrir(readFileSync(cheminCache()))
    expect(JSON.parse(disque)).toMatchObject({ compte: 'b@lycee.example', fils: [] })
    expect(disque).not.toContain(id(0))
  })

  it('au lancement : cache d’un autre compte, d’un compte déconnecté ou d’une ancienne version jamais affiché', async () => {
    const texte = ouvrir(readFileSync(cheminCache()))
    expect(JSON.parse(texte).version).toBe(VERSION_CACHE)
    m.google = { phase: 'connecte', compte: 'b@lycee.example' }
    await demarrer()
    expect(existsSync(cheminCache())).toBe(false)
    writeFileSync(cheminCache(), sceller(texte))
    m.google = { phase: 'deconnecte', compte: 'a@lycee.example' }
    await demarrer()
    expect(existsSync(cheminCache())).toBe(false)
    writeFileSync(cheminCache(), sceller(JSON.stringify({ ...JSON.parse(texte), version: 1 })))
    m.google = { phase: 'erreur', compte: 'a@lycee.example' }
    await demarrer()
    expect(await ids()).toEqual([])
  })

  it('une erreur passagère (jeton expiré) garde le cache', async () => {
    changer('erreur', 'a@lycee.example')
    expect(await ids()).toHaveLength(25)
    expect(existsSync(cheminCache())).toBe(true)
    expect((await appeler<EtatGmail>(C.etat)).connexion).toBe('reconnexion')
  })
})

describe('pièces jointes et images', () => {
  beforeEach(async () => {
    await appeler(C.lireFil, id(0))
  })

  it('chaque ouverture passe son ticket, même finie en retard', async () => {
    retenir = 'pj1'
    const lente = appeler(C.ouvrirPieceJointe, id(0), '1')
    await laisserFinir()
    expect(await appeler(C.ouvrirPieceJointe, id(0), '2')).toEqual({ ok: true })
    m.ouvrir.mockRejectedValueOnce(new OuvertureRemplacee())
    liberer()
    expect(await lente).toEqual({ ok: false, message: '' })
    expect(m.ouvrir.mock.calls.map(([, infos]) => [infos.nom, infos.ticket])).toEqual([['vite.pdf', 2], ['lent.pdf', 1]])
    expect(m.echec).not.toHaveBeenCalled()
  })

  it('échec du téléchargement : signalé avec le ticket ; après une déconnexion, rien', async () => {
    const panne = reseau()
    pannes = [{ chemin: 'pj1', erreur: panne }]
    expect(await appeler(C.ouvrirPieceJointe, id(0), '1')).toEqual({ ok: false, message: 'échec lisible' })
    expect(m.echec).toHaveBeenCalledWith('gmail', panne, 1)
    m.echec.mockClear()
    pannes = []
    retenir = 'pj1'
    const enVol = appeler(C.ouvrirPieceJointe, id(0), '1')
    await laisserFinir()
    changer('deconnecte', null)
    liberer()
    expect(await enVol).toEqual({ ok: false, message: '' })
    expect(m.echec).not.toHaveBeenCalled()
    expect(m.ouvrir).not.toHaveBeenCalled()
  })

  it('fichier enregistré avec la marque « vient d’Internet » de Windows', async () => {
    const chemin = join(m.dossier, 'cours.docx')
    m.enregistrer.mockResolvedValue({ canceled: false, filePath: chemin })
    expect(await appeler(C.enregistrerPieceJointe, id(0), '3')).toEqual({ ok: true })
    expect(readFileSync(chemin, 'utf-8')).toBe('octets de pj3')
    if (process.platform === 'win32') expect(readFileSync(`${chemin}:Zone.Identifier`, 'utf-8')).toBe('[ZoneTransfer]\r\nZoneId=3\r\n')
  })

  it('« Afficher les images » : aucune requête vers ce PC ni vers un nom qui résout sur le réseau local', async () => {
    expect(await appeler(C.afficherImages, id(0), id(0))).toContain('data-cartable-bloquee')
    expect(m.resoudre.mock.calls).toEqual([['piege.example']])
    expect(m.requeteImage).not.toHaveBeenCalled()
  })
})
