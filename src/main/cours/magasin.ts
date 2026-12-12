import { VERSION_CACHE_COURS, type CacheCours, type DonneesCours } from '../../shared/cours'
import type { ErreurAffichee } from '../../shared/connecteurs'
import { adressesConnues } from './analyse'
import { doitEffacerCache, resultatAcceptable, type JetonActualisation, type SituationGoogle } from './garde'
import type { ResultatRecuperation } from './recuperation'

/**
 * Magasin de Cours (sans Electron, testé) : cache en mémoire et sur le disque, actualisation dédoublonnée,
 * effacement à la déconnexion ou au changement de compte.
 *
 * Règles :
 * - déconnexion (`deconnecte`, `non_configure`) ou autre compte → cache mémoire, liste blanche et fichier effacés ;
 * - chaque effacement incrémente la génération : une actualisation commencée avant n'enregistre RIEN (ni mémoire,
 *   ni disque), et une écriture du disque encore en attente est abandonnée ;
 * - les opérations sur le disque (écriture, effacement) passent dans une file : un effacement passe toujours après
 *   une écriture déjà commencée, donc le fichier ne réapparaît jamais après une déconnexion.
 */

export const PERIME_MS = 2 * 60_000

export interface DependancesMagasin {
  situation(): SituationGoogle
  recuperer(precedent: { donnees: DonneesCours | null; couleurs: Record<string, number> }): Promise<ResultatRecuperation>
  lireDisque(): Promise<CacheCours | null>
  ecrireDisque(cache: CacheCours): Promise<void>
  effacerDisque(): Promise<void>
  /** Erreur lisible tirée d'une exception (ErreurGoogle…). */
  erreurAffichee(e: unknown): ErreurAffichee
  maintenant?: () => number
  journal?: { info(m: string): void; warn(m: string): void }
  /** Appelé quand l'état ou les données ont pu changer (le module diffuse au rendu). */
  changement?: () => void
}

const VIDE = (): ReturnType<typeof adressesConnues> => ({ drive: new Set(), dossiers: new Set(), liens: new Set() })

export class MagasinCours {
  private cache: CacheCours | null = null
  private connus = VIDE()
  private generation = 0
  private enCours: Promise<void> | null = null
  private disque: Promise<void> = Promise.resolve()
  erreur: ErreurAffichee | null = null
  avertissements: string[] = []

  constructor(private readonly d: DependancesMagasin) {}

  private maintenant(): number {
    return this.d.maintenant?.() ?? Date.now()
  }

  /** Opération du disque, exécutée après les précédentes (jamais en même temps). */
  private surDisque(op: () => Promise<void>): Promise<void> {
    this.disque = this.disque.then(op).catch((e: unknown) => this.d.journal?.warn(`Cours : fichier de cache (${String(e)})`))
    return this.disque
  }

  /** Attend la fin des opérations du disque en attente (tests, arrêt). */
  attendreDisque(): Promise<void> {
    return this.disque
  }

  /** Change à chaque effacement (déconnexion, autre compte) : ce qui a été servi avant n'est plus valable. */
  get generationCourante(): number {
    return this.generation
  }

  get actualisation(): boolean {
    return this.enCours !== null
  }

  get misAJour(): number | null {
    return this.donneesVisibles() && this.cache ? this.cache.misAJour : null
  }

  /** Données du compte connecté, ou null (pas de compte, autre compte). */
  donneesVisibles(): DonneesCours | null {
    if (!this.cache) return null
    const g = this.d.situation()
    if (g.phase === 'non_configure' || g.phase === 'deconnecte') return null
    if (this.cache.compte && g.compte && this.cache.compte !== g.compte) return null
    return this.cache.donnees
  }

  /** Fichier Drive ou adresse ouvrable depuis le rendu : présent dans les données visibles seulement. */
  driveConnu(id: string): boolean {
    return this.donneesVisibles() !== null && this.connus.drive.has(id)
  }

  /** Pièce jointe reconnue comme un dossier Drive. */
  dossierConnu(id: string): boolean {
    return this.donneesVisibles() !== null && this.connus.dossiers.has(id)
  }

  lienConnu(url: string): boolean {
    return this.donneesVisibles() !== null && this.connus.liens.has(url)
  }

  private remplacer(suivant: CacheCours | null): void {
    this.cache = suivant
    this.connus = suivant ? adressesConnues(suivant.donnees) : VIDE()
  }

  /** Efface tout (mémoire, liste blanche, fichier) et invalide les actualisations en cours. */
  effacer(raison: string): Promise<void> {
    this.generation++
    const avait = this.cache !== null
    this.remplacer(null)
    this.erreur = null
    this.avertissements = []
    if (avait) this.d.journal?.info(`Cours : cache effacé (${raison})`)
    return this.surDisque(() => this.d.effacerDisque())
  }

  /** Lecture du cache du disque au démarrage (ignoré s'il appartient à un autre compte ou sans compte). */
  async charger(): Promise<void> {
    const generation = this.generation
    const lu = await this.d.lireDisque()
    if (!lu || this.cache || generation !== this.generation) return
    if (doitEffacerCache(this.d.situation(), lu.compte)) {
      await this.effacer('compte déconnecté ou différent')
      return
    }
    this.remplacer(lu)
    this.d.changement?.()
  }

  /**
   * Changement de l'état Google. Renvoie true s'il faut lancer une actualisation (connexion, nouveau compte).
   * `avant` : situation précédente.
   */
  surGoogle(avant: SituationGoogle, g: SituationGoogle): boolean {
    if (g.phase !== 'connecte') this.erreur = null
    if (doitEffacerCache(g, this.cache?.compte ?? null) || (g.compte !== null && avant.compte !== null && g.compte !== avant.compte)) {
      void this.effacer(g.phase === 'connecte' || g.phase === 'erreur' ? 'changement de compte' : 'déconnexion')
    }
    this.d.changement?.()
    return g.phase === 'connecte' && (avant.phase !== 'connecte' || g.compte !== avant.compte)
  }

  actualiser(force: boolean): Promise<void> {
    if (this.enCours) return this.enCours
    const g = this.d.situation()
    if (g.phase !== 'connecte') return Promise.resolve()
    if (!force && this.cache && this.donneesVisibles() && this.maintenant() - this.cache.misAJour < PERIME_MS) return Promise.resolve()

    const jeton: JetonActualisation = { generation: this.generation, compte: g.compte }
    const precedent = this.cache && (!this.cache.compte || !g.compte || this.cache.compte === g.compte) ? this.cache : null

    this.enCours = (async () => {
      const debut = this.maintenant()
      try {
        const r = await this.d.recuperer({ donnees: precedent?.donnees ?? null, couleurs: precedent?.couleurs ?? {} })
        if (!resultatAcceptable(jeton, this.generation, this.d.situation())) {
          this.d.journal?.info('Cours : actualisation abandonnée (Google déconnecté ou compte changé entre-temps)')
          return
        }
        // Données identiques : même objet (le rendu ne reçoit rien de neuf).
        const identiques = precedent !== null && JSON.stringify(precedent.donnees) === JSON.stringify(r.donnees)
        const suivant: CacheCours = {
          version: VERSION_CACHE_COURS,
          compte: jeton.compte,
          misAJour: this.maintenant(),
          donnees: identiques && precedent ? precedent.donnees : r.donnees,
          couleurs: r.couleurs
        }
        this.remplacer(suivant)
        this.erreur = null
        this.avertissements = r.avertissements
        const d = r.donnees
        this.d.journal?.info(
          `Cours : actualisé en ${Math.round(this.maintenant() - debut)} ms (${d.matieres.length} classes, ` +
            `${d.devoirs.length} devoirs, ${d.supports.length} supports` +
            `${r.avertissements.length ? `, ${r.avertissements.length} avertissement(s)` : ''})`
        )
        for (const a of r.avertissements) this.d.journal?.warn(`Cours : ${a}`)
        void this.surDisque(async () => {
          // Effacement survenu depuis : ne rien écrire.
          if (jeton.generation !== this.generation) return
          await this.d.ecrireDisque(suivant)
        })
      } catch (e) {
        if (jeton.generation !== this.generation) return
        this.erreur = this.d.erreurAffichee(e)
        this.d.journal?.warn(`Cours : actualisation impossible (${this.erreur.titre})`)
      }
    })().finally(() => {
      this.enCours = null
      this.d.changement?.()
    })
    this.d.changement?.()
    return this.enCours
  }
}
