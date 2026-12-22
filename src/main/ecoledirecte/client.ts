/**
 * École Directe (J6) : seul fichier qui touche à @blockshub/blocksdirecte (0.0.9-alpha). Il présente au service
 * (service.ts) une interface `ClientED` minimale, et traduit les erreurs de la bibliothèque en `ErreurClientED` typées.
 *
 * Précautions (relecture de la bibliothèque, 20/12/2026) :
 * - un seul `Client` pour toute l'appli (chaque client crée un `setInterval`) : créé à la première requête, gardé ensuite ;
 *   « Déconnecter » vide ses identifiants en mémoire sans en recréer un ;
 * - la bibliothèque écrit `console.log(message)` dans `refreshToken` : Cartable ne l'appelle pas (reconnexion par une
 *   nouvelle connexion avec les identifiants chiffrés), et chaque appel est de toute façon fait console muette ;
 * - pas de délai dans la bibliothèque : chaque appel est borné ici (`DELAI_MS`) ;
 * - elle utilise le `fetch` global de Node (pas `net.fetch`) : le proxy système n'est pas respecté (risque noté pour
 *   le réseau du lycée) ;
 * - les messages d'erreur HTTP de la bibliothèque recopient le corps de la réponse : jamais journalisés tels quels.
 */
import { Client, type Credential } from '@blockshub/blocksdirecte'
import type { QuestionDoubleAuth } from '../../shared/ecoledirecte'

export const DELAI_MS = 20_000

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
  /** Oublie jeton et comptes en mémoire. */
  oublier(): void
}

// ---------- Correctif de la bibliothèque ----------

interface ModuleBrut {
  moduleName?: string
  credentials: { accounts: Array<{ modules?: Array<{ code?: unknown }> }>; selectedAccounts: number }
  checkSelectedAccount(): void
  getSelectedAccount(): unknown
}

/**
 * @blockshub/blocksdirecte 0.0.9-alpha : `getSelectedAccount` appelle `isModuleAvailableForSelectedAccount`, qui rappelle
 * `getSelectedAccount` : récursion sans fin (RangeError) avant toute requête, pour notes, emploi du temps et vie
 * scolaire. On remplace la méthode, sur nos trois modules seulement, par la même vérification sans boucle.
 */
export function reparerModules<C extends object>(client: C): C {
  const modules = client as unknown as Record<string, unknown>
  for (const nom of ['marks', 'timetable', 'schoollife']) {
    const m = modules[nom] as ModuleBrut | undefined
    if (!m || typeof m.checkSelectedAccount !== 'function') continue
    m.getSelectedAccount = function (this: ModuleBrut) {
      this.checkSelectedAccount()
      const compte = this.credentials.accounts[this.credentials.selectedAccounts]
      const liste = compte?.modules
      if (this.moduleName && Array.isArray(liste) && !liste.some((x) => x?.code === this.moduleName)) {
        const e = new Error(`module ${this.moduleName} absent`)
        e.name = 'UnsupportedModule'
        throw e
      }
      return compte
    }
  }
  return client
}

// ---------- Traduction des erreurs ----------

/** Erreur de la bibliothèque (ou du réseau) → erreur typée, sans recopier son message (peut contenir la réponse). */
export function classerErreur(e: unknown): ErreurClientED {
  if (e instanceof ErreurClientED) return e
  const err = e as { name?: unknown; message?: unknown; token?: unknown; cause?: unknown } | null
  const nom = typeof err?.name === 'string' ? err.name : ''
  const message = typeof err?.message === 'string' ? err.message : ''
  switch (nom) {
    case 'Require2FA':
      return new ErreurClientED('double_auth', 'double authentification exigée', typeof err?.token === 'string' && err.token ? err.token : null)
    case 'InvalidCredentials':
      // Levée aussi par la bibliothèque quand aucun jeton n'est en mémoire (« No token found… »).
      return /no token/i.test(message) ? new ErreurClientED('session', 'aucune session') : new ErreurClientED('identifiants', 'identifiants refusés')
    case 'BadAnswer2FA':
      return new ErreurClientED('reponse', 'réponse de sécurité refusée')
    case 'Invalid2FAKey':
      return new ErreurClientED('jeton2fa', 'jeton de double authentification invalide')
    case 'InvalidAccountSelected':
      return new ErreurClientED('session', 'aucun compte sélectionné')
    case 'UnsupportedModule':
      return new ErreurClientED('module', 'rubrique non ouverte')
    case 'TimeoutError':
    case 'AbortError':
      return new ErreurClientED('delai', 'délai dépassé')
  }
  // fetch de Node : « TypeError: fetch failed » (cause : ECONNREFUSED, ENOTFOUND, certificat…).
  if (nom === 'TypeError' && /fetch failed|network/i.test(message)) return new ErreurClientED('reseau', 'réseau injoignable')
  const statut = /^(\d{3}):/.exec(message)
  if (statut) {
    const n = Number(statut[1])
    // 403 / 407 : souvent un proxy ou un pare-feu (réseau du lycée) qui répond à la place d'École Directe.
    return new ErreurClientED(n === 407 || n === 403 || n >= 500 ? 'reseau' : 'illisible', `réponse HTTP ${n}`)
  }
  // Seulement le type d'erreur (SyntaxError, TypeError…) : jamais le message, qui peut contenir la réponse.
  return new ErreurClientED('illisible', `réponse inattendue (${nom || typeof e})`)
}

/**
 * Erreur levée pendant la connexion : un code de refus inconnu sans `data` (compte bloqué, maintenance…) fait lire
 * `data.accounts` sur undefined à la bibliothèque, d'où un TypeError qui n'est pas réseau → refus (CAR-618).
 */
export function erreurConnexion(e: unknown): unknown {
  if (e instanceof TypeError && !/fetch failed|network/i.test(e.message)) return new ErreurClientED('refus', 'connexion sans données')
  return e
}

// ---------- Appel borné, console muette ----------

let muettes = 0
let consoleAvant: { log: typeof console.log; info: typeof console.info; debug: typeof console.debug } | null = null

/** Exécute `f` console muette (log/info/debug), borné à `delaiMs` ; erreurs traduites en `ErreurClientED`. */
export async function appelBorne<T>(f: () => Promise<T>, delaiMs = DELAI_MS): Promise<T> {
  if (muettes++ === 0) {
    consoleAvant = { log: console.log, info: console.info, debug: console.debug }
    const rien = (): void => undefined
    console.log = rien
    console.info = rien
    console.debug = rien
  }
  let minuteur: ReturnType<typeof setTimeout> | undefined
  try {
    const delai = new Promise<never>((_, refuser) => {
      minuteur = setTimeout(() => refuser(new ErreurClientED('delai', 'délai dépassé')), delaiMs)
    })
    return await Promise.race([f(), delai])
  } catch (e) {
    throw classerErreur(e)
  } finally {
    clearTimeout(minuteur)
    if (--muettes === 0 && consoleAvant) {
      console.log = consoleAvant.log
      console.info = consoleAvant.info
      console.debug = consoleAvant.debug
      consoleAvant = null
    }
  }
}

// ---------- Client réel ----------

interface CompteBrut {
  typeCompte?: unknown
  prenom?: unknown
  nom?: unknown
  nomEtablissement?: unknown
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

/** Client BlocksDirecte unique de l'appli (créé à la première requête). */
export function creerClientBlocks(): ClientED {
  const identifiants: Credential = { accounts: [], selectedAccounts: -1 }
  let client: Client | null = null
  const c = (): Client => (client ??= reparerModules(new Client(identifiants)))

  return {
    async connexion(identifiant, motDePasse, cles, uuid) {
      const r = await appelBorne(() =>
        c()
          .auth.loginUsername(identifiant, motDePasse, cles?.cn, cles?.cv, true, uuid)
          .catch((e: unknown) => {
            throw erreurConnexion(e)
          })
      )
      const comptes = (r as { accounts?: unknown } | null)?.accounts
      if (!Array.isArray(comptes) || comptes.length === 0 || typeof (r as { token?: unknown }).token !== 'string' || !(r as { token: string }).token) {
        identifiants.token = undefined
        throw new ErreurClientED('refus', 'connexion sans session')
      }
      const i = indexCompteEleve(comptes)
      if (i < 0) throw new ErreurClientED('compte', 'aucun compte élève')
      c().auth.setAccount(i)
      return compteDe(comptes[i])
    },
    async question(jeton) {
      const q = await appelBorne(() => c().auth.get2FAQuestion(jeton))
      const question = texte(q?.question)
      const propositions = Array.isArray(q?.propositions) ? q.propositions.filter((p): p is string => typeof p === 'string' && p.trim() !== '') : []
      if (!question || propositions.length === 0) throw new ErreurClientED('illisible', 'question de sécurité illisible')
      return { question, propositions }
    },
    async repondre(reponse, jeton) {
      const r = await appelBorne(() => c().auth.send2FAQuestion(reponse, jeton))
      if (typeof r?.cn !== 'string' || typeof r?.cv !== 'string' || !r.cn || !r.cv) throw new ErreurClientED('illisible', 'clés de double authentification absentes')
      return { cn: r.cn, cv: r.cv }
    },
    notes: () => appelBorne(() => c().marks.getMark()),
    edt: (debut, fin) => appelBorne(() => c().timetable.getTimetableBetweenDates(debut, fin)),
    vieScolaire: () => appelBorne(() => c().schoollife.getSchoolLife()),
    oublier() {
      identifiants.token = undefined
      identifiants.accounts = []
      identifiants.selectedAccounts = -1
    }
  }
}
