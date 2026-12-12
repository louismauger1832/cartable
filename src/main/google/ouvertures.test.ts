import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { CANAUX_GOOGLE, suivreCompte, type PdfOuvert } from '../../shared/google'

/** Lecteur commun (pdf.ts) avec un faux Electron et un faux Drive : seule la dernière ouverture demandée s'affiche. */
const m = vi.hoisted(() => ({ racine: '', attentes: new Map<string, { ok: (v: unknown) => void; ko: (e: unknown) => void }>() }))
vi.mock('electron', () => ({ app: { getPath: () => m.racine }, shell: {}, net: {}, safeStorage: {} }))
vi.mock('../journal', () => ({ default: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('../connecteurs/google', () => ({ requeteGoogle: vi.fn() }))
vi.mock('../drive/telechargement', () => ({
  telechargerFichierDrive: (id: string) => new Promise((ok, ko) => m.attentes.set(id, { ok, ko }))
}))

import { OuvertureRemplacee, annoncerOuverturePdf, annulerOuvertures, brancherLecteurCommun, ouvrirFichierDrive, ouvrirPdfOctets, signalerEchecPdf } from './pdf'

m.racine = mkdtempSync(join(tmpdir(), 'cartable-ouvertures-'))
afterAll(() => rmSync(m.racine, { recursive: true, force: true }))

const octets = new TextEncoder().encode('%PDF-1.7 test')
const lu = (id: string): unknown => ({ octets, nom: `${id}.pdf`, source: '', id })
let envois: Array<{ canal: string; valeur: unknown }> = []
const ouverts = (): string[] => envois.filter((e) => e.canal === CANAUX_GOOGLE.pdfOuvert).map((e) => (e.valeur as PdfOuvert).cle)
const etapes = (): string[] => envois.filter((e) => e.canal === CANAUX_GOOGLE.pdfTelechargement).map((e) => (e.valeur as { etape: string }).etape)

beforeEach(() => {
  envois = []
  m.attentes.clear()
  brancherLecteurCommun((canal, valeur) => envois.push({ canal, valeur }))
})

describe('dernière ouverture demandée', () => {
  it('le premier fichier, fini après le second, n’est ni affiché ni gardé sur le disque', async () => {
    const a = ouvrirFichierDrive('a', 'drive')
    const b = ouvrirFichierDrive('b', 'drive')
    m.attentes.get('b')?.ok(lu('b'))
    await b
    m.attentes.get('a')?.ok(lu('a'))
    await expect(a).rejects.toBeInstanceOf(OuvertureRemplacee)
    expect(ouverts()).toEqual(['drive:b'])
    expect(readdirSync(join(m.racine, 'Cartable-pdf'))).toHaveLength(1)
  })
  it('le premier fini avant le second ne coupe pas le chargement du second ; son échec reste muet', async () => {
    const a = ouvrirFichierDrive('a', 'drive')
    const b = ouvrirFichierDrive('b', 'drive')
    m.attentes.get('a')?.ko(new Error('réseau'))
    await expect(a).rejects.toBeInstanceOf(OuvertureRemplacee)
    expect(etapes()).toEqual(['debut', 'debut'])
    m.attentes.get('b')?.ok(lu('b'))
    await b
    expect(ouverts()).toEqual(['drive:b'])
    expect(etapes()).toEqual(['debut', 'debut', 'fin'])
  })
  it('les pages sont indépendantes', async () => {
    const a = ouvrirFichierDrive('a', 'classroom')
    const b = ouvrirFichierDrive('b', 'drive')
    m.attentes.get('b')?.ok(lu('b'))
    m.attentes.get('a')?.ok(lu('a'))
    await Promise.all([a, b])
    expect(ouverts().sort()).toEqual(['drive:a', 'drive:b'])
  })
  it('ouvrirPdfOctets : ticket dépassé refusé ; sans ticket, signature figée inchangée', async () => {
    const t1 = annoncerOuverturePdf('gmail')
    const t2 = annoncerOuverturePdf('gmail')
    await expect(ouvrirPdfOctets(octets, { nom: 'a', cle: 'gmail:1', origine: 'gmail', ticket: t1 })).rejects.toBeInstanceOf(OuvertureRemplacee)
    signalerEchecPdf('gmail', new Error('x'), t1)
    expect(etapes()).toEqual(['debut', 'debut'])
    await ouvrirPdfOctets(octets, { nom: 'b', cle: 'gmail:2', origine: 'gmail', ticket: t2 })
    await ouvrirPdfOctets(octets, { nom: 'c', cle: 'gmail:3', origine: 'gmail' })
    expect(ouverts()).toEqual(['gmail:2', 'gmail:3'])
  })
  it('déconnexion pendant un téléchargement : rien ne s’affiche ensuite', async () => {
    const a = ouvrirFichierDrive('a', 'drive')
    annulerOuvertures()
    m.attentes.get('a')?.ok(lu('a'))
    await expect(a).rejects.toBeInstanceOf(OuvertureRemplacee)
    expect(ouverts()).toEqual([])
  })
  it('dernière demande en échec : message affiché, erreur d’origine relancée', async () => {
    await expect(ouvrirPdfOctets(new Uint8Array(20), { nom: 'x', origine: 'drive' })).rejects.toThrow('pas un PDF')
    expect(etapes()).toEqual(['erreur'])
  })
})

describe('suivreCompte', () => {
  it('signale la déconnexion et le changement de compte, pas une erreur ni une reconnexion du même compte', () => {
    expect(suivreCompte(undefined, { phase: 'connecte', compte: 'a' })).toEqual({ compte: 'a', change: false })
    expect(suivreCompte('a', { phase: 'connexion', compte: 'a' })).toEqual({ compte: 'a', change: false })
    expect(suivreCompte('a', { phase: 'erreur', compte: 'a' })).toEqual({ compte: 'a', change: false })
    expect(suivreCompte('a', { phase: 'connecte', compte: 'a' }).change).toBe(false)
    expect(suivreCompte('a', { phase: 'connecte', compte: 'b' })).toEqual({ compte: 'b', change: true })
    expect(suivreCompte('a', { phase: 'deconnecte', compte: 'a' })).toEqual({ compte: undefined, change: true })
    expect(suivreCompte(undefined, { phase: 'non_configure', compte: null }).change).toBe(false)
  })
})
