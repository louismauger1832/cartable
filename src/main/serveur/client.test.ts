import { createServer, type IncomingHttpHeaders, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { interrogerServeur } from './client'
import { reponseAlerte, reponseOk } from './contrat.exemple'

/**
 * Test d'intégration : un FAUX serveur node:http sur 127.0.0.1 (port libre aléatoire) qui respecte le contrat
 * `GET /v2/cartable` et répond selon le jeton reçu.
 */

interface Recu {
  methode: string
  chemin: string
  entetes: IncomingHttpHeaders
}

let serveur: Server
let adresse: string
let dernier: Recu | null = null

beforeAll(async () => {
  serveur = createServer((req, res) => {
    dernier = { methode: req.method ?? '', chemin: req.url ?? '', entetes: req.headers }
    const jeton = (req.headers.authorization ?? '').replace(/^Bearer /, '')
    const json = (code: number, corps: unknown): void => {
      res.writeHead(code, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(corps))
    }
    if (req.url !== '/v2/cartable') return json(404, { erreur: 'route inconnue' })
    if (req.method !== 'GET') return json(403, {})
    switch (jeton) {
      case 'jeton-ok':
        return json(200, reponseOk())
      case 'jeton-alerte':
        return json(200, reponseAlerte())
      case 'jeton-interdit':
        return json(403, {})
      case 'jeton-lent':
        // Répond après 6 s : au-delà du délai de 5 s de Cartable.
        setTimeout(() => {
          if (!res.destroyed) json(200, reponseOk())
        }, 6000)
        return
      case 'jeton-json':
        res.writeHead(200, { 'Content-Type': 'application/json' })
        return res.end('{"version": 1, "etat": "ok",')
      case 'jeton-hors-contrat':
        return json(200, { ...reponseOk(), etat: 'panne' })
      case 'jeton-sonde-folle': {
        const r = reponseOk()
        ;(r.batterie as Record<string, unknown>).pourcent = 100.4
        ;(r.systeme as Record<string, unknown>).cpu = -1
        return json(200, r)
      }
      case 'jeton-decalage':
        return json(200, { ...reponseOk(), horodatage: '2026-12-10T23:03:00+01:00' })
      case 'jeton-500':
        return json(500, { erreur: 'interne' })
      default:
        return json(401, {})
    }
  })
  await new Promise<void>((ok) => serveur.listen(0, '127.0.0.1', ok))
  adresse = `http://127.0.0.1:${(serveur.address() as AddressInfo).port}`
})

afterAll(async () => {
  serveur.closeAllConnections()
  await new Promise<void>((ok) => serveur.close(() => ok()))
})

const base = { appareil: 'PC-ÉCOLE', version: '0.1.0' }

describe('interrogerServeur contre un faux serveur', () => {
  it('200 « ok » : succès, données validées, en-têtes du contrat envoyés', async () => {
    const r = await interrogerServeur({ ...base, adresse, jeton: 'jeton-ok' })
    expect(r.type).toBe('succes')
    if (r.type !== 'succes') return
    expect(r.donnees.etat).toBe('ok')
    expect(r.donnees.sites).toHaveLength(2)
    expect(r.ms).toBeGreaterThanOrEqual(0)
    expect(dernier?.methode).toBe('GET')
    expect(dernier?.chemin).toBe('/v2/cartable')
    expect(dernier?.entetes.authorization).toBe('Bearer jeton-ok')
    expect(dernier?.entetes['x-monitoring-appareil']).toBe('PC-ECOLE')
    expect(dernier?.entetes['x-monitoring-version']).toBe('cartable-0.1.0')
  })

  it('accepte une adresse saisie avec « / » final', async () => {
    const r = await interrogerServeur({ ...base, adresse: `${adresse}/`, jeton: 'jeton-ok' })
    expect(r.type).toBe('succes')
  })

  it('200 « alerte » : succès avec les problèmes', async () => {
    const r = await interrogerServeur({ ...base, adresse, jeton: 'jeton-alerte' })
    expect(r.type === 'succes' && r.donnees.etat).toBe('alerte')
    expect(r.type === 'succes' && r.donnees.problemes[0]).toBe('nginx arrêté')
  })

  it('401 : refus (jeton inconnu)', async () => {
    const r = await interrogerServeur({ ...base, adresse, jeton: 'jeton-faux' })
    expect(r).toMatchObject({ type: 'refus', code: 401 })
  })

  it('403 : refus', async () => {
    const r = await interrogerServeur({ ...base, adresse, jeton: 'jeton-interdit' })
    expect(r).toMatchObject({ type: 'refus', code: 403 })
  })

  it('lent (> 5 s) : échec au bout du délai de 5 s', async () => {
    const debut = Date.now()
    const r = await interrogerServeur({ ...base, adresse, jeton: 'jeton-lent' })
    const duree = Date.now() - debut
    expect(r.type).toBe('echec')
    expect(r).toMatchObject({ type: 'echec', message: 'délai de 5 s dépassé', sansReponse: true })
    expect(duree).toBeGreaterThanOrEqual(4900)
    expect(duree).toBeLessThan(5900)
  }, 10_000)

  it('JSON invalide : échec', async () => {
    const r = await interrogerServeur({ ...base, adresse, jeton: 'jeton-json' })
    expect(r).toMatchObject({ type: 'echec', code: 200, sansReponse: false, message: 'réponse illisible (JSON mal formé)' })
  })

  it('JSON hors contrat : échec', async () => {
    const r = await interrogerServeur({ ...base, adresse, jeton: 'jeton-hors-contrat' })
    expect(r.type === 'echec' && r.message).toMatch(/^réponse illisible \(etat/)
    expect(r.type === 'echec' && r.sansReponse).toBe(false)
  })

  it('sonde hors bornes (batterie 100,4 %, CPU −1) : succès, valeurs corrigées', async () => {
    const r = await interrogerServeur({ ...base, adresse, jeton: 'jeton-sonde-folle' })
    expect(r.type).toBe('succes')
    if (r.type !== 'succes') return
    expect(r.donnees.batterie?.pourcent).toBe(100)
    expect(r.donnees.systeme?.cpu).toBeNull()
  })

  it('horodatage avec décalage +01:00 : succès', async () => {
    const r = await interrogerServeur({ ...base, adresse, jeton: 'jeton-decalage' })
    expect(r.type === 'succes' && r.donnees.horodatage).toBe('2026-12-10T23:03:00+01:00')
  })

  it('500 : échec (pas un refus)', async () => {
    const r = await interrogerServeur({ ...base, adresse, jeton: 'jeton-500' })
    expect(r).toMatchObject({ type: 'echec', code: 500, message: 'réponse HTTP 500', sansReponse: false })
  })

  it('mauvaise route (404) : échec', async () => {
    const r = await interrogerServeur({ ...base, adresse: `${adresse}/ailleurs`, jeton: 'jeton-ok' })
    expect(r).toMatchObject({ type: 'echec', code: 404, message: 'réponse HTTP 404', sansReponse: false })
  })

  it('personne n’écoute : échec « connexion refusée », sans réponse', async () => {
    const vide = createServer()
    await new Promise<void>((ok) => vide.listen(0, '127.0.0.1', ok))
    const port = (vide.address() as AddressInfo).port
    await new Promise<void>((ok) => vide.close(() => ok()))
    const r = await interrogerServeur({ ...base, adresse: `http://127.0.0.1:${port}`, jeton: 'jeton-ok' })
    expect(r).toMatchObject({ type: 'echec', message: 'connexion refusée', sansReponse: true })
  })
})
