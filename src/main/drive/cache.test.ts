import { ouvrir } from '../chiffrement'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { FichierDrive, ListeDrive } from '../../shared/drive'
import { CacheDrive, analyserCache, avecListe, cacheVide } from './cache'

const fichier: FichierDrive = {
  id: 'f1',
  nom: 'TD.pdf',
  mimeType: 'application/pdf',
  type: 'pdf',
  date: '2026-12-01T10:00:00.000Z',
  taille: 10,
  proprietaire: null,
  lisible: true,
  dossierCible: null
}
const liste = (misAJour: string, fichiers: FichierDrive[] = [fichier]): ListeDrive => ({ fichiers, misAJour, complet: true })

describe('analyserCache', () => {
  it('garde un cache valide du même compte', () => {
    const c = { version: 1, compte: 'a@lycee.fr', listes: { 'mon-drive': liste('2026-12-11T10:00:00Z') } }
    expect(analyserCache(c, 'a@lycee.fr').listes['mon-drive'].fichiers).toHaveLength(1)
  })
  it('ignore le cache d’un autre compte, d’une autre version, ou illisible', () => {
    const c = { version: 1, compte: 'a@lycee.fr', listes: { 'mon-drive': liste('2026-12-11T10:00:00Z') } }
    expect(analyserCache(c, 'b@lycee.fr').listes).toEqual({})
    expect(analyserCache({ ...c, version: 99 }, 'a@lycee.fr').listes).toEqual({})
    expect(analyserCache('n’importe quoi', 'a@lycee.fr').listes).toEqual({})
    expect(analyserCache(null, null)).toEqual(cacheVide(null))
  })
  it('écarte les fichiers et listes abîmés', () => {
    const c = {
      version: 1,
      compte: null,
      listes: {
        ok: liste('2026-12-11T10:00:00Z', [fichier, { ...fichier, id: '../evil' }, { ...fichier, type: 'virus' } as unknown as FichierDrive, { ...fichier, taille: 'x' } as unknown as FichierDrive]),
        abime: { fichiers: 'non', misAJour: 3 }
      }
    }
    const r = analyserCache(c, null)
    expect(Object.keys(r.listes)).toEqual(['ok'])
    expect(r.listes.ok.fichiers.map((f) => f.id)).toEqual(['f1'])
  })
})

describe('avecListe', () => {
  it('remplace la liste et garde les plus récentes au-delà du maximum', () => {
    let c = cacheVide(null)
    c = avecListe(c, 'a', liste('2026-12-11T08:00:00Z'), 2)
    c = avecListe(c, 'b', liste('2026-12-11T09:00:00Z'), 2)
    c = avecListe(c, 'c', liste('2026-12-11T10:00:00Z'), 2)
    expect(Object.keys(c.listes).sort()).toEqual(['b', 'c'])
    c = avecListe(c, 'b', liste('2026-12-11T11:00:00Z', []), 2)
    expect(c.listes.b.fichiers).toEqual([])
    expect(Object.keys(c.listes).sort()).toEqual(['b', 'c'])
  })
})

describe('CacheDrive (fichier)', () => {
  let dossier = ''
  beforeEach(async () => {
    dossier = await mkdtemp(join(tmpdir(), 'cartable-drive-'))
  })
  afterEach(async () => {
    await rm(dossier, { recursive: true, force: true })
  })

  it('écrit, relit (nouvelle instance) et efface', async () => {
    const chemin = join(dossier, 'drive-cache.chiffre')
    const c1 = new CacheDrive(chemin)
    await c1.ecrire('a@lycee.fr', 'mon-drive', liste('2026-12-11T10:00:00Z'))
    const brut = JSON.parse(ouvrir(await readFile(chemin))) as { compte: string }
    expect(brut.compte).toBe('a@lycee.fr')
    const c2 = new CacheDrive(chemin)
    expect((await c2.lire('a@lycee.fr', 'mon-drive'))?.fichiers[0].id).toBe('f1')
    expect(await c2.lire('b@lycee.fr', 'mon-drive')).toBeNull()
    await c2.effacer()
    await expect(readFile(chemin, 'utf-8')).rejects.toThrow()
  })
  it('jamais réécrit après un effacement : génération dépassée, ou écriture en cours', async () => {
    const chemin = join(dossier, 'drive-cache.chiffre')
    const c = new CacheDrive(chemin)
    const generation = c.generation
    const enCours = c.ecrire('a@lycee.fr', 'mon-drive', liste('2026-12-11T10:00:00Z'), generation)
    await c.effacer()
    await enCours
    await c.ecrire('a@lycee.fr', 'mon-drive', liste('2026-12-11T10:00:00Z'), generation)
    expect(await readdir(dossier)).toEqual([])
    expect(await c.lire('a@lycee.fr', 'mon-drive')).toBeNull()
    await c.ecrire('a@lycee.fr', 'mon-drive', liste('2026-12-11T11:00:00Z'), c.generation)
    expect(await readdir(dossier)).toEqual(['drive-cache.chiffre'])
  })
  it('fichier corrompu : cache vide, sans erreur', async () => {
    const chemin = join(dossier, 'drive-cache.chiffre')
    await writeFile(chemin, '{ pas du json', 'utf-8')
    expect(await new CacheDrive(chemin).lire(null, 'mon-drive')).toBeNull()
  })
})
