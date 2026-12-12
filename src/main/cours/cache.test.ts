import { ouvrir } from '../chiffrement'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { VERSION_CACHE_COURS, type CacheCours } from '../../shared/cours'
import { ecrireCache, lireCache, validerCache } from './cache'

const CACHE: CacheCours = {
  version: VERSION_CACHE_COURS,
  compte: 'eleve@lycee.example',
  misAJour: 1_765_000_000_000,
  donnees: {
    matieres: [{ id: 'm1', nom: 'Maths', section: null, couleur: '#6b8fd6', lien: null, professeurs: ['Claire Exemple'] }],
    devoirs: [],
    supports: [],
    themes: []
  },
  couleurs: { m1: 0 }
}

describe('cache de Cours', () => {
  const dossiers: string[] = []
  afterAll(async () => {
    for (const d of dossiers) await rm(d, { recursive: true, force: true })
  })

  it('écriture atomique puis relecture identique', async () => {
    const d = await mkdtemp(join(tmpdir(), 'cartable-cours-'))
    dossiers.push(d)
    const chemin = join(d, 'sous', 'cours-cache.chiffre')
    await ecrireCache(chemin, CACHE)
    expect(await lireCache(chemin)).toEqual(CACHE)
    expect(JSON.parse(ouvrir(await readFile(chemin))).version).toBe(VERSION_CACHE_COURS)
  })

  it('fichier absent ou abîmé → null', async () => {
    const d = await mkdtemp(join(tmpdir(), 'cartable-cours-'))
    dossiers.push(d)
    expect(await lireCache(join(d, 'absent.json'))).toBeNull()
    await writeFile(join(d, 'abime.json'), '{"version":1,', 'utf-8')
    expect(await lireCache(join(d, 'abime.json'))).toBeNull()
  })

  it('validation : version, champs et éléments sans identifiant', () => {
    expect(validerCache(CACHE)).toEqual(CACHE)
    expect(validerCache({ ...CACHE, version: 0 })).toBeNull()
    // Cache d'avant les professeurs (version 1), ou matière sans cette liste : rechargé depuis Google.
    expect(validerCache({ ...CACHE, version: 1 })).toBeNull()
    expect(validerCache({ ...CACHE, donnees: { ...CACHE.donnees, matieres: [{ id: 'm1', nom: 'Maths' }] } })).toBeNull()
    expect(validerCache({ ...CACHE, misAJour: 'hier' })).toBeNull()
    expect(validerCache({ ...CACHE, donnees: { ...CACHE.donnees, devoirs: [{ titre: 'x' }] } })).toBeNull()
    expect(validerCache({ ...CACHE, donnees: { matieres: [] } })).toBeNull()
    expect(validerCache({ ...CACHE, couleurs: { m1: 'rouge', m2: 3 } })?.couleurs).toEqual({ m2: 3 })
    expect(validerCache(null)).toBeNull()
  })
})
