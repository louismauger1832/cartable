import { INSTANTANE_VIDE, bornerFrequence, type InstantaneServeur } from '../../shared/serveur'
import type { ResultatRequete } from './client'
import { ETAT_INITIAL, decisionNotification, reduire, type EtatCalcul, type EtatNotifiable, type Evenement, type Notif } from './etat'

/**
 * Boucle de surveillance (sans Electron : les dépendances sont injectées, testée par moniteur.test.ts).
 * Une vérification toutes les `frequenceS` secondes, ou à la demande ; une seule à la fois.
 */

export interface ConfigMoniteur {
  adresse: string
  jeton: string | null
  frequenceS: number
}

export interface DependancesMoniteur {
  lireConfig(): ConfigMoniteur
  surTailnet(): boolean
  interroger(adresse: string, jeton: string): Promise<ResultatRequete>
  publier(instantane: InstantaneServeur): void
  notifier(notif: Notif): void
  maintenant?(): Date
}

export interface Moniteur {
  demarrer(delaiInitialMs?: number): void
  arreter(): void
  /** Vérifie tout de suite (ou rejoint la vérification en cours) et replanifie la suivante. */
  verifier(): Promise<InstantaneServeur>
  /** Fréquence changée : replanifie la prochaine vérification, sans requête supplémentaire. */
  replanifier(): void
  /** Configuration changée : on oublie l'état précédent (sans notifier) et on vérifie tout de suite. */
  reconfigurer(): Promise<InstantaneServeur>
  instantane(): InstantaneServeur
}

export function creerMoniteur(deps: DependancesMoniteur): Moniteur {
  const maintenant = deps.maintenant ?? (() => new Date())
  let calcul: EtatCalcul = ETAT_INITIAL
  let dernierNotifiable: EtatNotifiable | null = null
  const configInitiale = deps.lireConfig()
  let courant: InstantaneServeur = {
    ...INSTANTANE_VIDE,
    etat: configInitiale.adresse && configInitiale.jeton ? 'attente' : 'inconnu',
    frequenceS: bornerFrequence(configInitiale.frequenceS)
  }
  let minuterie: ReturnType<typeof setTimeout> | undefined
  let actif = false
  let generation = 0
  let enCours: { generation: number; promesse: Promise<InstantaneServeur> } | null = null

  const publier = (suivant: InstantaneServeur): void => {
    courant = suivant
    deps.publier(courant)
  }

  const planifier = (delaiMs: number): void => {
    clearTimeout(minuterie)
    if (!actif) return
    minuterie = setTimeout(() => void verifier(), delaiMs)
    minuterie.unref?.()
  }

  async function executer(gen: number): Promise<InstantaneServeur> {
    const config = deps.lireConfig()
    const frequenceS = bornerFrequence(config.frequenceS)
    let evenement: Evenement
    let resultat: ResultatRequete | null = null

    if (!config.adresse || !config.jeton) {
      evenement = { type: 'non_configure' }
    } else if (!deps.surTailnet()) {
      evenement = { type: 'hors_reseau' }
    } else {
      publier({ ...courant, enCours: true, frequenceS })
      resultat = await deps.interroger(config.adresse, config.jeton)
      if (gen !== generation) return courant // configuration changée pendant la requête : résultat ignoré
      evenement =
        resultat.type === 'succes'
          ? { type: 'succes', donnees: resultat.donnees }
          : resultat.type === 'refus'
            ? { type: 'refus' }
            : { type: 'echec' }
    }

    calcul = reduire(calcul, evenement)
    const heure = maintenant().toISOString()
    const suivant: InstantaneServeur = {
      ...courant,
      etat: calcul.etat,
      echecs: calcul.echecs,
      enCours: false,
      frequenceS,
      derniereVerification: evenement.type === 'non_configure' ? courant.derniereVerification : heure
    }
    if (evenement.type === 'non_configure') {
      suivant.donnees = null
      suivant.erreur = null
      suivant.erreurSansReponse = false
      suivant.derniereReponse = null
      suivant.dureeRequeteMs = null
      suivant.codeErreur = null
      suivant.avertissements = []
    } else if (evenement.type === 'hors_reseau') {
      suivant.erreur = 'ce PC n’est pas sur Tailscale'
      suivant.erreurSansReponse = false
      suivant.codeErreur = 'CAR-131'
    } else if (resultat?.type === 'succes') {
      suivant.donnees = resultat.donnees
      suivant.derniereReponse = heure
      suivant.dureeRequeteMs = resultat.ms
      suivant.erreur = null
      suivant.erreurSansReponse = false
      suivant.codeErreur = null
      suivant.avertissements = resultat.ignores
    } else if (resultat?.type === 'refus') {
      suivant.erreur = `jeton refusé (HTTP ${resultat.code})`
      suivant.erreurSansReponse = false
      suivant.codeErreur = 'CAR-130'
    } else if (resultat?.type === 'echec') {
      suivant.erreur = resultat.message
      suivant.erreurSansReponse = resultat.sansReponse
      suivant.codeErreur = resultat.codeErreur
    }

    const decision = decisionNotification(dernierNotifiable, calcul.etat, {
      problemes: suivant.donnees?.problemes ?? [],
      echecs: calcul.echecs,
      erreur: suivant.erreur,
      sansReponse: suivant.erreurSansReponse
    })
    dernierNotifiable = decision.dernier
    publier(suivant)
    if (decision.notif) deps.notifier(decision.notif)
    // Fréquence relue à la fin : un réglage changé pendant la requête s'applique dès la prochaine échéance.
    const frequenceFin = bornerFrequence(deps.lireConfig().frequenceS)
    if (frequenceFin !== courant.frequenceS) publier({ ...courant, frequenceS: frequenceFin })
    planifier(frequenceFin * 1000)
    return courant
  }

  function verifier(): Promise<InstantaneServeur> {
    if (enCours && enCours.generation === generation) return enCours.promesse
    clearTimeout(minuterie)
    const gen = generation
    const promesse = executer(gen)
      .catch(() => {
        // Filet de sécurité : la boucle ne doit jamais s'arrêter.
        planifier(bornerFrequence(deps.lireConfig().frequenceS) * 1000)
        return courant
      })
      .finally(() => {
        if (enCours?.promesse === promesse) enCours = null
      })
    enCours = { generation: gen, promesse }
    return promesse
  }

  return {
    demarrer(delaiInitialMs = 0) {
      if (actif) return
      actif = true
      planifier(delaiInitialMs)
    },
    arreter() {
      actif = false
      clearTimeout(minuterie)
    },
    verifier,
    replanifier() {
      const frequenceS = bornerFrequence(deps.lireConfig().frequenceS)
      if (frequenceS !== courant.frequenceS) publier({ ...courant, frequenceS })
      // Requête en cours : sa fin planifiera avec la nouvelle fréquence.
      if (!enCours) planifier(frequenceS * 1000)
    },
    reconfigurer() {
      generation++
      calcul = ETAT_INITIAL
      dernierNotifiable = null
      const config = deps.lireConfig()
      publier({
        ...INSTANTANE_VIDE,
        etat: config.adresse && config.jeton ? 'attente' : 'inconnu',
        frequenceS: bornerFrequence(config.frequenceS)
      })
      return verifier()
    },
    instantane: () => courant
  }
}
