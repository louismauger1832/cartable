import { EventEmitter } from 'node:events'
import { describe, expect, it } from 'vitest'
import type { ClientRequest, ClientRequestConstructorOptions } from 'electron'
import { adresseAutorisee, ipInterdite } from './adresses'
import { LIMITES_IMAGES, chargerImages, demanderImage, typeImage, versDataUrl, type ReponseImage, type ReseauImages } from './images'

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47])
const image: ReponseImage = { contentType: 'image/png', octets: PNG }

/** Faux réseau : DNS et réponses par adresse ; `vues` = les requêtes réellement parties. */
function faux(reponses: Record<string, ReponseImage | Error>, dns: Record<string, string[]> = {}): ReseauImages & { vues: string[] } {
  const vues: string[] = []
  return {
    vues,
    resoudre: async (hote) => dns[hote] ?? ['93.184.216.34'],
    demander: async (url, max) => {
      vues.push(url)
      const r = url in reponses ? reponses[url] : image
      if (r instanceof Error) throw r
      return r && 'octets' in r && r.octets.byteLength > max ? null : r
    }
  }
}

describe('adresses locales ou privées refusées', () => {
  it.each([
    '0.0.0.0', '127.0.0.1', '127.255.255.254', '10.0.0.1', '10.255.255.255', '172.16.0.1', '172.31.255.255', '192.168.1.1',
    '169.254.169.254', '100.64.0.5', '100.127.255.255', '224.0.0.1', '255.255.255.255',
    '::', '::1', 'fc00::1', 'fd7a:115c:a1e0::1', 'fe80::1', 'febf::1', 'fe80::1%eth0', 'ff02::1',
    '::ffff:127.0.0.1', '::ffff:192.168.1.1', '::ffff:c0a8:101', '::127.0.0.1', '64:ff9b::7f00:1', '2002:7f00:1::', '2001::1', 'pas une ip', ''
  ])('ip %s', (ip) => {
    expect(ipInterdite(ip)).toBe(true)
  })

  it.each(['8.8.8.8', '93.184.216.34', '100.63.255.255', '100.128.0.1', '172.15.0.1', '172.32.0.1', '192.167.1.1', '2a00:1450:4007::200e', '2606:4700::1111'])(
    'ip publique %s acceptée',
    (ip) => {
      expect(ipInterdite(ip)).toBe(false)
    }
  )

  it.each([
    'http://127.0.0.1/x', 'http://localhost/x', 'http://LOCALHOST./x', 'http://a.localhost/x', 'http://192.168.1.1/x', 'http://10.0.0.1:8080/x',
    'http://2130706433/x', 'http://0x7f000001/x', 'http://0177.0.0.1/x', 'http://127.1/x', 'http://１２７.0.0.1/x', 'http://[::1]/x',
    'http://[fe80::1]/x', 'http://[fd00::1]/x', 'http://[::ffff:127.0.0.1]/x', 'http://100.64.0.5/x', 'http://nas/x', 'http://nas.local/x',
    'http://pc.tail1234.ts.net/x', 'http://routeur.lan/x', 'http://moi:secret@a.example/x', 'file:///C:/x.png', 'ftp://a.example/x', 'pas une url'
  ])('aucune requête vers %s', async (url) => {
    const r = faux({})
    expect((await chargerImages([url], r)).size).toBe(0)
    expect(r.vues).toEqual([])
  })

  it('nom public qui résout vers une adresse privée (même une seule), ou qui ne résout pas', async () => {
    const r = faux({}, { 'piege.example': ['192.168.1.1'], 'mixte.example': ['93.184.216.34', '::1'], 'rien.example': [] })
    expect((await chargerImages(['https://piege.example/', 'https://mixte.example/', 'https://rien.example/', 'https://ok.example/'], r)).size).toBe(1)
    expect(r.vues).toEqual(['https://ok.example/'])
    await expect(adresseAutorisee('https://a.example/', () => Promise.reject(new Error('dns')))).rejects.toThrow()
  })
})

describe('redirections', () => {
  it('suivies vers une adresse publique (relative comprise)', async () => {
    const r = faux({ 'https://a.example/1': { redirection: '/2' }, 'https://a.example/2': { redirection: 'https://b.example/3' } })
    expect([...(await chargerImages(['https://a.example/1'], r)).keys()]).toEqual(['https://a.example/1'])
    expect(r.vues).toEqual(['https://a.example/1', 'https://a.example/2', 'https://b.example/3'])
  })

  it.each(['http://127.0.0.1/admin', 'http://[::1]/', 'http://192.168.1.1/', 'http://interne.example/', 'file:///C:/x'])('arrêtée avant %s', async (vers) => {
    const r = faux({ 'https://a.example/1': { redirection: vers } }, { 'interne.example': ['10.0.0.1'] })
    expect((await chargerImages(['https://a.example/1'], r)).size).toBe(0)
    expect(r.vues).toEqual(['https://a.example/1'])
  })

  it('trois au plus', async () => {
    const boucle = faux({ 'https://a.example/': { redirection: 'https://a.example/' } })
    expect((await chargerImages(['https://a.example/'], boucle)).size).toBe(0)
    expect(boucle.vues).toHaveLength(LIMITES_IMAGES.redirections + 1)
  })
})

describe('images distantes (téléchargées par le principal)', () => {
  const limites = { nombre: 10, tailleImage: 50, tailleTotale: 1000, delaiMs: 1000, simultanees: 2, redirections: 3 }

  it('types acceptés : raster seulement ; data URL', () => {
    expect(typeImage('image/png')).toBe('image/png')
    expect(typeImage('IMAGE/JPG; charset=x')).toBe('image/jpeg')
    expect(typeImage('image/svg+xml')).toBeNull()
    expect(typeImage('text/html')).toBeNull()
    expect(typeImage(null)).toBeNull()
    expect(versDataUrl('image/png', PNG)).toBe('data:image/png;base64,iVBORw==')
  })

  it('charge les bonnes images (une fois chacune), ignore échecs, mauvais types et trop gros', async () => {
    const r = faux({
      'https://a.example/404': null,
      'https://a.example/html': { contentType: 'text/html', octets: PNG },
      'https://a.example/gros': { contentType: 'image/png', octets: new Uint8Array(100) },
      'https://a.example/panne': new TypeError('réseau')
    })
    const urls = ['ok', 'ok', '404', 'html', 'gros', 'panne'].map((x) => `https://a.example/${x}`)
    const m = await chargerImages(urls, r, limites)
    expect([...m]).toEqual([['https://a.example/ok', 'data:image/png;base64,iVBORw==']])
    expect(r.vues.filter((u) => u.endsWith('ok'))).toHaveLength(1)
  })

  it('nombre et taille totale limités ; serveur muet abandonné au bout du délai', async () => {
    const urls = Array.from({ length: 5 }, (_, i) => `https://a.example/${i}`)
    expect((await chargerImages(urls, faux({}), { ...limites, nombre: 3 })).size).toBe(3)
    expect((await chargerImages(urls, faux({}), { ...limites, tailleTotale: 9 })).size).toBe(2)
    const muet: ReseauImages = { resoudre: () => new Promise(() => undefined), demander: async () => image }
    expect((await chargerImages(['https://a.example/'], muet, { ...limites, delaiMs: 20 })).size).toBe(0)
  })
})

describe('requête net.request', () => {
  class FausseRequete extends EventEmitter {
    abandonnee = false
    partie = false
    constructor(readonly options: ClientRequestConstructorOptions) {
      super()
    }
    end(): void {
      this.partie = true
    }
    abort(): void {
      this.abandonnee = true
      this.emit('error', new Error('abandon'))
    }
  }
  const lancer = (max = 100, signal = new AbortController().signal): { q: FausseRequete; r: Promise<ReponseImage> } => {
    let q!: FausseRequete
    const r = demanderImage((o) => (q = new FausseRequete(o)) as unknown as ClientRequest, 'https://a.example/', max, signal)
    return { q, r }
  }
  const reponse = (statusCode: number, headers: Record<string, string>): EventEmitter => Object.assign(new EventEmitter(), { statusCode, headers })

  it('sans cookies, redirection rendue sans être suivie', async () => {
    const { q, r } = lancer()
    expect(q.options).toMatchObject({ redirect: 'manual', credentials: 'omit', referrerPolicy: 'no-referrer' })
    q.emit('redirect', 302, 'GET', 'http://127.0.0.1/', {})
    expect(await r).toEqual({ redirection: 'http://127.0.0.1/' })
    expect(q.abandonnee).toBe(true)
  })

  it('image lue ; arrêt dès que la limite est dépassée, annoncée ou non', async () => {
    const ok = lancer()
    const rep = reponse(200, { 'content-type': 'image/png' })
    ok.q.emit('response', rep)
    rep.emit('data', Buffer.from(PNG))
    rep.emit('end')
    expect(await ok.r).toEqual(image)

    const gros = lancer(3)
    const rep2 = reponse(200, { 'content-type': 'image/png' })
    gros.q.emit('response', rep2)
    rep2.emit('data', Buffer.from(PNG))
    expect(await gros.r).toBeNull()
    expect(gros.q.abandonnee).toBe(true)

    const annonce = lancer(3)
    annonce.q.emit('response', reponse(200, { 'content-type': 'image/png', 'content-length': '4' }))
    expect(await annonce.r).toBeNull()
  })

  it('erreur HTTP, mauvais type, réseau, abandon', async () => {
    for (const rep of [reponse(404, { 'content-type': 'image/png' }), reponse(200, { 'content-type': 'text/html' })]) {
      const x = lancer()
      x.q.emit('response', rep)
      expect(await x.r).toBeNull()
    }
    const panne = lancer()
    panne.q.emit('error', new Error('réseau'))
    expect(await panne.r).toBeNull()
    const c = new AbortController()
    const a = lancer(100, c.signal)
    c.abort()
    expect(await a.r).toBeNull()
    expect(a.q.abandonnee).toBe(true)
    const deja = lancer(100, AbortSignal.abort())
    expect(await deja.r).toBeNull()
    expect(deja.q.partie).toBe(false)
  })
})
