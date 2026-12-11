import type { EtatGoogle, ErreurAffichee } from '../../../shared/connecteurs'
import { ErreurGoogle, versErreurGoogle } from './erreurs'
import { validerFichierClient } from './client'
import {
  construireUrlConsentement,
  defiS256,
  echangerCode,
  genererState,
  genererVerifieur,
  porteesManquantes,
  renouvelerJeton,
  revoquerJeton,
  type Recuperateur
} from './oauth'
import { ouvrirRedirection, type AttenteRedirection } from './redirection'
import type { StockageGoogle } from './stockage'

/**
 * Session Google du processus principal (testée avec un faux réseau et un stockage simulé) : connexion OAuth
 * (navigateur + redirection locale), jeton d'accès en mémoire renouvelé automatiquement (une seule requête même si
 * plusieurs modules le demandent en même temps), déconnexion avec révocation, état et événement de changement.
 */

/** Le jeton d'accès est renouvelé s'il expire dans moins de 60 s. */
export const MARGE_EXPIRATION_MS = 60_000

export interface Journal {
  info(message: string): void
  warn(message: string): void
}

export interface DependancesSession {
  stockage: StockageGoogle
  recuperer: Recuperateur
  ouvrirNavigateur(url: string): Promise<void>
  maintenant?: () => number
  journal?: Journal
  /** Délai d'attente du retour du navigateur (5 min par défaut). */
  delaiConnexionMs?: number
}

export class SessionGoogle {
  private readonly d: DependancesSession
  private readonly maintenant: () => number
  private readonly journal: Journal
  private jetonAcces: { valeur: string; expireA: number } | null = null
  private renouvellement: Promise<string> | null = null
  private attente: AttenteRedirection | null = null
  private erreur: ErreurAffichee | null = null
  /** Incrémenté à chaque connexion / déconnexion : un renouvellement commencé avant est ignoré. */
  private generation = 0
  private readonly auditeurs = new Set<(etat: EtatGoogle) => void>()

  constructor(d: DependancesSession) {
    this.d = d
    this.maintenant = d.maintenant ?? Date.now
    this.journal = d.journal ?? { info: () => undefined, warn: () => undefined }
  }

  // ---------- État ----------

  etat(): EtatGoogle {
    const s = this.d.stockage
    const client = s.lireClient()
    const chiffrementDisponible = s.chiffrementDisponible()
    const base = { projet: client?.projet ?? null, chiffrementDisponible }
    if (!client) return { ...base, phase: 'non_configure', compte: null, erreur: this.erreur, porteesManquantes: [] }
    if (this.attente) return { ...base, phase: 'connexion', compte: s.dernierCompte(), erreur: null, porteesManquantes: [] }
    const connexion = s.lireConnexion()
    if (connexion) {
      return {
        ...base,
        phase: 'connecte',
        compte: connexion.compte,
        // Une erreur passagère (réseau) n'enlève pas la connexion : elle est seulement signalée.
        erreur: this.erreur,
        porteesManquantes: connexion.portees.length ? porteesManquantes(connexion.portees) : []
      }
    }
    return { ...base, phase: this.erreur ? 'erreur' : 'deconnecte', compte: s.dernierCompte(), erreur: this.erreur, porteesManquantes: [] }
  }

  surChangement(rappel: (etat: EtatGoogle) => void): () => void {
    this.auditeurs.add(rappel)
    return () => {
      this.auditeurs.delete(rappel)
    }
  }

  private emettre(): void {
    const etat = this.etat()
    for (const a of this.auditeurs) {
      try {
        a(etat)
      } catch {
        // Un auditeur défaillant ne doit pas empêcher les autres d'être prévenus.
      }
    }
  }

  private poserErreur(e: ErreurAffichee | null): void {
    this.erreur = e
    this.emettre()
  }

  // ---------- Fichier client ----------

  /** Valide et enregistre le fichier client. Un client différent du précédent efface la connexion (jetons liés au client). */
  async importerClient(texte: string): Promise<void> {
    const r = validerFichierClient(texte)
    if (!r.ok) throw new ErreurGoogle('client_invalide', { titre: r.message, detail: undefined })
    const ancien = this.d.stockage.lireClient()
    if (ancien && ancien.clientId !== r.client.clientId) await this.deconnecter()
    this.d.stockage.ecrireClient(r.client)
    this.journal.info(`Google : fichier client importé (projet ${r.client.projet ?? 'inconnu'})`)
    this.poserErreur(null)
  }

  async oublierClient(): Promise<void> {
    await this.deconnecter()
    this.d.stockage.effacerClient()
    this.journal.info('Google : fichier client effacé')
    this.poserErreur(null)
  }

  // ---------- Connexion ----------

  /** Ouvre la page de consentement dans le navigateur et attend le retour. Lève une ErreurGoogle en cas d'échec. */
  async connecter(): Promise<void> {
    const s = this.d.stockage
    const client = s.lireClient()
    if (!client) throw new ErreurGoogle('non_configure')
    if (!s.chiffrementDisponible()) {
      const e = new ErreurGoogle('chiffrement')
      this.poserErreur(e.affichee())
      throw e
    }
    this.attente?.annuler()

    const verifieur = genererVerifieur()
    const state = genererState()
    const attente = await ouvrirRedirection({ state, delaiMs: this.d.delaiConnexionMs })
    this.attente = attente
    this.erreur = null
    this.emettre()
    this.journal.info('Google : connexion lancée dans le navigateur')

    try {
      const url = construireUrlConsentement({
        clientId: client.clientId,
        redirectUri: attente.redirectUri,
        state,
        defi: defiS256(verifieur),
        indiceCompte: s.dernierCompte()
      })
      try {
        await this.d.ouvrirNavigateur(url)
      } catch {
        throw new ErreurGoogle('inconnue', { titre: 'Impossible d’ouvrir le navigateur', detail: 'Vérifie ton navigateur par défaut dans Windows.' })
      }
      const retour = await attente.resultat
      try {
        const rep = await echangerCode({
          client,
          code: retour.code,
          verifieur,
          redirectUri: attente.redirectUri,
          recuperer: this.d.recuperer,
          maintenant: this.maintenant()
        })
        if (!rep.jetonRafraichissement) {
          throw new ErreurGoogle('echange', { detail: 'Google n’a pas fourni de jeton durable. Déconnecte Cartable de ton compte Google puis recommence.' })
        }
        s.ecrireConnexion({ jetonRafraichissement: rep.jetonRafraichissement, compte: rep.compte, portees: rep.portees })
        this.generation++
        this.jetonAcces = { valeur: rep.jetonAcces, expireA: rep.expireA }
        this.erreur = null
        retour.terminer(true)
        this.journal.info('Google : connecté')
      } catch (e) {
        retour.terminer(false, versErreurGoogle(e).titre)
        throw e
      }
    } catch (e) {
      const err = versErreurGoogle(e)
      // Une connexion remplacée par une nouvelle n'écrase pas l'état de la nouvelle.
      if (this.attente === attente) this.erreur = err.code === 'annule' ? null : err.affichee()
      this.journal.warn(`Google : connexion échouée (${err.message})`)
      throw err
    } finally {
      attente.annuler()
      if (this.attente === attente) this.attente = null
      this.emettre()
    }
  }

  annuler(): void {
    this.attente?.annuler()
  }

  /** Efface la connexion localement puis révoque le jeton chez Google. Renvoie false si la révocation n'a pas abouti. */
  async deconnecter(): Promise<boolean> {
    this.generation++
    this.attente?.annuler()
    const connexion = this.d.stockage.lireConnexion()
    this.jetonAcces = null
    this.d.stockage.effacerConnexion(false)
    this.erreur = null
    this.emettre()
    if (!connexion) return true
    const ok = await revoquerJeton(this.d.recuperer, connexion.jetonRafraichissement)
    this.journal.info(`Google : déconnecté${ok ? '' : ' (révocation chez Google impossible, jeton effacé quand même)'}`)
    return ok
  }

  // ---------- Jeton d'accès ----------

  /** Jeton d'accès valide (renouvelé si besoin, ou si `forcer`). Lève une ErreurGoogle typée sinon. */
  obtenirJeton(forcer = false): Promise<string> {
    const j = this.jetonAcces
    if (!forcer && j && j.expireA - MARGE_EXPIRATION_MS > this.maintenant()) return Promise.resolve(j.valeur)
    if (this.renouvellement) return this.renouvellement
    const client = this.d.stockage.lireClient()
    if (!client) return Promise.reject(new ErreurGoogle('non_configure'))
    const connexion = this.d.stockage.lireConnexion()
    if (!connexion) return Promise.reject(new ErreurGoogle(this.erreur?.code === 'reconnexion' ? 'reconnexion' : 'non_connecte'))

    const generation = this.generation
    const promesse = (async (): Promise<string> => {
      try {
        const rep = await renouvelerJeton({
          client,
          jetonRafraichissement: connexion.jetonRafraichissement,
          recuperer: this.d.recuperer,
          maintenant: this.maintenant()
        })
        if (generation !== this.generation) throw new ErreurGoogle('non_connecte')
        this.jetonAcces = { valeur: rep.jetonAcces, expireA: rep.expireA }
        const nouveau = rep.jetonRafraichissement && rep.jetonRafraichissement !== connexion.jetonRafraichissement
        const portees = rep.portees.length ? rep.portees : connexion.portees
        if (nouveau || portees.join(' ') !== connexion.portees.join(' ')) {
          this.d.stockage.ecrireConnexion({
            jetonRafraichissement: rep.jetonRafraichissement ?? connexion.jetonRafraichissement,
            compte: connexion.compte,
            portees
          })
        }
        if (this.erreur) this.poserErreur(null)
        return rep.jetonAcces
      } catch (e) {
        const err = versErreurGoogle(e)
        if (generation === this.generation) {
          if (err.code === 'reconnexion' || err.code === 'client_invalide') {
            // Jeton mort (7 jours en mode test, révoqué, client supprimé) : effacé, l'adresse est gardée.
            this.d.stockage.effacerConnexion(true)
            this.jetonAcces = null
            this.journal.warn(`Google : jeton de rafraîchissement refusé (${err.message}) : reconnexion nécessaire`)
            this.poserErreur(new ErreurGoogle('reconnexion').affichee())
            throw new ErreurGoogle('reconnexion', { raison: err.raison })
          }
          this.poserErreur(err.affichee())
        }
        throw err
      }
    })().finally(() => {
      if (this.renouvellement === promesse) this.renouvellement = null
    })
    this.renouvellement = promesse
    return promesse
  }

  /** Vérification au démarrage : renouvelle le jeton pour savoir tout de suite s'il faut se reconnecter. */
  async verifier(): Promise<void> {
    if (!this.d.stockage.lireConnexion()) return
    try {
      await this.obtenirJeton(true)
    } catch {
      // L'erreur est déjà dans l'état (et le journal) : rien d'autre à faire.
    }
  }
}
