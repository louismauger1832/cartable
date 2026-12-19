/**
 * Connexion au Nextcloud (testée contre un faux serveur) : « Login Flow v2 » officiel. Louis se connecte dans son
 * navigateur, Cartable reçoit un mot de passe d'application (jamais son vrai mot de passe), gardé chiffré.
 * Aucune requête n'est faite au lancement : l'état vient du fichier, puis de l'issue des appels suivants.
 */
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { codeNextcloud } from '../../shared/codes'
import { signalerCode } from '../codes'
import type { EtatNextcloud, PhaseNextcloud, ResultatTestNextcloud } from '../../shared/nextcloud'
import { chiffrementDisponible, ouvrir, sceller } from '../chiffrement'
import { exigerMemeOrigine, validerAdresse, type OptionsAdresse } from './adresse'
import { segmentValide } from './chemins'
import { ClientNextcloud, appeler, lireJson, type Compte, type Recuperateur } from './client'
import { ErreurNextcloud, versErreur } from './erreurs'
import { Limiteur } from './limiteur'

export interface Journal {
  info(message: string): void
  warn(message: string): void
}

export interface DependancesConnexion {
  /** Fichier `nextcloud-connexion.chiffre`. */
  fichier: string
  recuperer: Recuperateur
  ouvrirNavigateur(url: string): Promise<void>
  /** Ce PC a-t-il une adresse Tailscale ? (précise le message « ne répond pas ») */
  surTailnet(): boolean
  journal: Journal
  /** Réservé aux tests (voir adresse.ts). */
  adresse?: OptionsAdresse
  delaiConnexionMs?: number
  intervalleMs?: number
  silenceMaxMs?: number
  attenteRelectureMs?: number
}

interface Fichier {
  adresse: string | null
  compte: Compte | null
  version: string | null
}

const VIDE: Fichier = { adresse: null, compte: null, version: null }

function chaine(v: unknown, max = 1000): v is string {
  return typeof v === 'string' && v.length > 0 && v.length <= max
}

const pause = (ms: number, signal: AbortSignal): Promise<void> =>
  new Promise((suite) => {
    const fin = (): void => {
      clearTimeout(t)
      signal.removeEventListener('abort', fin)
      suite()
    }
    const t = setTimeout(fin, ms)
    signal.addEventListener('abort', fin)
  })

export class ConnexionNextcloud {
  private readonly d: DependancesConnexion
  private contenu: Fichier | null = null
  private attente: AbortController | null = null
  /** Dernier souci de connexion (réseau, 401…), ou échec de la dernière tentative de connexion. */
  private erreur: ErreurNextcloud | null = null
  private clientCourant: ClientNextcloud | null = null
  /** Une seule file pour tout le module, quel que soit le client : le serveur de Louis est faible. */
  private readonly limiteur = new Limiteur()
  private readonly auditeurs = new Set<(etat: EtatNextcloud) => void>()

  constructor(d: DependancesConnexion) {
    this.d = d
  }

  // ---------- Fichier chiffré ----------

  private lire(): Fichier {
    if (this.contenu) return this.contenu
    this.contenu = VIDE
    let octets: Buffer
    try {
      octets = readFileSync(this.d.fichier)
    } catch {
      return this.contenu
    }
    try {
      const o = JSON.parse(ouvrir(octets)) as Record<string, unknown>
      const c = (o.compte ?? null) as Record<string, unknown> | null
      const adresse = chaine(o.adresse) ? validerAdresse(o.adresse, this.d.adresse) : null
      const compte =
        c && chaine(c.base) && chaine(c.identifiant) && chaine(c.motDePasse) && segmentValide(c.uid) && chaine(c.nom)
          ? { base: validerAdresse(c.base, this.d.adresse), identifiant: c.identifiant, motDePasse: c.motDePasse, uid: c.uid, nom: c.nom }
          : null
      this.contenu = { adresse, compte, version: chaine(o.version, 40) ? o.version : null }
    } catch {
      this.d.journal.warn('Nextcloud : connexion enregistrée illisible, à refaire')
    }
    return this.contenu
  }

  private ecrire(f: Fichier): void {
    const provisoire = `${this.d.fichier}.tmp`
    mkdirSync(dirname(this.d.fichier), { recursive: true })
    writeFileSync(provisoire, sceller(JSON.stringify(f)), { mode: 0o600 })
    renameSync(provisoire, this.d.fichier)
    this.contenu = f
  }

  // ---------- État ----------

  private phase(): PhaseNextcloud {
    const f = this.lire()
    if (this.attente) return 'attente'
    if (!f.compte) return f.adresse ? 'deconnecte' : 'non_configure'
    if (this.erreur?.code === 'reconnexion') return 'a_reconnecter'
    return this.erreur ? 'injoignable' : 'connecte'
  }

  etat(): EtatNextcloud {
    const f = this.lire()
    return {
      phase: this.phase(),
      adresse: f.compte?.base ?? f.adresse,
      compte: f.compte?.nom ?? null,
      version: f.version,
      erreur: this.erreur?.affichee() ?? null,
      chiffrementDisponible: chiffrementDisponible()
    }
  }

  surChangement(rappel: (etat: EtatNextcloud) => void): () => void {
    this.auditeurs.add(rappel)
    return () => {
      this.auditeurs.delete(rappel)
    }
  }

  private emettre(): void {
    const etat = this.etat()
    for (const a of this.auditeurs) a(etat)
  }

  private noterIssue(client: ClientNextcloud, erreur: ErreurNextcloud | null): void {
    // Réponse d'un compte déconnecté entre-temps : ignorée.
    if (client !== this.clientCourant || this.attente) return
    const precise = erreur?.code === 'injoignable' ? this.preciser(erreur) : erreur
    if (precise?.code === this.erreur?.code) return
    this.erreur = precise
    if (precise) this.d.journal.warn(`Nextcloud : ${precise.message}`)
    this.emettre()
  }

  private preciser(e: ErreurNextcloud): ErreurNextcloud {
    if (this.d.surTailnet()) return e
    return new ErreurNextcloud('injoignable', { detail: 'Tailscale est coupé sur ce PC : si ton Nextcloud passe par lui, reconnecte-le.' })
  }

  /** Compte enregistré (null si déconnecté). */
  compte(): Compte | null {
    return this.lire().compte
  }

  /**
   * Client du compte connecté. Mot de passe refusé (401) : plus aucun appel tant que Louis ne s'est pas reconnecté, sauf
   * « Tester » (`malgre401`) ; des essais répétés feraient bloquer ce PC par le Nextcloud.
   */
  client(malgre401 = false): ClientNextcloud {
    const compte = this.lire().compte
    if (!compte) throw new ErreurNextcloud('non_connecte')
    if (this.erreur?.code === 'reconnexion' && !malgre401) throw new ErreurNextcloud('reconnexion')
    if (this.clientCourant?.compte !== compte) this.clientCourant = this.creerClient(compte)
    return this.clientCourant as ClientNextcloud
  }

  private creerClient(compte: Compte): ClientNextcloud {
    const client: ClientNextcloud = new ClientNextcloud({
      recuperer: this.d.recuperer,
      compte,
      silenceMaxMs: this.d.silenceMaxMs,
      attenteRelectureMs: this.d.attenteRelectureMs,
      limiteur: this.limiteur,
      surIssue: (e) => this.noterIssue(client, e)
    })
    return client
  }

  // ---------- Connexion ----------

  async connecter(saisie: unknown): Promise<void> {
    if (!chiffrementDisponible()) throw new ErreurNextcloud('chiffrement')
    const base = validerAdresse(saisie, this.d.adresse)
    const phase = this.phase()
    if (phase === 'connecte' || phase === 'injoignable') throw new ErreurNextcloud('occupe', { titre: 'Un Nextcloud est déjà connecté', detail: 'Déconnecte-le d’abord.' })
    this.attente?.abort()
    const controle = new AbortController()
    this.attente = controle
    this.erreur = null
    if (!this.lire().compte) this.ecrire({ ...VIDE, adresse: base })
    this.emettre()
    this.d.journal.info('Nextcloud : connexion lancée dans le navigateur')
    let echec: ErreurNextcloud | null = null
    try {
      await this.autoriser(base, controle.signal)
      this.d.journal.info('Nextcloud : connecté')
    } catch (e) {
      const erreur = versErreur(e)
      echec = erreur.code === 'injoignable' ? this.preciser(erreur) : erreur
      this.d.journal.warn(`Nextcloud : connexion échouée (${echec.message})`)
    }
    // Une connexion relancée entre-temps garde la main sur l'état.
    if (this.attente === controle) {
      this.attente = null
      // Ancien compte encore là : il reste à reconnecter.
      this.erreur = echec && this.lire().compte ? new ErreurNextcloud('reconnexion') : echec?.code === 'annule' ? null : echec
      this.emettre()
    }
    if (echec) throw echec
  }

  annuler(): void {
    this.attente?.abort()
  }

  private async autoriser(base: string, signal: AbortSignal): Promise<void> {
    const anonyme = (url: string, attendus: number[], corps?: string): Promise<Response> =>
      appeler(this.d.recuperer, base, null, {
        methode: 'POST',
        url,
        attendus,
        entetes: { Accept: 'application/json', ...(corps ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}) },
        corps,
        signal
      })

    let debut: Record<string, unknown>
    try {
      debut = (await lireJson(await anonyme(`${base}/index.php/login/v2`, [200]), signal)) as Record<string, unknown>
    } catch (e) {
      // Réponse d'un autre site, d'un mauvais sous-dossier ou d'une page de connexion du serveur web.
      const { code, statut = 0 } = versErreur(e)
      if (code === 'reponse' || (statut >= 400 && statut < 500 && code !== 'trop_de_demandes')) throw new ErreurNextcloud('adresse', { titre: 'Aucun Nextcloud à cette adresse', detail: 'Vérifie l’adresse (avec le sous-dossier s’il y en a un).' })
      throw e
    }
    const poll = (debut?.poll ?? {}) as Record<string, unknown>
    if (!chaine(poll.token)) throw new ErreurNextcloud('reponse')
    const point = exigerMemeOrigine(poll.endpoint, base)
    const page = exigerMemeOrigine(debut.login, base)
    const corps = new URLSearchParams({ token: poll.token }).toString()
    const limite = Date.now() + (this.d.delaiConnexionMs ?? 5 * 60_000)
    try {
      await this.d.ouvrirNavigateur(page)
    } catch {
      throw new ErreurNextcloud('inconnue', { titre: 'Impossible d’ouvrir le navigateur', detail: 'Vérifie ton navigateur par défaut dans Windows.' })
    }

    let recu: Record<string, unknown> | null = null
    while (!recu) {
      await pause(this.d.intervalleMs ?? 2000, signal)
      if (signal.aborted) throw new ErreurNextcloud('annule')
      if (Date.now() > limite) throw new ErreurNextcloud('delai')
      try {
        const r = await anonyme(point, [200, 404], corps)
        if (r.status === 200) recu = (await lireJson(r, signal)) as Record<string, unknown>
        else await r.body?.cancel().catch(() => undefined) // 404 : pas encore autorisé
      } catch (e) {
        // Coupure passagère pendant que Louis se connecte : on continue d'attendre.
        if (versErreur(e).code !== 'injoignable') throw e
      }
    }
    if (!chaine(recu.loginName) || !chaine(recu.appPassword)) throw new ErreurNextcloud('reponse')
    const adresse = validerAdresse(exigerMemeOrigine(recu.server, base), this.d.adresse)
    await this.terminer({ base: adresse, identifiant: recu.loginName, motDePasse: recu.appPassword, uid: recu.loginName, nom: recu.loginName }, signal)
  }

  /** Identifiant interne, version, enregistrement. En cas d'échec, le mot de passe tout juste créé est révoqué. */
  private async terminer(provisoire: Compte, signal: AbortSignal): Promise<void> {
    const client = new ClientNextcloud({ recuperer: this.d.recuperer, compte: provisoire })
    try {
      const u = await client.ocs('cloud/user', signal)
      if (!segmentValide(u.id)) throw new ErreurNextcloud('reponse')
      const nom = [u['display-name'], u.displayname, u.id].find((n) => chaine(n, 200)) as string
      const { version } = await client.capacites(signal)
      if (signal.aborted) throw new ErreurNextcloud('annule')
      const compte = { ...provisoire, uid: u.id, nom }
      this.ecrire({ adresse: compte.base, compte, version })
    } catch (e) {
      await client.revoquer().catch(() => undefined)
      throw e
    }
  }

  /** Révoque le mot de passe d'application puis l'efface de ce PC, même si le serveur ne répond pas (renvoie alors faux). */
  async deconnecter(): Promise<boolean> {
    this.attente?.abort()
    const { compte, adresse } = this.lire()
    let revoque = true
    if (compte) {
      const client = new ClientNextcloud({ recuperer: this.d.recuperer, compte })
      // 401 : le mot de passe n'est déjà plus accepté.
      revoque = await client.revoquer().then(
        () => true,
        (e: unknown) => versErreur(e).code === 'reconnexion'
      )
    }
    // L'effacement passe avant tout le reste ; l'adresse (pas secrète) est gardée pour une reconnexion.
    rmSync(this.d.fichier, { force: true })
    this.contenu = VIDE
    this.clientCourant = null
    this.erreur = null
    try {
      this.ecrire({ ...VIDE, adresse: compte?.base ?? adresse })
    } catch {
      /* chiffrement indisponible : l'adresse sera à ressaisir */
    }
    this.d.journal.info(`Nextcloud : déconnecté${revoque ? '' : ' (mot de passe d’application non révoqué)'}`)
    this.emettre()
    return revoque
  }

  async tester(): Promise<ResultatTestNextcloud> {
    const debut = performance.now()
    try {
      const { version, corbeille, versions } = await this.client(true).capacites()
      const f = this.lire()
      if (version && f.compte && f.version !== version) {
        this.ecrire({ ...f, version })
        this.emettre()
      }
      return {
        ok: true,
        titre: `Ton Nextcloud répond${version ? ` (version ${version})` : ''}`,
        detail: `Corbeille : ${corbeille ? 'active' : 'non détectée'} · Versions : ${versions ? 'actives' : 'non détectées'}${corbeille || versions ? '' : '. Une suppression ou un remplacement serait définitif.'}`,
        ms: Math.round(performance.now() - debut),
        code: 'CAR-300'
      }
    } catch (e) {
      const brute = versErreur(e)
      const { titre, detail } = brute.code === 'injoignable' ? this.preciser(brute) : brute
      const code = codeNextcloud(brute.code)
      signalerCode(code, `Nextcloud : test échoué : ${titre}`, { delaiMs: 0 })
      return { ok: false, titre, detail, code }
    }
  }
}
