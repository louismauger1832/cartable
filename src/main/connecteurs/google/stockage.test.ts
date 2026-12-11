import { mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs'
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
const chemins = (): { cheminClient: string; cheminConnexion: string } => ({
  cheminClient: join(dossier, 'google-client.json'),
  cheminConnexion: join(dossier, 'google-connexion.json')
})

beforeEach(() => {
  dossier = mkdtempSync(join(tmpdir(), 'cartable-test-google-'))
})
afterEach(() => {
  rmSync(dossier, { recursive: true, force: true })
})

describe('stockage de la connexion Google', () => {
  it('chiffre le jeton de rafraîchissement : jamais en clair sur le disque', () => {
    const s = creerStockageGoogle({ ...chemins(), chiffreur: chiffreurSimule() })
    s.ecrireConnexion({ jetonRafraichissement: '1//jeton-tres-secret', compte: 'louis@lycee.fr', portees: ['openid'] })
    const brut = readFileSync(chemins().cheminConnexion, 'utf-8')
    expect(brut).not.toContain('jeton-tres-secret')
    expect(JSON.parse(brut).compte).toBe('louis@lycee.fr')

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
    expect(avertissements).toHaveLength(1)
    expect(s.dernierCompte()).toBe('a@b.c')
  })

  it('effacement : avec ou sans l’adresse du compte', () => {
    const s = creerStockageGoogle({ ...chemins(), chiffreur: chiffreurSimule() })
    s.ecrireConnexion({ jetonRafraichissement: 'x', compte: 'louis@lycee.fr', portees: [] })
    s.effacerConnexion(true)
    expect(s.lireConnexion()).toBeNull()
    expect(s.dernierCompte()).toBe('louis@lycee.fr')
    expect(readFileSync(chemins().cheminConnexion, 'utf-8')).not.toContain('jetonChiffre": "')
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
})
