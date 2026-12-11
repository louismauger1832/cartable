import type {
  BatterieServeur,
  MaintienBatterie,
  ReponseCartable,
  ServiceServeur,
  SiteServeur,
  SystemeServeur
} from '../../shared/serveur'

/**
 * Validation du corps 200 de `GET /v2/cartable` (contrat version 1). Logique pure, testée par validation.test.ts.
 *
 * Deux niveaux (corrections du verdict J2 v1) :
 * - **Structure, stricte** : `version`, `horodatage`, `etat`, `problemes`, les objets et tableaux attendus, les
 *   champs d'identité (`id`, `nom`, `url`, `actif`, `ok`, `pastille`) et la présence de chaque champ. Une violation
 *   rejette toute la réponse (échec).
 * - **Valeurs de sonde, tolérantes** : pourcentages, énergies, puissances, ms, uptime, températures, codes HTTP des
 *   sites, textes d'état… Une valeur d'un mauvais type ou hors bornes devient `null` (« une sonde en échec donne null
 *   sur son champ »), le reste de la réponse est gardé. Un pourcentage à peine au-dessus de 100 (≤ 100,5, batterie
 *   usée) est ramené à 100. Les champs ainsi corrigés sont listés dans `corrections`.
 * Champs inconnus ignorés (le serveur peut en ajouter sans casser Cartable).
 */

export type Validation = { ok: true; donnees: ReponseCartable; corrections: string[] } | { ok: false; raison: string }

class Invalide extends Error {}

type Objet = Record<string, unknown>

function estObjet(v: unknown): v is Objet {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

// ---------- Structure (stricte) ----------

function objet(v: unknown, chemin: string): Objet {
  if (!estObjet(v)) throw new Invalide(`${chemin} : objet attendu`)
  return v
}

function objetOuNull(v: unknown, chemin: string): Objet | null {
  return v === null ? null : objet(v, chemin)
}

function tableauOuNull(v: unknown, chemin: string): unknown[] | null {
  if (v === null) return null
  if (!Array.isArray(v)) throw new Invalide(`${chemin} : liste attendue`)
  return v
}

function texte(v: unknown, chemin: string): string {
  if (typeof v !== 'string') throw new Invalide(`${chemin} : texte attendu`)
  return v
}

function booleen(v: unknown, chemin: string): boolean {
  if (typeof v !== 'boolean') throw new Invalide(`${chemin} : booléen attendu`)
  return v
}

/** Champ présent (même à null) : un champ absent est une violation du contrat. */
function champ(o: Objet, cle: string, chemin: string): unknown {
  if (!(cle in o)) throw new Invalide(`${chemin}.${cle} : champ manquant`)
  return o[cle]
}

// ---------- Valeurs de sonde (tolérantes) ----------

/** Lecteur de sondes d'une réponse : note chaque valeur remplacée par null (ou bornée). */
class Sondes {
  readonly corrections: string[] = []

  private corriger<T>(chemin: string, v: unknown, remplacement: T): T {
    if (v !== null) this.corrections.push(chemin)
    return remplacement
  }

  nombre(v: unknown, chemin: string): number | null {
    if (typeof v === 'number' && Number.isFinite(v)) return v
    return this.corriger(chemin, v, null)
  }

  /** ≥ 0 (énergies, ms, uptime, conso). */
  positif(v: unknown, chemin: string): number | null {
    const n = this.nombre(v, chemin)
    if (n === null || n >= 0) return n
    return this.corriger(chemin, n, null)
  }

  /** 0–100 ; de 100 à 100,5 ramené à 100 (et de −0,5 à 0 ramené à 0), au-delà null. */
  pourcent(v: unknown, chemin: string): number | null {
    const n = this.nombre(v, chemin)
    if (n === null || (n >= 0 && n <= 100)) return n
    if (n > 100 && n <= 100.5) return this.corriger(chemin, n, 100)
    if (n < 0 && n >= -0.5) return this.corriger(chemin, n, 0)
    return this.corriger(chemin, n, null)
  }

  /** Code HTTP entier de 100 à 599. */
  codeHttp(v: unknown, chemin: string): number | null {
    const n = this.nombre(v, chemin)
    if (n === null || (Number.isInteger(n) && n >= 100 && n <= 599)) return n
    return this.corriger(chemin, n, null)
  }

  texte(v: unknown, chemin: string): string | null {
    if (typeof v === 'string') return v
    return this.corriger(chemin, v, null)
  }

  booleen(v: unknown, chemin: string): boolean | null {
    if (typeof v === 'boolean') return v
    return this.corriger(chemin, v, null)
  }
}

// ---------- Corps ----------

/** Date ISO 8601 avec fuseau : « Z » (contrat) ou décalage « ±hh:mm » (toléré : isoformat() de Python). */
const ISO_FUSEAU = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/

function maintien(v: unknown, chemin: string, s: Sondes): MaintienBatterie | null {
  const o = objetOuNull(v, chemin)
  if (!o) return null
  return {
    mode: s.texte(champ(o, 'mode', chemin), `${chemin}.mode`),
    bas: s.pourcent(champ(o, 'bas', chemin), `${chemin}.bas`),
    haut: s.pourcent(champ(o, 'haut', chemin), `${chemin}.haut`),
    phase: s.texte(champ(o, 'phase', chemin), `${chemin}.phase`)
  }
}

function batterie(v: unknown, s: Sondes): BatterieServeur | null {
  const c = 'batterie'
  const o = objetOuNull(v, c)
  if (!o) return null
  return {
    pourcent: s.pourcent(champ(o, 'pourcent', c), `${c}.pourcent`),
    secteur: s.booleen(champ(o, 'secteur', c), `${c}.secteur`),
    etat: s.texte(champ(o, 'etat', c), `${c}.etat`),
    energie_wh: s.positif(champ(o, 'energie_wh', c), `${c}.energie_wh`),
    energie_pleine_wh: s.positif(champ(o, 'energie_pleine_wh', c), `${c}.energie_pleine_wh`),
    // La puissance peut être signée selon le sens (charge / décharge) : pas de borne.
    puissance_w: s.nombre(champ(o, 'puissance_w', c), `${c}.puissance_w`),
    maintien: maintien(champ(o, 'maintien', c), `${c}.maintien`, s)
  }
}

function services(v: unknown, s: Sondes): ServiceServeur[] | null {
  const liste = tableauOuNull(v, 'services')
  if (!liste) return null
  return liste.map((brut, i) => {
    const c = `services[${i}]`
    const o = objet(brut, c)
    return {
      nom: texte(champ(o, 'nom', c), `${c}.nom`),
      actif: booleen(champ(o, 'actif', c), `${c}.actif`),
      etat_brut: s.texte(champ(o, 'etat_brut', c), `${c}.etat_brut`)
    }
  })
}

function sites(v: unknown, s: Sondes): SiteServeur[] | null {
  const liste = tableauOuNull(v, 'sites')
  if (!liste) return null
  return liste.map((brut, i) => {
    const c = `sites[${i}]`
    const o = objet(brut, c)
    return {
      id: texte(champ(o, 'id', c), `${c}.id`),
      nom: texte(champ(o, 'nom', c), `${c}.nom`),
      url: texte(champ(o, 'url', c), `${c}.url`),
      code: s.codeHttp(champ(o, 'code', c), `${c}.code`),
      ms: s.positif(champ(o, 'ms', c), `${c}.ms`),
      ok: booleen(champ(o, 'ok', c), `${c}.ok`),
      pastille: texte(champ(o, 'pastille', c), `${c}.pastille`)
    }
  })
}

function systeme(v: unknown, s: Sondes): SystemeServeur | null {
  const c = 'systeme'
  const o = objetOuNull(v, c)
  if (!o) return null
  return {
    cpu: s.pourcent(champ(o, 'cpu', c), `${c}.cpu`),
    ram: s.pourcent(champ(o, 'ram', c), `${c}.ram`),
    disque: s.pourcent(champ(o, 'disque', c), `${c}.disque`),
    uptime_s: s.positif(champ(o, 'uptime_s', c), `${c}.uptime_s`),
    temperature_c: s.nombre(champ(o, 'temperature_c', c), `${c}.temperature_c`),
    conso_w: s.positif(champ(o, 'conso_w', c), `${c}.conso_w`)
  }
}

/** Valide un corps déjà décodé (JSON.parse). */
export function validerReponse(brut: unknown): Validation {
  try {
    const r = 'réponse'
    const o = objet(brut, r)
    if (champ(o, 'version', r) !== 1) throw new Invalide(`version : 1 attendue (reçu ${JSON.stringify(o.version)})`)
    const horodatage = texte(champ(o, 'horodatage', r), 'horodatage')
    if (!ISO_FUSEAU.test(horodatage) || Number.isNaN(Date.parse(horodatage))) {
      throw new Invalide('horodatage : date ISO 8601 avec fuseau (« Z » ou « ±hh:mm ») attendue')
    }
    const etat = champ(o, 'etat', r)
    if (etat !== 'ok' && etat !== 'alerte') throw new Invalide('etat : « ok » ou « alerte » attendu')
    const problemesBruts = champ(o, 'problemes', r)
    if (!Array.isArray(problemesBruts)) throw new Invalide('problemes : liste attendue')
    const problemes = problemesBruts.map((p, i) => texte(p, `problemes[${i}]`))
    const s = new Sondes()
    const donnees: ReponseCartable = {
      version: 1,
      horodatage,
      duree_mesure_ms: s.positif(champ(o, 'duree_mesure_ms', r), 'duree_mesure_ms'),
      etat,
      problemes,
      batterie: batterie(champ(o, 'batterie', r), s),
      services: services(champ(o, 'services', r), s),
      sites: sites(champ(o, 'sites', r), s),
      systeme: systeme(champ(o, 'systeme', r), s)
    }
    return { ok: true, donnees, corrections: s.corrections }
  } catch (e) {
    if (e instanceof Invalide) return { ok: false, raison: e.message }
    throw e
  }
}

/** Décode puis valide un corps texte. */
export function analyserCorps(corps: string): Validation {
  let brut: unknown
  try {
    brut = JSON.parse(corps)
  } catch {
    return { ok: false, raison: 'JSON mal formé' }
  }
  return validerReponse(brut)
}
