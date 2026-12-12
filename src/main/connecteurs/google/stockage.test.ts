import { mkdtempSync, readFileSync, readdirSync, rmSync, existsSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { creerStockageGoogle, type Chiffreur } from './stockage'

/** Chiffrement simulé (à la place de safeStorage) : réversible, mais le texte clair n'apparaît pas dans le fichier. */
function chiffreurSimule(disponible = true): Chiffreur {
  return {
    disponible: () => disponible,
    chiffrer: (t) => Buffer.concat([Buffer.from('SIM1'), Buffer.from(t, 'utf-8').map((o) => o ^ 0x5a)]),
    dechiffrer: (b) => {
      if (b.subarray(0, 4).toString() !== 'SIM1') throw new Error('indéchiffrable')
      return Buffer.from(b.subarray(4).map((o) => o ^ 0x5a)).toString('utf-8')
    }
  }
}

let dossier: string
const chemins = (): { cheminClient: string; cheminClientClair: string; cheminConnexion: string } => ({
  cheminClient: join(dossier, 'google-client.chiffre'),
  cheminClientClair: join(dossier, 'google-client.json'),
  cheminConnexion: join(dossier, 'google-connexion.chiffre')
})

beforeEach(() => {
  dossier = mkdtempSync(join(tmpdir(), 'cartable-test-google-'))
})
afterEach(() => {
  rmSync(dossier, { recursive: true, force: true })
})

describe('stockage de la connexion Google', () => {
  it('chiffre le jeton et l’adresse du compte : jamais en clair sur le disque', () => {
    const s = creerStockageGoogle({ ...chemins(), chiffreur: chiffreurSimule() })
    s.ecrireConnexion({ jetonRafraichissement: '1//jeton-tres-secret', compte: 'louis@lycee.fr', portees: ['openid'] })
    const brut = readFileSync(chemins().cheminConnexion, 'utf-8')
    expect(brut).not.toContain('jeton-tres-secret')
    expect(brut).not.toContain('louis@lycee.fr')

    // Relu par une nouvelle instance (redémarrage de l'appli).
    const relu = creerStockageGoogle({ ...chemins(), chiffreur: chiffreurSimule() })
    expect(relu.lireConnexion()).toEqual({ jetonRafraichissement: '1//jeton-tres-secret', compte: 'louis@lycee.fr', portees: ['openid'] })
  })

  it('chiffrement indisponible → erreur « chiffrement », rien n’est écrit', () => {
    const s = creerStockageGoogle({ ...chemins(), chiffreur: chiffreurSimule(false) })
    expect(() => s.ecrireConnexion({ jetonRafraichissement: 'x', compte: null, portees: [] })).toThrow(expect.objectContaining({ code: 'chiffrement' }))
    expect(existsSync(chemins().cheminConnexion)).toBe(false)
    expect(s.chiffrementDisponible()).toBe(false)
  })

  it('jeton indéchiffrable (autre profil Windows) → pas de connexion, avertissement', () => {
    creerStockageGoogle({ ...chemins(), chiffreur: chiffreurSimule() }).ecrireConnexion({ jetonRafraichissement: 'x', compte: 'a@b.c', portees: [] })
    const avertissements: string[] = []
    const autre: Chiffreur = { ...chiffreurSimule(), dechiffrer: () => { throw new Error('DPAPI') } }
    const s = creerStockageGoogle({ ...chemins(), chiffreur: autre, avertir: (m) => avertissements.push(m) })
    expect(s.lireConnexion()).toBeNull()
    expect(s.dernierCompte()).toBeNull()
    expect(avertissements).toHaveLength(1)
  })

  it('effacement : avec ou sans l’adresse du compte', () => {
    const s = creerStockageGoogle({ ...chemins(), chiffreur: chiffreurSimule() })
    s.ecrireConnexion({ jetonRafraichissement: 'x', compte: 'louis@lycee.fr', portees: [] })
    s.effacerConnexion(true)
    expect(s.lireConnexion()).toBeNull()
    expect(s.dernierCompte()).toBe('louis@lycee.fr')
    const garde = JSON.parse(chiffreurSimule().dechiffrer(readFileSync(chemins().cheminConnexion)))
    expect(garde).toEqual({ jeton: null, compte: 'louis@lycee.fr', portees: [] })
    s.effacerConnexion(false)
    expect(existsSync(chemins().cheminConnexion)).toBe(false)
    expect(s.dernierCompte()).toBeNull()
  })

  it('fichier client : écrit, relu, effacé ; un fichier abîmé est ignoré', () => {
    const s = creerStockageGoogle({ ...chemins(), chiffreur: chiffreurSimule() })
    expect(s.lireClient()).toBeNull()
    s.ecrireClient({ clientId: '1-a.apps.googleusercontent.com', clientSecret: 'sec', projet: 'p' })
    expect(creerStockageGoogle({ ...chemins(), chiffreur: chiffreurSimule() }).lireClient()).toEqual({
      clientId: '1-a.apps.googleusercontent.com',
      clientSecret: 'sec',
      projet: 'p'
    })
    s.effacerClient()
    expect(existsSync(chemins().cheminClient)).toBe(false)
    expect(s.lireClient()).toBeNull()
  })

  const CLIENT = { clientId: '1-a.apps.googleusercontent.com', clientSecret: 'secret-du-client', projet: 'p' }
  const enClair = (): void =>
    writeFileSync(chemins().cheminClientClair, JSON.stringify({ installed: { client_id: CLIENT.clientId, client_secret: CLIENT.clientSecret, project_id: 'p' } }))

  it('fichier client posé en clair : repris, chiffré, puis effacé', () => {
    enClair()
    expect(creerStockageGoogle({ ...chemins(), chiffreur: chiffreurSimule() }).lireClient()).toEqual(CLIENT)
    expect(readdirSync(dossier)).toEqual(['google-client.chiffre'])
    expect(readFileSync(chemins().cheminClient, 'latin1')).not.toContain('secret-du-client')
    expect(creerStockageGoogle({ ...chemins(), chiffreur: chiffreurSimule() }).lireClient()).toEqual(CLIENT)
  })

  it('chiffrement indisponible : le fichier client en clair n’est pas perdu, et rien d’autre n’est écrit', () => {
    enClair()
    const s = creerStockageGoogle({ ...chemins(), chiffreur: chiffreurSimule(false) })
    expect(s.lireClient()).toEqual(CLIENT)
    expect(readdirSync(dossier)).toEqual(['google-client.json'])
    expect(() => s.ecrireClient(CLIENT)).toThrow(expect.objectContaining({ code: 'chiffrement' }))
  })

  it('clé de chiffrement pas encore enregistrée : l’original en clair reste jusqu’à ce qu’elle le soit', () => {
    enClair()
    let cleSurDisque = false
    const s = creerStockageGoogle({ ...chemins(), chiffreur: { ...chiffreurSimule(), perenne: () => cleSurDisque } })
    expect(s.lireClient()).toEqual(CLIENT)
    expect(s.effacerClientClair()).toBe(false)
    expect(readdirSync(dossier).sort()).toEqual(['google-client.chiffre', 'google-client.json'])
    cleSurDisque = true
    expect(s.effacerClientClair()).toBe(true)
    expect(readdirSync(dossier)).toEqual(['google-client.chiffre'])
    expect(s.effacerClientClair()).toBe(true)
  })

  it('copie chiffrée illisible : l’original en clair n’est pas effacé', () => {
    enClair()
    const s = creerStockageGoogle({ ...chemins(), chiffreur: chiffreurSimule() })
    writeFileSync(chemins().cheminClient, 'abîmé')
    expect(s.effacerClientClair()).toBe(false)
    expect(existsSync(chemins().cheminClientClair)).toBe(true)
  })
})
