/**
 * École Directe : client maison (remplace @blockshub/blocksdirecte, 23/12/2026). Il présente au service (service.ts)
 * l'interface `ClientED` minimale et traduit chaque réponse en `ErreurClientED` typée.
 *
 * Protocole (API mobile d'École Directe, celle qu'utilisait la bibliothèque et qui marche avec le compte de Louis) :
 * - POST `https://api.ecoledirecte.com/v3/…?v=<version>`, corps `data=<JSON>` ;
 * - réponse JSON `{ code, token, message, data }` ; 200 réussite, 250 question de sécurité exigée (jeton dans l'en-tête
 *   `2fa-token`), 505 identifiants ou réponse refusés, 520 / 525 jeton invalide ou expiré ;
 * - le jeton est renouvelé à chaque réponse (`token` ou en-tête `x-token`) : on garde toujours le dernier.
 * Choix : `net.fetch` d'Electron (pile réseau de Chromium, proxy système du lycée respecté) ; chaque requête bornée à
 * `DELAI_MS` ; aucun minuteur, aucune console ; jamais de corps de réponse ni de secret dans un message d'erreur.
 */
import type { QuestionDoubleAuth } from '../../shared/ecoledirecte'

export const DELAI_MS = 20_000
export const BASE = 'https://api.ecoledirecte.com'
export const VERSION_API = '8.0.0'
const AGENT = `Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 EDMOBILE v${VERSION_API}`

export type TypeErreurClient =
  /** Double authentification exigée : `jeton` sert à lire la question puis à y répondre. */
  | 'double_auth'
  | 'identifiants'
  /** Mauvaise réponse à la question de sécurité. */
  | 'reponse'
  /** Jeton de double authentification invalide ou expiré. */
  | 'jeton2fa'
  /** Pas (ou plus) de session ouverte : reconnexion nécessaire. */
  | 'session'
  /** Rubrique non ouverte par l'établissement pour ce compte. */
  | 'module'
  /** Compte qui n'est pas un compte élève. */
  | 'compte'
  /** École Directe a répondu sans ouvrir de session. */
  | 'refus'
  | 'delai'
  | 'reseau'
  | 'illisible'

export class ErreurClientED extends Error {
  readonly type: TypeErreurClient
  readonly jeton: string | null
  constructor(type: TypeErreurClient, message: string, jeton: string | null = null) {
    super(message)
    this.name = 'ErreurClientED'
    this.type = type
    this.jeton = jeton
  }
}

export interface ClesDoubleAuth {
  cn: string
  cv: string
}

export interface CompteConnecte {
  nom: string
  classe: string | null
  etablissement: string | null
}

/** Interface vue par le service ; remplacée par un faux client dans les tests. */
export interface ClientED {
  connexion(identifiant: string, motDePasse: string, cles: ClesDoubleAuth | null, uuid: string): Promise<CompteConnecte>
  question(jeton: string): Promise<QuestionDoubleAuth>
  repondre(reponse: string, jeton: string): Promise<ClesDoubleAuth>
  /** Réponses brutes (`data`) d'École Directe, vérifiées et normalisées par normaliser.ts. */
  notes(): Promise<unknown>
  edt(debut: Date, fin: Date): Promise<unknown>
  vieScolaire(): Promise<unknown>
  /** Oublie jeton et compte en mémoire. */
  oublier(): void
}

// ---------- Traduction des erreurs ----------

/** Erreur quelconque → erreur typée, sans recopier son message (peut contenir la réponse). */
export function classerErreur(e: unknown): ErreurClientED {
  if (e instanceof ErreurClientED) return e
  const err = e as { name?: unknown; message?: unknown } | null
  const nom = typeof err?.name === 'string' ? err.name : ''
  const message = typeof err?.message === 'string' ? err.message : ''
  if (nom === 'TimeoutError' || nom === 'AbortError') return new ErreurClientED('delai', 'délai dépassé')
  if (nom === 'TypeError' && /fetch failed|network|ERR_/i.test(message)) return new ErreurClientED('reseau', 'réseau injoignable')
  if (/net::ERR_|ECONN|ENOTFOUND|EAI_AGAIN|ETIMEDOUT/i.test(message)) return new ErreurClientED('reseau', 'réseau injoignable')
  return new ErreurClientED('illisible', `réponse inattendue (${nom || typeof e})`)
}

// ---------- Comptes ----------

interface CompteBrut {
  id?: unknown
  typeCompte?: unknown
  prenom?: unknown
  nom?: unknown
  nomEtablissement?: unknown
  modules?: unknown
  profile?: { classe?: { libelle?: unknown }; nomEtablissement?: unknown }
}

const texte = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null)

/** Index du compte élève dans la liste renvoyée à la connexion (-1 s'il n'y en a pas). */
export function indexCompteEleve(comptes: unknown): number {
  if (!Array.isArray(comptes)) return -1
  return comptes.findIndex((c) => (c as CompteBrut | null)?.typeCompte === 'E')
}

export function compteDe(brut: unknown): CompteConnecte {
  const c = (brut ?? {}) as CompteBrut
  const nom = [texte(c.prenom), texte(c.nom)].filter(Boolean).join(' ')
  return {
    nom: nom || 'Élève',
    classe: texte(c.profile?.classe?.libelle),
    etablissement: texte(c.nomEtablissement) ?? texte(c.profile?.nomEtablissement)
  }
}

/** La rubrique est-elle ouverte pour ce compte ? Liste absente : on essaie (École Directe dira non s'il le faut). */
export function moduleOuvert(compte: unknown, code: string): boolean {
  const modules = (compte as CompteBrut | null)?.modules
  if (!Array.isArray(modules)) return true
  const m = modules.find((x) => (x as { code?: unknown } | null)?.code === code) as { enable?: unknown } | undefined
  return Boolean(m) && m?.enable !== false
}

const deBase64 = (v: unknown): string | null => {
  const s = texte(v)
  if (!s) return null
  if (s.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(s)) return s
  const t = Buffer.from(s, 'base64').toString('utf8')
  return t.includes('\uFFFD') ? s : t
}

/** « AAAA-MM-JJ » en heure locale. */
export function jourApi(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// ---------- Client ----------

export type Recuperateur = (url: string, init: RequestInit) => Promise<Response>

interface Reponse {
  code: number
  token: string | null
  data: unknown
  entetes: Headers
}

/** Client École Directe unique de l'appli. `recuperer` : net.fetch en vrai, faux dans les tests. */
export function creerClientMaison(recuperer: Recuperateur, delaiMs = DELAI_MS): ClientED {
  let jeton: string | null = null
  let compte: CompteBrut | null = null

  async function poster(chemin: string, corps: Record<string, unknown>, entetes: Record<string, string> = {}): Promise<Reponse> {
    const url = `${BASE}${chemin}${chemin.includes('?') ? '&' : '?'}v=${VERSION_API}`
    const propre = Object.fromEntries(Object.entries(corps).filter(([, v]) => v !== undefined))
    let r: Response
    try {
      r = await recuperer(url, {
        method: 'POST',
        body: `data=${encodeURIComponent(JSON.stringify(propre))}`,
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': AGENT, Accept: 'application/json', ...entetes },
        redirect: 'manual',
        signal: AbortSignal.timeout(delaiMs)
      })
    } catch (e) {
      throw classerErreur(e)
    }
    if (!r.ok) {
      // 403 / 407 / 5xx : souvent un proxy ou un pare-feu (réseau du lycée) qui répond à la place d'École Directe.
      throw new ErreurClientED(r.status === 403 || r.status === 407 || r.status >= 500 ? 'reseau' : 'illisible', `réponse HTTP ${r.status}`)
    }
    let o: { code?: unknown; token?: unknown; data?: unknown }
    try {
      o = (await r.json()) as typeof o
    } catch (e) {
      throw e instanceof Error && e.name === 'TimeoutError' ? classerErreur(e) : new ErreurClientED('illisible', 'réponse non JSON')
    }
    const code = typeof o?.code === 'number' ? o.code : Number(o?.code)
    const nouveau = texte(o?.token) ?? texte(r.headers.get('x-token'))
    return { code, token: nouveau, data: o?.data, entetes: r.headers }
  }

  /** Lecture d'une rubrique, avec le jeton courant (renouvelé par la réponse). */
  async function lire(module: string, chemin: (id: string) => string, corps: Record<string, unknown>): Promise<unknown> {
    if (!jeton || !compte) throw new ErreurClientED('session', 'aucune session')
    if (!moduleOuvert(compte, module)) throw new ErreurClientED('module', 'rubrique non ouverte')
    const id = String(compte.id ?? '')
    if (!/^\d+$/.test(id)) throw new ErreurClientED('session', 'compte sans identifiant')
    const r = await poster(chemin(id), corps, { 'X-Token': jeton })
    if (r.token) jeton = r.token
    if (r.code === 520 || r.code === 525) {
      jeton = null
      throw new ErreurClientED('session', `jeton expiré (${r.code})`)
    }
    if (r.code !== 200) throw new ErreurClientED('illisible', `code École Directe ${Number.isFinite(r.code) ? r.code : '?'}`)
    return r.data
  }

  return {
    async connexion(identifiant, motDePasse, cles, uuid) {
      jeton = null
      compte = null
      const r = await poster('/v3/login.awp', {
        isReLogin: false,
        identifiant,
        motdepasse: motDePasse,
        cn: cles?.cn,
        cv: cles?.cv,
        sesouvenirdemoi: true,
        uuid
      })
      if (r.code === 250) throw new ErreurClientED('double_auth', 'double authentification exigée', texte(r.entetes.get('2fa-token')) ?? r.token)
      if (r.code === 505) throw new ErreurClientED('identifiants', 'identifiants refusés')
      const comptes = (r.data as { accounts?: unknown } | null)?.accounts
      if (r.code !== 200 || !r.token || !Array.isArray(comptes) || comptes.length === 0) throw new ErreurClientED('refus', `connexion sans session (code ${Number.isFinite(r.code) ? r.code : '?'})`)
      const i = indexCompteEleve(comptes)
      if (i < 0) throw new ErreurClientED('compte', 'aucun compte élève')
      jeton = r.token
      compte = comptes[i] as CompteBrut
      return compteDe(compte)
    },

    async question(jeton2fa) {
      const r = await poster('/v3/connexion/doubleauth.awp?verbe=get', {}, { '2fa-token': jeton2fa })
      if (r.code === 520 || r.code === 525) throw new ErreurClientED('jeton2fa', 'jeton de double authentification invalide')
      const d = (r.data ?? {}) as { question?: unknown; propositions?: unknown }
      const question = deBase64(d.question)
      const propositions = Array.isArray(d.propositions) ? d.propositions.map(deBase64).filter((p): p is string => Boolean(p)) : []
      if (r.code !== 200 || !question || propositions.length === 0) throw new ErreurClientED('illisible', 'question de sécurité illisible')
      return { question, propositions }
    },

    async repondre(reponse, jeton2fa) {
      const r = await poster('/v3/connexion/doubleauth.awp?verbe=post', { choix: Buffer.from(reponse, 'utf8').toString('base64') }, { '2fa-token': jeton2fa })
      if (r.code === 505) throw new ErreurClientED('reponse', 'réponse de sécurité refusée')
      if (r.code === 520 || r.code === 525) throw new ErreurClientED('jeton2fa', 'jeton de double authentification invalide')
      const d = (r.data ?? {}) as { cn?: unknown; cv?: unknown }
      const cn = texte(d.cn)
      const cv = texte(d.cv)
      if (r.code !== 200 || !cn || !cv) throw new ErreurClientED('illisible', 'clés de double authentification absentes')
      return { cn, cv }
    },

    notes: () => lire('NOTES', (id) => `/v3/eleves/${id}/notes.awp?verbe=get`, { anneeScolaire: '' }),
    edt: (debut, fin) => lire('EDT', (id) => `/v3/E/${id}/emploidutemps.awp?verbe=get`, { dateDebut: jourApi(debut), dateFin: jourApi(fin), avecTrous: false }),
    vieScolaire: () => lire('VIE_SCOLAIRE', (id) => `/v3/eleves/${id}/viescolaire.awp?verbe=get`, {}),

    oublier() {
      jeton = null
      compte = null
    }
  }
}
