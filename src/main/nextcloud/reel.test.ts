import { mkdtempSync, writeFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { EtatEnvoi } from '../../shared/nextcloud'
import { arreterBanc, banc, demarrerBanc, valeur } from './banc'
import { lireMultistatus } from './xml'
import { etagValide } from './client'

/**
 * Comportements relevés sur le vrai Nextcloud 34 de Louis le 16/12/2026 (compte de test). Le faux serveur les reproduit ;
 * ces tests échoueraient avec l'ancien comportement supposé (en-tête `If` sur la destination de la réunion des morceaux).
 */
beforeEach(() => demarrerBanc(mkdtempSync(join(tmpdir(), 'cartable-reel-'))))
afterEach(arreterBanc)

const local = (nom: string, octets: Buffer | string): string => {
  const chemin = join(banc.dossier, nom)
  writeFileSync(chemin, octets)
  return chemin
}
const dernier = (): EtatEnvoi => banc.s.envois.liste().at(-1) as EtatEnvoi
const envoyer = async (...chemins: string[]): Promise<void> => void valeur(await banc.s.envoyer(null, async () => chemins))
const repondre = async (choix: 'remplacer' | 'garder' | 'ignorer'): Promise<void> => {
  await vi.waitFor(() => expect(dernier().question).not.toBeNull())
  banc.s.envois.repondre(dernier().id, dernier().question?.id, choix, false)
}

describe('le faux serveur se comporte comme le vrai', () => {
  const appel = (methode: string, chemin: string, entetes: Record<string, string> = {}, corps?: string): Promise<Response> =>
    fetch(`${banc.faux.base}${chemin}`, {
      method: methode,
      body: corps,
      headers: { Authorization: `Basic ${Buffer.from(`${banc.faux.compte.identifiant}:${banc.faux.motDePasse}`).toString('base64')}`, ...entetes }
    })
  const fichiers = '/remote.php/dav/files/louis-interne'
  const envoi = '/remote.php/dav/uploads/louis-interne/cartable-00000000-0000-4000-8000-000000000001'
  const preparer = async (): Promise<void> => {
    await appel('MKCOL', envoi)
    await appel('PUT', `${envoi}/00001`, {}, 'nouveau')
  }

  it('réunion : conditions sur la SOURCE, cible écrasée sans contrôle de sa version, dossier d’envoi gardé après un refus', async () => {
    const { faux } = banc
    faux.poser('cible.txt', 'ancien')
    await preparer()
    const ciblePropfind = await appel('PROPFIND', `${fichiers}/cible.txt`, { Depth: '0' }, '<d:propfind xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns"><d:prop><d:getetag/><oc:fileid/></d:prop></d:propfind>')
    const xml = await ciblePropfind.text()
    const etagCible = etagValide(lireMultistatus(xml)[0].proprietes.find((p) => p.nom === 'getetag')?.texte)
    const numero = lireMultistatus(xml)[0].proprietes.find((p) => p.nom === 'fileid')?.texte
    const vers = { Destination: `${faux.base}${fichiers}/cible.txt`, 'OC-Total-Length': '7' }
    expect((await appel('MOVE', `${envoi}/.file`, { ...vers, 'If-Match': etagCible as string, Overwrite: 'T' })).status).toBe(412)
    expect((await appel('MOVE', `${envoi}/.file`, { ...vers, 'If-None-Match': '*', Overwrite: 'T' })).status).toBe(412)
    expect((await appel('MOVE', `${envoi}/.file`, { ...vers, Overwrite: 'F' })).status).toBe(412)
    expect(faux.transferts.size).toBe(1)
    expect(faux.contenu('cible.txt')).toBe('ancien')
    // Étiquette de .file : la cible est écrasée, même si elle a changé, et garde son numéro.
    faux.poser('cible.txt', 'changé ailleurs')
    expect((await appel('MOVE', `${envoi}/.file`, { ...vers, 'If-Match': faux.etagEnvoi('cartable-00000000-0000-4000-8000-000000000001'), Overwrite: 'T' })).status).toBe(204)
    expect(faux.contenu('cible.txt')).toBe('nouveau')
    const apres = lireMultistatus(await (await appel('PROPFIND', `${fichiers}/cible.txt`, { Depth: '0' }, '<d:propfind xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns"><d:prop><oc:fileid/></d:prop></d:propfind>')).text())
    expect(apres[0].proprietes.find((p) => p.nom === 'fileid')?.texte).toBe(numero)
  })

  it('étiquettes échappées, dossier à 13 caractères hexadécimaux, pas de numéro sans le demander, PUT sur un dossier refusé', async () => {
    banc.faux.poser('D/a.txt', 'a')
    const brut = await (await appel('PROPFIND', `${fichiers}/D`, { Depth: '0' })).text()
    expect(brut).toMatch(/<d:getetag>&quot;[0-9a-f]{13}&quot;<\/d:getetag>/)
    expect(brut).not.toContain('fileid')
    expect((await appel('PUT', `${fichiers}/D`, {}, 'x')).status).toBe(409)
    expect((await appel('PUT', `${fichiers}/D`, { 'If-Match': '"perime"' }, 'x')).status).toBe(412)
    expect(banc.faux.arbre()).toEqual(['D/', 'D/a.txt'])
  })
})

describe('Cartable avec ces comportements', () => {
  it('chaque PROPFIND demande explicitement oc:fileid ; les étiquettes sont déséchappées avant If-Match', async () => {
    const { faux, s } = banc
    faux.poser('a.txt', 'a')
    await banc.connecter()
    const d = valeur(await s.demanderSuppression((await banc.element('a.txt')).id))
    valeur(await s.supprimer(d.jeton))
    const propfinds = faux.requetes.filter((r) => r.methode === 'PROPFIND')
    expect(propfinds.length).toBeGreaterThan(0)
    for (const r of propfinds) expect(r.corps).toContain('<oc:fileid/>')
    expect(faux.requetes.find((r) => r.methode === 'DELETE')?.entetes['if-match']).toMatch(/^"[^&]+"$/)
    expect(lireMultistatus('<d:multistatus xmlns:d="DAV:"><d:response><d:href>/x</d:href><d:propstat><d:prop><d:getetag>&quot;6763a7c1d2f5e&quot;</d:getetag></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response></d:multistatus>')[0].proprietes[0].texte).toBe('"6763a7c1d2f5e"')
  })

  it('aucune réunion de morceaux n’envoie If, If-Match ni If-None-Match, et toutes refusent d’écraser', async () => {
    const { faux } = banc
    faux.poser('gros.bin', 'ancien')
    await banc.connecter()
    await envoyer(local('neuf.bin', randomBytes(1500)), local('gros.bin', randomBytes(1500)))
    await repondre('remplacer')
    await banc.s.envois.attendre()
    expect(dernier()).toMatchObject({ phase: 'termine', fichiers: { faits: 2, remplaces: 1 } })
    const reunions = faux.requetes.filter((r) => r.methode === 'MOVE' && r.chemin.endsWith('/.file'))
    expect(reunions).toHaveLength(2)
    for (const r of reunions) {
      expect(r.entetes).toMatchObject({ overwrite: 'F' })
      expect([r.entetes.if, r.entetes['if-match'], r.entetes['if-none-match']]).toEqual([undefined, undefined, undefined])
    }
  })

  it('gros fichier modifié ailleurs entre la question et la réunion : jamais écrasé', async () => {
    const { faux } = banc
    const octets = randomBytes(1500)
    faux.poser('gros.bin', 'vu par Louis')
    await banc.connecter()
    faux.pannes.push({ methode: 'MOVE', motif: /gros\.bin$/, faire: () => faux.poser('gros.bin', 'changé ailleurs') })
    await envoyer(local('gros.bin', octets))
    await repondre('remplacer')
    await repondre('ignorer')
    await banc.s.envois.attendre()
    expect(faux.contenu('gros.bin')).toBe('changé ailleurs')
    expect(faux.arbre()).toEqual(['gros.bin'])
    expect(faux.transferts.size).toBe(0)
  })

  it('gros fichier sans mise de côté possible : « Remplacer » n’est pas proposé', async () => {
    const { faux } = banc
    faux.poser('gros.bin', 'ancien')
    faux.permissionsFichier = 'RGDW'
    await banc.connecter()
    await envoyer(local('gros.bin', randomBytes(1500)))
    await vi.waitFor(() => expect(dernier().question).not.toBeNull())
    expect(dernier().question?.choix).toEqual(['garder', 'ignorer'])
    await repondre('ignorer')
    await banc.s.envois.attendre()
  })

  it('réunion refusée : le dossier d’envoi est effacé ; impossible à effacer : c’est dit', async () => {
    const { faux } = banc
    await banc.connecter()
    faux.pannes.push({ methode: 'MOVE', statut: 507 })
    await envoyer(local('gros.bin', randomBytes(1500)))
    await banc.s.envois.attendre()
    expect(dernier()).toMatchObject({ phase: 'echec', nettoyageImpossible: false })
    expect(faux.transferts.size).toBe(0)
    faux.pannes.push({ methode: 'MOVE', statut: 507 }, { methode: 'DELETE', motif: /uploads/, statut: 503, fois: 9 })
    await envoyer(local('autre.bin', randomBytes(1500)))
    await banc.s.envois.attendre()
    expect(dernier()).toMatchObject({ phase: 'echec', nettoyageImpossible: true })
    expect(faux.transferts.size).toBe(1)
    faux.pannes = []
  })

  it('corbeille : même numéro après restauration, la copie hors ligne redevient « à jour »', async () => {
    const { faux, s } = banc
    faux.poser('D/a.txt', 'a')
    await banc.connecter()
    valeur(await s.ajouterCopie((await banc.element('D')).id))
    await s.copies.attendre()
    // Supprimé depuis Cartable : il part à la corbeille du Nextcloud.
    valeur(await s.supprimer(valeur(await s.demanderSuppression((await banc.element('D/a.txt')).id)).jeton))
    expect([...faux.corbeilleContenu.keys()]).toEqual([expect.stringMatching(/^a\.txt\.d\d+$/)])
    await s.verifierCopies()
    const d = s.copies.lister(null)?.[0]
    expect(s.copies.lister(d?.id ?? null)?.[0].etat).toBe('supprime')
    faux.restaurer('D/a.txt')
    await s.verifierCopies()
    expect(s.copies.lister(d?.id ?? null)?.map((e) => e.etat)).toEqual(['a-jour'])
  })
})
