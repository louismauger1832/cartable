import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { donneesVides, creerStockageCache } from '../agenda/cache'
import { VERSION_CACHE_COURS } from '../../shared/cours'
import { ecrireCache } from '../cours/cache'
import { CacheDrive } from '../drive/cache'
import { ChiffrementIndisponible, effacerRestesEnClair, ouvrir, ouvrirPdf, sceller, scellerPdf } from './index'
import { chiffreur } from './moteur'

let dossier: string
beforeEach(() => {
  dossier = mkdtempSync(join(tmpdir(), 'cartable-chiffrement-'))
})
afterEach(() => {
  vi.restoreAllMocks()
  rmSync(dossier, { recursive: true, force: true })
})

const SECRET = 'Contrôle de M. Dupont'
const brut = (nom: string): string => readFileSync(join(dossier, nom)).toString('utf-8')

describe('copies locales chiffrées', () => {
  it('aller-retour, y compris les accents et les emojis', () => {
    expect(ouvrir(sceller(`${SECRET} 🎒`))).toBe(`${SECRET} 🎒`)
    expect(() => ouvrir(Buffer.from('{"en":"clair"}'))).toThrow()
  })

  it('Cours, Agenda et Drive : aucun texte lisible sur le disque', async () => {
    await ecrireCache(join(dossier, 'cours'), {
      version: VERSION_CACHE_COURS, compte: 'louis@lycee.fr', misAJour: 1, couleurs: {},
      donnees: { matieres: [{ id: 'm', nom: SECRET, section: null, couleur: '#fff', lien: null, professeurs: [] }], devoirs: [], supports: [], themes: [] }
    })
    creerStockageCache(join(dossier, 'agenda')).ecrire({ ...donneesVides('louis@lycee.fr'), matieres: [SECRET] })
    await new CacheDrive(join(dossier, 'drive')).ecrire('louis@lycee.fr', 'mon-drive', {
      fichiers: [{ id: 'abcdefghijklmnop', nom: SECRET, mimeType: 'application/pdf', type: 'pdf', date: null, taille: 1, proprietaire: null, lisible: true, dossierCible: null }],
      misAJour: new Date().toISOString(), complet: true
    })
    for (const nom of ['cours', 'agenda', 'drive']) {
      expect(brut(nom)).not.toMatch(/Dupont|louis@lycee/)
      expect(ouvrir(readFileSync(join(dossier, nom)))).toContain('Dupont')
    }
  })

  it('chiffrement indisponible : rien n’est écrit, surtout pas en clair', () => {
    vi.spyOn(chiffreur, 'disponible').mockReturnValue(false)
    expect(() => sceller(SECRET)).toThrow(ChiffrementIndisponible)
    creerStockageCache(join(dossier, 'agenda')).ecrire({ ...donneesVides(null), matieres: [SECRET] })
    expect(readdirSync(dossier)).toEqual([])
  })
})

describe('PDF temporaires', () => {
  it('aller-retour ; le fichier ne ressemble plus à un PDF ; toute modification est refusée', () => {
    const pdf = new TextEncoder().encode('%PDF-1.7 contenu du cours')
    const scelle = scellerPdf(pdf)
    expect(scelle.includes('%PDF')).toBe(false)
    expect(scelle.includes('contenu')).toBe(false)
    expect(ouvrirPdf(scelle)).toEqual(pdf)
    expect(scellerPdf(pdf).equals(scelle)).toBe(false)
    scelle[scelle.length - 1] ^= 1
    expect(() => ouvrirPdf(scelle)).toThrow()
    expect(() => ouvrirPdf(Buffer.alloc(5))).toThrow()
  })
})

describe('restes en clair des versions précédentes', () => {
  it('efface les anciennes copies et la session de la vue web, et rien d’autre', () => {
    for (const f of ['gmail-cache.json', 'cours-cache.json.4242.tmp', 'agenda-cache.json.tmp', 'drive-cache.json', 'reglages.json', 'serveur.json', 'google-client.json', 'gmail-cache.chiffre']) writeFileSync(join(dossier, f), 'x')
    mkdirSync(join(dossier, 'Partitions', 'google', 'Network'), { recursive: true })
    mkdirSync(join(dossier, 'Partitions', 'autre'))
    expect(effacerRestesEnClair(dossier).sort()).toEqual(['Partitions/google', 'agenda-cache.json.tmp', 'cours-cache.json.4242.tmp', 'drive-cache.json', 'gmail-cache.json'])
    expect(readdirSync(dossier).sort()).toEqual(['Partitions', 'gmail-cache.chiffre', 'google-client.json', 'reglages.json', 'serveur.json'])
    expect(existsSync(join(dossier, 'Partitions', 'autre'))).toBe(true)
    expect(effacerRestesEnClair(dossier)).toEqual([])
    expect(effacerRestesEnClair(join(dossier, 'absent'))).toEqual([])
  })
})
