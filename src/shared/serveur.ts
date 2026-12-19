/**
 * Encart serveur (jalon J2) : types du contrat `GET /v2/cartable` (version 1), état de l'encart, canaux IPC et
 * mise en forme partagée par le principal et le rendu. Périmètre du travailleur J2.
 * Contrat figé le 10/12/2026 : voir jalons/J2/depart.md (local, hors dépôt).
 * Aucune adresse, aucun port ni aucun jeton ici : tout est saisi dans les Paramètres.
 */

// ---------- Contrat GET /v2/cartable (version 1) ----------

/** Pastilles de Monitoring. Les cas « annoncés » (modif, relance, gardien, eteint) restent verts. */
export type Pastille = 'normal' | 'modif' | 'relance' | 'gardien' | 'eteint' | (string & {})

export const PASTILLES_ANNONCEES: readonly string[] = ['modif', 'relance', 'gardien', 'eteint']

export interface MaintienBatterie {
  mode: string | null
  bas: number | null
  haut: number | null
  phase: string | null
}

export interface BatterieServeur {
  pourcent: number | null
  secteur: boolean | null
  etat: string | null
  energie_wh: number | null
  energie_pleine_wh: number | null
  puissance_w: number | null
  maintien: MaintienBatterie | null
}

export interface ServiceServeur {
  nom: string
  /** null : valeur illisible dans la réponse (affiché « inconnu », J5c). */
  actif: boolean | null
  etat_brut: string | null
}

export interface SiteServeur {
  id: string
  nom: string
  url: string
  code: number | null
  ms: number | null
  /** null : valeur illisible dans la réponse (affiché « inconnu », J5c). */
  ok: boolean | null
  /** `inconnue` si la pastille reçue n'est pas du texte (J5c). */
  pastille: Pastille
  /** Code d'erreur envoyé par le relais pour ce site (ex. `SRV-101`), affiché tel quel. Facultatif. */
  code_erreur?: string
}

export interface SystemeServeur {
  cpu: number | null
  ram: number | null
  disque: number | null
  uptime_s: number | null
  temperature_c: number | null
  conso_w: number | null
}

/** Corps 200 de `GET /v2/cartable`. Une sonde en échec donne `null` sur son champ. */
export interface ReponseCartable {
  version: 1
  horodatage: string
  duree_mesure_ms: number | null
  etat: 'ok' | 'alerte'
  problemes: string[]
  batterie: BatterieServeur | null
  services: ServiceServeur[] | null
  sites: SiteServeur[] | null
  systeme: SystemeServeur | null
  /** Code d'erreur global envoyé par le relais (ex. `SRV-101`), affiché tel quel. Facultatif. */
  code_erreur?: string
}

// ---------- État de l'encart ----------

/**
 * - `inconnu` : pas encore configuré (adresse ou jeton manquant) ;
 * - `attente` : configuré, première réponse pas encore reçue ;
 * - `ok` / `alerte` : dernier état renvoyé par le serveur ;
 * - `hors_tension` : 3 échecs consécutifs (pas de réponse, délai dépassé, réponse invalide) ;
 * - `hors_reseau` : ce PC n'a aucune adresse Tailscale (vérifié localement, sans interroger le serveur) ;
 * - `jeton_refuse` : 401 / 403 (pas rouge : le serveur répond).
 */
export type EtatEncart = 'inconnu' | 'attente' | 'ok' | 'alerte' | 'hors_tension' | 'hors_reseau' | 'jeton_refuse'

/** Instantané envoyé au rendu à chaque changement. Ne contient jamais le jeton. */
export interface InstantaneServeur {
  etat: EtatEncart
  /** Échecs consécutifs (remis à 0 à chaque réponse). */
  echecs: number
  /** Une interrogation est en cours. */
  enCours: boolean
  /** Heure ISO de la dernière vérification terminée (réussie ou non). */
  derniereVerification: string | null
  /** Heure ISO de la dernière réponse valide reçue. */
  derniereReponse: string | null
  /** Durée de la dernière requête réussie (ms, côté Cartable). */
  dureeRequeteMs: number | null
  /** Dernières données valides (gardées pendant les échecs pour le panneau). */
  donnees: ReponseCartable | null
  /** Cause lisible du dernier échec, en minuscule (« délai de 5 s dépassé », « réponse HTTP 500 »…), null après une réussite. */
  erreur: string | null
  /** Le dernier échec est une vraie absence de réponse (délai, connexion refusée…), pas une réponse inutilisable. */
  erreurSansReponse: boolean
  /** Code stable (`CAR-1xx`) de la cause du dernier échec, null après une réussite (J5c). */
  codeErreur: string | null
  /** Parties secondaires de la dernière réponse ignorées ou corrigées (chemins lisibles), vide si tout était bon. */
  avertissements: string[]
  frequenceS: number
}

export const INSTANTANE_VIDE: InstantaneServeur = {
  etat: 'inconnu',
  echecs: 0,
  enCours: false,
  derniereVerification: null,
  derniereReponse: null,
  dureeRequeteMs: null,
  donnees: null,
  erreur: null,
  erreurSansReponse: false,
  codeErreur: null,
  avertissements: [],
  frequenceS: 30
}

/** Configuration visible par le rendu : le jeton n'en sort jamais, seulement s'il est enregistré. */
export interface ConfigServeur {
  adresse: string
  jetonEnregistre: boolean
  frequenceS: number
  /** safeStorage disponible (sinon le jeton ne peut pas être enregistré). */
  chiffrementDisponible: boolean
}

export interface ResultatTest {
  ok: boolean
  titre: string
  detail?: string
  ms?: number
  /** Code stable du résultat (`CAR-1xx`), J5c. */
  code?: string
}

/** Réponse des commandes d'enregistrement : la config à jour, ou un message d'erreur lisible. */
export type ResultatConfig = { ok: true; config: ConfigServeur } | { ok: false; message: string; code?: string; config: ConfigServeur }

// ---------- Réglages : bornes ----------

export const FREQUENCE_DEFAUT_S = 30
export const FREQUENCE_MIN_S = 10
export const FREQUENCE_MAX_S = 300
export const DELAI_REQUETE_MS = 5000
export const ECHECS_AVANT_HORS_TENSION = 3

export function bornerFrequence(valeur: unknown): number {
  const n = typeof valeur === 'number' ? valeur : Number(valeur)
  if (!Number.isFinite(n)) return FREQUENCE_DEFAUT_S
  return Math.min(FREQUENCE_MAX_S, Math.max(FREQUENCE_MIN_S, Math.round(n)))
}

// ---------- Canaux IPC ----------

export const CANAUX_SERVEUR = {
  instantane: 'serveur:instantane',
  changement: 'serveur:changement',
  actualiser: 'serveur:actualiser',
  ouvrirPanneau: 'serveur:ouvrir-panneau',
  config: 'serveur:config',
  enregistrerAdresse: 'serveur:enregistrer-adresse',
  enregistrerJeton: 'serveur:enregistrer-jeton',
  effacerJeton: 'serveur:effacer-jeton',
  enregistrerFrequence: 'serveur:enregistrer-frequence',
  tester: 'serveur:tester'
} as const

/** Partie « serveur » de `window.cartable`. */
export interface ApiServeur {
  instantane(): Promise<InstantaneServeur | null>
  actualiser(): Promise<InstantaneServeur | null>
  surChangement(rappel: (instantane: InstantaneServeur) => void): () => void
  /** Le principal demande l'ouverture du panneau (clic sur une notification). */
  surOuvrirPanneau(rappel: () => void): () => void
  config(): Promise<ConfigServeur | null>
  enregistrerAdresse(adresse: string): Promise<ResultatConfig | null>
  enregistrerJeton(jeton: string): Promise<ResultatConfig | null>
  effacerJeton(): Promise<ResultatConfig | null>
  enregistrerFrequence(secondes: number): Promise<ResultatConfig | null>
  /** Teste l'adresse donnée (ou celle enregistrée) avec le jeton enregistré. */
  tester(adresse?: string): Promise<ResultatTest | null>
}

// ---------- Mise en forme (partagée, testée) ----------

/** Durée de fonctionnement lisible : « 1 j 7 h », « 3 h 12 min », « 4 min », « 12 s ». */
export function formaterUptime(secondes: number | null | undefined): string {
  if (secondes == null || !Number.isFinite(secondes) || secondes < 0) return '—'
  const s = Math.floor(secondes)
  const j = Math.floor(s / 86400)
  const h = Math.floor((s % 86400) / 3600)
  const min = Math.floor((s % 3600) / 60)
  if (j > 0) return h > 0 ? `${j} j ${h} h` : `${j} j`
  if (h > 0) return min > 0 ? `${h} h ${min} min` : `${h} h`
  if (min > 0) return `${min} min`
  return `${s} s`
}

/** Nombre à la française, à 1 décimale au plus (« 12,5 », « 87 »). */
export function formaterNombre(valeur: number, decimales = 1): string {
  const facteur = 10 ** decimales
  const arrondi = Math.round(valeur * facteur) / facteur
  return arrondi.toLocaleString('fr-FR', { maximumFractionDigits: decimales, useGrouping: false }).replace('.', ',')
}

/** Pourcentage lisible (« 12,5 % »), tiret si la sonde a échoué. */
export function formaterPourcent(valeur: number | null | undefined): string {
  if (valeur == null || !Number.isFinite(valeur)) return '—'
  return `${formaterNombre(valeur)} %`
}

/** Valeur avec unité (« 2,7 W », « 39 °C »), tiret si absente. */
export function formaterUnite(valeur: number | null | undefined, unite: string, decimales = 1): string {
  if (valeur == null || !Number.isFinite(valeur)) return '—'
  return `${formaterNombre(valeur, decimales)} ${unite}`
}

/** Temps de réponse (« 279 ms », « 1,2 s »). */
export function formaterMs(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms) || ms < 0) return '—'
  if (ms < 1000) return `${Math.round(ms)} ms`
  return `${formaterNombre(ms / 1000)} s`
}

/** Heure locale « 14:03:12 » d'un horodatage ISO. */
export function formaterHeure(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

/** Bornes d'une jauge (0–100), pour la largeur en `scaleX`. */
export function fractionJauge(valeur: number | null | undefined): number {
  if (valeur == null || !Number.isFinite(valeur)) return 0
  return Math.min(1, Math.max(0, valeur / 100))
}

/** Site dans un cas annoncé (travaux, relance par un gardien, éteint par Louis) : affiché à part, jamais en alerte. */
export function estSiteAnnonce(site: Pick<SiteServeur, 'pastille'>): boolean {
  return PASTILLES_ANNONCEES.includes(site.pastille)
}

const LIBELLES_PASTILLE: Record<string, string> = {
  normal: 'Normal',
  modif: 'Travaux en cours',
  relance: 'Relancé',
  gardien: 'Relancé par un gardien',
  eteint: 'Éteint par Louis',
  inconnue: 'Pastille inconnue'
}

export function libellePastille(pastille: string): string {
  return LIBELLES_PASTILLE[pastille] ?? pastille
}

/** Ton d'un site dans le panneau : `annonce` (gris bleuté), `ok` (vert), `panne` (orange), `inconnu` (gris : `ok` illisible). */
export function tonSite(site: Pick<SiteServeur, 'ok' | 'pastille'>): 'ok' | 'panne' | 'annonce' | 'inconnu' {
  if (estSiteAnnonce(site)) return 'annonce'
  if (site.ok === null) return 'inconnu'
  return site.ok ? 'ok' : 'panne'
}

const LIBELLES_ETAT_BATTERIE: Record<string, string> = {
  branchee: 'Branchée',
  decharge: 'Se décharge',
  charge: 'En charge',
  pleine: 'Pleine',
  maintien: 'Maintien',
  inconnu: 'Inconnu'
}

export function libelleEtatBatterie(etat: string | null | undefined): string {
  if (!etat) return '—'
  return LIBELLES_ETAT_BATTERIE[etat] ?? etat
}

/** Libellé court de l'encart (titre + détail) pour un état. */
export function libelleEncart(
  instantane: Pick<InstantaneServeur, 'etat' | 'donnees'> & Partial<Pick<InstantaneServeur, 'erreurSansReponse'>>
): { titre: string; detail: string } {
  switch (instantane.etat) {
    case 'ok':
      return { titre: 'Serveur', detail: 'Tout va bien' }
    case 'alerte': {
      const n = instantane.donnees?.problemes.length ?? 0
      return { titre: 'Serveur', detail: n > 1 ? `${n} problèmes à voir` : 'Un problème à voir' }
    }
    case 'hors_tension':
      // « Hors tension » seulement si le serveur ne répond vraiment plus ; sinon il répond, mais mal.
      return { titre: 'Serveur', detail: instantane.erreurSansReponse === false ? 'Réponses en échec' : 'Hors tension' }
    case 'hors_reseau':
      return { titre: 'Hors du tailnet', detail: 'Ce PC n’est pas sur Tailscale' }
    case 'jeton_refuse':
      return { titre: 'Serveur', detail: 'Jeton refusé' }
    case 'attente':
      return { titre: 'Serveur', detail: 'Vérification…' }
    case 'inconnu':
      return { titre: 'Serveur', detail: 'Configurer le serveur' }
  }
}

/** Première lettre en majuscule (les causes d'échec sont stockées en minuscule). */
export function majuscule(texte: string): string {
  return texte ? texte.charAt(0).toUpperCase() + texte.slice(1) : texte
}

/** « 3 essais en échec : réponse HTTP 500 » (cause réelle du dernier échec). */
export function phraseEchecs(echecs: number, erreur: string | null): string {
  const essais = `${echecs} essai${echecs > 1 ? 's' : ''} en échec`
  return erreur ? `${essais} : ${erreur}` : essais
}

/**
 * Code stable de l'état de l'encart (J5c) : un par état, et pour le rouge ou une vérification en échec, le code de la
 * cause réelle. Un code envoyé par le relais lui-même (`code_erreur`, ex. `SRV-…`) passe avant, tel quel, en alerte.
 */
export function codeEncart(
  instantane: Pick<InstantaneServeur, 'etat' | 'donnees'> & Partial<Pick<InstantaneServeur, 'codeErreur'>>
): string {
  switch (instantane.etat) {
    case 'ok':
      return 'CAR-100'
    case 'alerte':
      return instantane.donnees?.code_erreur ?? 'CAR-101'
    case 'inconnu':
      return 'CAR-102'
    case 'attente':
      return instantane.codeErreur ?? 'CAR-103'
    case 'hors_tension':
      return instantane.codeErreur ?? 'CAR-116'
    case 'hors_reseau':
      return 'CAR-131'
    case 'jeton_refuse':
      return 'CAR-130'
  }
}
