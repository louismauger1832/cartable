/**
 * Faux Nextcloud pour les tests (127.0.0.1 seulement, jamais importé par le code livré). Reproduit ce que fait le vrai :
 * version d'un dossier qui change avec son contenu, `If-Match` impossible sur un dossier (sauf `*`), `Overwrite`,
 * `If-None-Match`, envoi par morceaux, Login Flow v2. `pannes` provoque les erreurs.
 * Mis à l'image des essais faits sur le vrai Nextcloud 34 de Louis (16/12/2026) :
 * - étiquettes renvoyées échappées (&quot;) ; étiquette de dossier = 13 caractères hexadécimaux ;
 * - `oc:fileid` seulement si le PROPFIND le demande ; même numéro après renommage, déplacement, corbeille et restauration ;
 * - PUT sur un dossier : 409, ou 412 avec un `If-Match` périmé ;
 * - MOVE de `.file` : `If-Match` et `If-None-Match` portent sur la SOURCE ; `Overwrite: T` écrase la cible (même numéro) ;
 *   après un refus, le dossier d'envoi reste ;
 * - l'en-tête `If` n'a pas été essayé : ce faux serveur le refuse (400), pour que Cartable ne s'en serve jamais.
 */
import { randomBytes, randomUUID } from 'node:crypto'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'

interface N {
  dossier: boolean
  etag: string
  id: number
  octets: Buffer
  date: Date
  enfants: Map<string, N>
}

export interface Panne {
  methode: string
  motif?: RegExp
  /** Statut renvoyé sans rien faire. */
  statut?: number
  /** Coupe la connexion avant d'agir, ou après avoir agi (réponse perdue). */
  couper?: 'avant' | 'apres'
  /** Nombre de fois (1 par défaut). */
  fois?: number
  /** Nombre d'appels laissés passer avant la panne. */
  apres?: number
  /** Action exécutée au moment de la requête (un autre appareil agit « entre-temps »). */
  faire?: () => void
  /** Action exécutée une fois la requête traitée, avant la réponse (retardée de `delaiMs`). */
  ensuite?: () => void
  delaiMs?: number
}

/** Étiquette de dossier comme celle du vrai Nextcloud : 13 caractères hexadécimaux. */
const etagDossier = (): string => `"${randomBytes(7).toString('hex').slice(0, 13)}"`

export const LECTURES = new Set(['GET', 'HEAD', 'OPTIONS', 'PROPFIND'])
const UID = 'louis-interne'
const IDENTIFIANT = 'louis@exemple.test'

export class FauxNextcloud {
  /** Requêtes reçues en même temps : maintenant, et au plus haut. `latenceMs` : temps de travail simulé de chaque requête. */
  enCours = 0
  maxSimultanees = 0
  latenceMs = 0
  readonly requetes: Array<{ methode: string; chemin: string; entetes: IncomingMessage['headers']; corps?: string }> = []
  /** Corbeille : nom donné par Nextcloud (« nom.d<horodatage> ») → élément et emplacement d'origine. */
  readonly corbeilleContenu = new Map<string, { n: N; origine: string }>()
  pannes: Panne[] = []
  motDePasse = 'mot-de-passe-application'
  revoque = false
  corbeille = true
  versions = true
  /** Droits annoncés pour les fichiers. */
  permissionsFichier = 'RGDNVW'
  /** Contenu de la corbeille (noms). */
  supprimes: string[] = []
  /** Login Flow : nombre de 404 avant l'autorisation ; `annonce` change l'origine annoncée. */
  attentesConnexion = 1
  annonce: Partial<Record<'login' | 'endpoint' | 'server', string>> = {}
  readonly transferts = new Map<string, Map<string, Buffer>>()
  private racine = this.neuf(true)
  private compteur = 1
  private serveur: Server | null = null
  private port = 0

  static async demarrer(): Promise<FauxNextcloud> {
    const f = new FauxNextcloud()
    await f.ecouter()
    return f
  }

  async ecouter(): Promise<void> {
    this.serveur = createServer((req, res) => void this.traiter(req, res).catch(() => res.destroy()))
    await new Promise<void>((suite) => this.serveur?.listen(this.port, '127.0.0.1', suite))
    this.port = (this.serveur.address() as AddressInfo).port
  }

  /** Serveur éteint (les fichiers restent). */
  async arreter(): Promise<void> {
    this.serveur?.closeAllConnections()
    await new Promise((suite) => this.serveur?.close(suite))
  }

  get base(): string {
    return `http://127.0.0.1:${this.port}/cloud`
  }

  get compte(): { base: string; identifiant: string; motDePasse: string; uid: string; nom: string } {
    return { base: this.base, identifiant: IDENTIFIANT, motDePasse: this.motDePasse, uid: UID, nom: 'Louis' }
  }

  // ---------- Fichiers, vus du serveur ----------

  private neuf(dossier: boolean, octets = Buffer.alloc(0)): N {
    this.compteur ??= 1
    const id = this.compteur++
    return { dossier, etag: dossier ? etagDossier() : `"${id.toString(16)}-${randomUUID().slice(0, 8)}"`, id, octets, date: new Date(1_700_000_000_000 + id * 1000), enfants: new Map() }
  }

  private noeud(chemin: string): N | null {
    let n: N | undefined = this.racine
    for (const s of chemin.split('/').filter(Boolean)) n = n?.enfants.get(s)
    return n ?? null
  }

  private parent(chemin: string): { parent: N | null; nom: string } {
    const s = chemin.split('/').filter(Boolean)
    const nom = s.pop() ?? ''
    return { parent: this.noeud(s.join('/')), nom }
  }

  /** Nouvelle version pour chaque dossier traversé, comme le vrai. */
  private toucher(chemin: string): void {
    let n: N | undefined = this.racine
    n.etag = etagDossier()
    for (const s of chemin.split('/').filter(Boolean).slice(0, -1)) {
      n = n?.enfants.get(s)
      if (n) n.etag = etagDossier()
    }
  }

  /** Pose un fichier (ou un dossier) comme le ferait un autre appareil. Les dossiers manquants sont créés. */
  poser(chemin: string, contenu?: string | Buffer): void {
    const segments = chemin.split('/')
    segments.slice(0, -1).forEach((_, i) => {
      const dossier = segments.slice(0, i + 1).join('/')
      if (!this.noeud(dossier)) this.poser(dossier)
    })
    const { parent, nom } = this.parent(chemin)
    const avant = parent?.enfants.get(nom)
    const n = this.neuf(contenu === undefined, contenu === undefined ? undefined : Buffer.from(contenu))
    if (avant && !avant.dossier) n.id = avant.id
    parent?.enfants.set(nom, n)
    this.toucher(chemin)
  }

  enlever(chemin: string): void {
    const { parent, nom } = this.parent(chemin)
    parent?.enfants.delete(nom)
    this.toucher(chemin)
  }

  contenu(chemin: string): string | null {
    const n = this.noeud(chemin)
    return n && !n.dossier ? n.octets.toString('utf-8') : null
  }

  octets(chemin: string): Buffer | null {
    return this.noeud(chemin)?.octets ?? null
  }

  /** Arbre complet : « dossier/ » et « fichier ». */
  arbre(): string[] {
    const sortie: string[] = []
    const voir = (n: N, prefixe: string): void => {
      for (const [nom, e] of [...n.enfants].sort(([a], [b]) => (a < b ? -1 : 1))) {
        sortie.push(`${prefixe}${nom}${e.dossier ? '/' : ''}`)
        voir(e, `${prefixe}${nom}/`)
      }
    }
    voir(this.racine, '')
    return sortie
  }

  /** Requêtes qui ne sont pas de la lecture. */
  modifications(): string[] {
    return this.requetes.filter((r) => !LECTURES.has(r.methode)).map((r) => `${r.methode} ${r.chemin}`)
  }

  // ---------- Serveur ----------

  private async traiter(req: IncomingMessage, res: ServerResponse): Promise<void> {
    this.enCours++
    this.maxSimultanees = Math.max(this.maxSimultanees, this.enCours)
    let fini = false
    const finir = (): void => {
      if (fini) return
      fini = true
      this.enCours--
    }
    res.once('close', finir)
    req.socket.once('close', finir)
    if (this.latenceMs) await new Promise((suite) => setTimeout(suite, this.latenceMs))
    const methode = req.method ?? ''
    const chemin = (req.url ?? '').replace(/^\/cloud/, '')
    const trace: (typeof this.requetes)[number] = { methode, chemin, entetes: req.headers }
    this.requetes.push(trace)
    const panne = this.pannes.find((p) => p.methode === methode && (!p.motif || p.motif.test(decodeURIComponent(chemin))))
    let coupeApres = false
    let active: Panne | null = null
    if (panne && (panne.apres ?? 0) > 0) {
      panne.apres = (panne.apres ?? 0) - 1
    } else if (panne) {
      active = panne
      panne.fois = (panne.fois ?? 1) - 1
      if (panne.fois === 0) this.pannes = this.pannes.filter((p) => p !== panne)
      panne.faire?.()
      if (panne.couper === 'avant') {
        req.socket.destroy()
        return
      }
      if (panne.statut) {
        req.resume()
        res.writeHead(panne.statut, panne.statut === 302 ? { Location: `${this.base}/ailleurs` } : {}).end()
        return
      }
      coupeApres = panne.couper === 'apres'
    }
    const morceaux: Buffer[] = []
    for await (const m of req) morceaux.push(m as Buffer)
    const corps = Buffer.concat(morceaux)
    if (methode === 'PROPFIND') trace.corps = corps.toString('utf-8')
    const r = this.repondre(methode, chemin, req.headers, corps)
    active?.ensuite?.()
    if (active?.delaiMs) await new Promise((suite) => setTimeout(suite, active?.delaiMs))
    if (coupeApres) {
      req.socket.destroy()
      return
    }
    res.writeHead(r.statut, r.entetes).end(r.corps)
  }

  private repondre(methode: string, chemin: string, h: IncomingMessage['headers'], corps: Buffer): { statut: number; entetes?: Record<string, string>; corps?: string | Buffer } {
    const json = (o: unknown): { statut: number; corps: string } => ({ statut: 200, corps: JSON.stringify(o) })
    if (methode === 'POST' && chemin === '/index.php/login/v2') {
      return json({ poll: { token: 'jeton-poll', endpoint: this.annonce.endpoint ?? `${this.base}/index.php/login/v2/poll` }, login: this.annonce.login ?? `${this.base}/index.php/login/v2/flow/abc` })
    }
    if (methode === 'POST' && chemin === '/index.php/login/v2/poll') {
      if (corps.toString() !== 'token=jeton-poll' || this.attentesConnexion-- > 0) return { statut: 404, corps: '[]' }
      this.revoque = false
      return json({ server: this.annonce.server ?? this.base, loginName: IDENTIFIANT, appPassword: this.motDePasse })
    }
    const attendu = `Basic ${Buffer.from(`${IDENTIFIANT}:${this.motDePasse}`).toString('base64')}`
    if (this.revoque || h.authorization !== attendu) return { statut: 401 }
    if (chemin.startsWith('/ocs/v2.php/')) {
      if (h['ocs-apirequest'] !== 'true') return { statut: 412 }
      if (methode === 'DELETE' && chemin === '/ocs/v2.php/core/apppassword') {
        this.revoque = true
        return json({ ocs: { data: [] } })
      }
      if (chemin.startsWith('/ocs/v2.php/cloud/user')) return json({ ocs: { data: { id: UID, 'display-name': 'Louis' } } })
      if (chemin.startsWith('/ocs/v2.php/cloud/capabilities')) {
        return json({ ocs: { data: { version: { string: '31.0.2' }, capabilities: { files: { ...(this.corbeille ? { undelete: true } : {}), ...(this.versions ? { versioning: true } : {}) } } } } })
      }
    }
    const envois = `/remote.php/dav/uploads/${UID}/`
    if (chemin.startsWith(envois)) return this.envoi(methode, chemin.slice(envois.length), h, corps)
    const fichiers = `/remote.php/dav/files/${UID}`
    if (!chemin.startsWith(fichiers)) return { statut: 404 }
    return this.dav(methode, decodeURIComponent(chemin.slice(fichiers.length)).replace(/^\/|\/$/g, ''), h, corps)
  }

  private dater(chemin: string, h: IncomingMessage['headers']): void {
    const n = this.noeud(chemin)
    if (n && h['x-oc-mtime']) n.date = new Date(Number(h['x-oc-mtime']) * 1000)
  }

  private destination(h: IncomingMessage['headers']): string {
    const u = new URL(String(h.destination))
    return decodeURIComponent(u.pathname.slice(`/cloud/remote.php/dav/files/${UID}/`.length))
  }

  private dav(methode: string, chemin: string, h: IncomingMessage['headers'], corps: Buffer): { statut: number; entetes?: Record<string, string>; corps?: string | Buffer } {
    const n = this.noeud(chemin)
    const { parent, nom } = this.parent(chemin)
    // Comme Sabre : seule la version d'un FICHIER se compare.
    const voulu = h['if-match']
    if (voulu && (!n || (voulu !== '*' && (n.dossier || n.etag !== voulu)))) return { statut: 412 }
    if (h['if-none-match'] === '*' && n) return { statut: 412 }
    switch (methode) {
      case 'PROPFIND':
        return n ? { statut: 207, corps: this.multistatus(chemin, n, h.depth === '1', corps.includes('fileid')) } : { statut: 404 }
      case 'GET':
        return n && !n.dossier ? { statut: 200, entetes: { ETag: n.etag }, corps: n.octets } : { statut: 404 }
      case 'MKCOL':
        if (n) return { statut: 405 }
        if (!parent) return { statut: 409 }
        this.poser(chemin)
        return { statut: 201 }
      case 'PUT':
        if (!parent || n?.dossier) return { statut: 409 }
        this.poser(chemin, corps)
        this.dater(chemin, h)
        return { statut: n ? 204 : 201 }
      case 'DELETE':
        if (!n) return { statut: 404 }
        this.enlever(chemin)
        this.supprimes.push(chemin)
        this.corbeilleContenu.set(`${nom}.d${Date.now()}${this.corbeilleContenu.size}`, { n, origine: chemin })
        return { statut: 204 }
      case 'MOVE': {
        if (!n || !parent) return { statut: 404 }
        const r = this.placer(h, n)
        if (r.statut < 300) {
          parent.enfants.delete(nom)
          this.toucher(chemin)
        }
        return r
      }
    }
    return { statut: 501 }
  }

  /** Pose un nœud à la destination d'un MOVE, en respectant `Overwrite`. `garderNumero` : la réunion d'un envoi garde le numéro de la cible. */
  private placer(h: IncomingMessage['headers'], n: N, garderNumero = false): { statut: number } {
    const vers = this.destination(h)
    const existant = this.noeud(vers)
    if (h.if) return { statut: 400 }
    if (existant && h.overwrite === 'F') return { statut: 412 }
    if (existant && garderNumero && !existant.dossier) n.id = existant.id
    const { parent, nom } = this.parent(vers)
    if (!parent) return { statut: 409 }
    parent.enfants.set(nom, n)
    this.toucher(vers)
    return { statut: existant ? 204 : 201 }
  }

  private envoi(methode: string, suite: string, h: IncomingMessage['headers'], corps: Buffer): { statut: number } {
    const [id, morceau] = suite.split('/')
    const t = this.transferts.get(id)
    if (methode === 'MKCOL' && !t) {
      this.transferts.set(id, new Map())
      return { statut: 201 }
    }
    if (!t) return { statut: 404 }
    if (methode === 'PUT') {
      t.set(morceau, corps)
      return { statut: 201 }
    }
    if (methode === 'DELETE') {
      this.transferts.delete(id)
      return { statut: 204 }
    }
    if (methode !== 'MOVE' || morceau !== '.file') return { statut: 501 }
    // Conditions sur la SOURCE (.file), comme le vrai : jamais sur la destination.
    if (h['if-none-match'] === '*') return { statut: 412 }
    if (h['if-match'] && h['if-match'] !== this.etagEnvoi(id)) return { statut: 412 }
    const octets = Buffer.concat([...t].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, o]) => o))
    if (octets.length !== Number(h['oc-total-length'])) return { statut: 400 }
    const r = this.placer(h, this.neuf(false, octets), true)
    if (r.statut < 300) {
      this.transferts.delete(id)
      this.dater(this.destination(h), h)
    }
    return r
  }

  /** Étiquette du fichier réuni (`.file`) d'un envoi. */
  etagEnvoi(id: string): string {
    return `"envoi-${id.slice(-12)}"`
  }

  /** Restaure depuis la corbeille, à l'emplacement d'origine, avec le MÊME numéro (comme le vrai). */
  restaurer(origine: string): void {
    const [nom, e] = [...this.corbeilleContenu].find(([, x]) => x.origine === origine) ?? []
    if (!nom || !e) throw new Error(`pas dans la corbeille : ${origine}`)
    this.corbeilleContenu.delete(nom)
    const { parent, nom: dernier } = this.parent(origine)
    parent?.enfants.set(dernier, e.n)
    this.toucher(origine)
  }

  private taille(n: N): number {
    return n.dossier ? [...n.enfants.values()].reduce((t, e) => t + this.taille(e), 0) : n.octets.length
  }

  private multistatus(chemin: string, n: N, avecEnfants: boolean, avecNumero: boolean): string {
    const xml = (t: string): string => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')
    const une = (c: string, x: N): string => {
      const href = `/cloud/remote.php/dav/files/${UID}/${c.split('/').filter(Boolean).map(encodeURIComponent).join('/')}${x.dossier && c ? '/' : ''}`
      return (
        `<d:response><d:href>${href}</d:href><d:propstat><d:prop>` +
        `<d:resourcetype>${x.dossier ? '<d:collection/>' : ''}</d:resourcetype><d:getetag>${xml(x.etag)}</d:getetag>` +
        (x.dossier ? '' : `<d:getcontentlength>${x.octets.length}</d:getcontentlength><d:getcontenttype>${/\.pdf$/.test(c) ? 'application/pdf' : 'text/plain'}</d:getcontenttype>`) +
        `<d:getlastmodified>${x.date.toUTCString()}</d:getlastmodified>${avecNumero ? `<oc:fileid>${x.id}</oc:fileid>` : ''}<oc:size>${this.taille(x)}</oc:size><oc:permissions>${x.dossier ? 'RGDNVCK' : this.permissionsFichier}</oc:permissions>` +
        `</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat>` +
        (x.dossier ? '<d:propstat><d:prop><d:getcontentlength/><d:getcontenttype/></d:prop><d:status>HTTP/1.1 404 Not Found</d:status></d:propstat>' : '') +
        `</d:response>`
      )
    }
    const enfants = avecEnfants ? [...n.enfants].map(([nom, e]) => une(chemin ? `${chemin}/${nom}` : nom, e)) : []
    return `<?xml version="1.0"?>\n<d:multistatus xmlns:d="DAV:" xmlns:s="http://sabredav.org/ns" xmlns:oc="http://owncloud.org/ns" xmlns:nc="http://nextcloud.org/ns">${une(chemin, n)}${enfants.join('')}</d:multistatus>`
  }
}
