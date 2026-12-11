import { ECHECS_AVANT_HORS_TENSION, phraseEchecs, type EtatEncart, type ReponseCartable } from '../../shared/serveur'

/**
 * Calcul de l'état de l'encart (logique pure, testée par etat.test.ts).
 * Rouge (`hors_tension`) seulement après 3 échecs consécutifs ; 401/403 = `jeton_refuse` (jamais rouge) ;
 * `hors_reseau` = vérification locale, sans interroger le serveur.
 */

export interface EtatCalcul {
  etat: EtatEncart
  echecs: number
}

export type Evenement =
  | { type: 'non_configure' }
  | { type: 'hors_reseau' }
  | { type: 'succes'; donnees: Pick<ReponseCartable, 'etat'> }
  | { type: 'refus' }
  | { type: 'echec' }

export const ETAT_INITIAL: EtatCalcul = { etat: 'inconnu', echecs: 0 }

/** États qu'un échec isolé (1 ou 2) laisse affichés tels quels. */
const ETATS_CONSERVES: readonly EtatEncart[] = ['ok', 'alerte', 'jeton_refuse', 'hors_tension']

export function reduire(precedent: EtatCalcul, evenement: Evenement): EtatCalcul {
  switch (evenement.type) {
    case 'non_configure':
      return { etat: 'inconnu', echecs: 0 }
    case 'hors_reseau':
      // Le compteur repart de zéro : au retour sur le tailnet, il faudra 3 nouveaux échecs pour passer au rouge.
      return { etat: 'hors_reseau', echecs: 0 }
    case 'succes':
      return { etat: evenement.donnees.etat, echecs: 0 }
    case 'refus':
      return { etat: 'jeton_refuse', echecs: 0 }
    case 'echec': {
      const echecs = precedent.echecs + 1
      if (echecs >= ECHECS_AVANT_HORS_TENSION) return { etat: 'hors_tension', echecs }
      return { etat: ETATS_CONSERVES.includes(precedent.etat) ? precedent.etat : 'attente', echecs }
    }
  }
}

/** États qui donnent lieu à une notification Windows quand on y entre (orange, rouge, Tailscale coupé, vert). */
export type EtatNotifiable = 'ok' | 'alerte' | 'hors_tension' | 'hors_reseau'

export function estNotifiable(etat: EtatEncart): etat is EtatNotifiable {
  return etat === 'ok' || etat === 'alerte' || etat === 'hors_tension' || etat === 'hors_reseau'
}

export interface Notif {
  titre: string
  corps: string
}

/** Contexte du texte : problèmes signalés (orange) et dernière cause d'échec (rouge). */
export interface ContexteNotif {
  problemes?: readonly string[]
  echecs?: number
  /** Cause du dernier échec, en minuscule (« réponse HTTP 500 », « délai de 5 s dépassé »…). */
  erreur?: string | null
  /** Vrai si le dernier échec est une vraie absence de réponse. */
  sansReponse?: boolean
}

/**
 * Décide s'il faut notifier. `dernier` = dernier état notifiable vu (null au démarrage : le premier état
 * ne notifie pas). Renvoie le nouveau « dernier » et la notification éventuelle.
 * `inconnu`, `attente` et `jeton_refuse` ne notifient pas et ne changent pas la référence.
 */
export function decisionNotification(
  dernier: EtatNotifiable | null,
  nouveau: EtatEncart,
  contexte: ContexteNotif = {}
): { dernier: EtatNotifiable | null; notif: Notif | null } {
  if (!estNotifiable(nouveau)) return { dernier, notif: null }
  if (dernier === null || dernier === nouveau) return { dernier: nouveau, notif: null }
  return { dernier: nouveau, notif: texteNotification(nouveau, contexte) }
}

export function texteNotification(etat: EtatNotifiable, contexte: ContexteNotif = {}): Notif {
  const problemes = contexte.problemes ?? []
  switch (etat) {
    case 'ok':
      return { titre: 'Serveur : retour au vert', corps: 'Tout fonctionne à nouveau.' }
    case 'alerte': {
      const premier = problemes[0]
      const reste = problemes.length > 1 ? ` (+${problemes.length - 1})` : ''
      return { titre: 'Serveur : un problème à voir', corps: premier ? `${premier}${reste}` : 'Le serveur signale une alerte.' }
    }
    case 'hors_tension': {
      // La vraie cause des échecs : « ne répond plus » seulement s'il n'y a vraiment eu aucune réponse.
      const essais = phraseEchecs(contexte.echecs ?? ECHECS_AVANT_HORS_TENSION, contexte.erreur ?? null)
      if (contexte.sansReponse === false) return { titre: 'Serveur : réponses en échec', corps: `${essais}.` }
      return { titre: 'Serveur : hors tension', corps: `Le serveur ne répond plus (${essais}).` }
    }
    case 'hors_reseau':
      return { titre: 'Tailscale coupé', corps: 'Ce PC n’est plus sur le tailnet : le serveur n’est pas en cause.' }
  }
}
