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
 * Trois niveaux (J2 v1, assoupli en J5c : « seuls les champs vitaux font échouer la réponse ») :
 * - **Champs vitaux, stricts** : la réponse est un objet, `version` = 1, `horodatage` ISO avec fuseau, `etat` « ok » ou
 *   « alerte ». Une violation rejette toute la réponse (échec, code CAR-123).
 * - **Structure secondaire, tolérante** (`ignores`) : `problemes` absent ou pas une liste → liste vide ; un problème qui
 *   n'est pas du texte → ignoré ; une section (`batterie`, `services`, `sites`, `systeme`) absente ou du mauvais type
 *   → null (« sonde indisponible ») ; un site ou un service sans identité lisible (`id`/`nom` pour un site, `nom` pour
 *   un service) → ignoré ; `ok` ou `actif` pas booléen → null (« inconnu ») ; `pastille` pas du texte → « inconnue » ;
 *   `url` pas du texte → vide. Chaque cas est listé dans `ignores` (avertissement CAR-124 au journal).
 * - **Valeurs de sonde, tolérantes** (`corrections`) : pourcentages, énergies, puissances, ms, uptime, températures,
 *   codes HTTP des sites, textes d'état… Une valeur d'un mauvais type, hors bornes ou absente devient `null` (« une
 *   sonde en échec donne null sur son champ »). Un pourcentage à peine au-dessus de 100 (≤ 100,5, batterie usée) est
 *   ramené à 100.
 * Champs inconnus ignorés (le serveur peut en ajouter sans casser Cartable). Un `code_erreur` (ex. `SRV-101`) à la
 * racine ou sur un site est gardé tel quel s'il a la forme d'un code.
 */

export type Validation =
  | { ok: true; donnees: ReponseCartable; corrections: string[]; ignores: string[] }
  | { ok: false; raison: string }

class Invalide extends Error {}

type Objet = Record<string, unknown>

function estObjet(v: unknown): v is Objet {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function decrire(v: unknown): string {
  if (v === undefined) return 'absent'
  if (v === null) return 'null'
  if (Array.isArray(v)) return 'liste'
  return typeof v
}

// ---------- Champs vitaux (stricts) ----------

function objet(v: unknown, chemin: string): Objet {
  if (!estObjet(v)) throw new Invalide(`${chemin} : objet attendu`)
  return v
}

function texte(v: unknown, chemin: string): string {
  if (typeof v !== 'string') throw new Invalide(`${chemin} : texte attendu`)
  return v
}

/** Champ vital présent : un champ absent est une violation du contrat. */
function champ(o: Objet, cle: string, chemin: string): unknown {
  if (!(cle in o)) throw new Invalide(`${chemin}.${cle} : champ manquant`)
  return o[cle]
}

// ---------- Valeurs de sonde (tolérantes) ----------

/** Lecteur de sondes d'une réponse : note chaque valeur remplacée par null (ou bornée). */
class Sondes {
  readonly corrections: string[] = []
  /** Parties secondaires ignorées ou rendues « inconnues » (message lisible avec le chemin). */
  readonly ignores: string[] = []

  ignorer(message: string): void {
    this.ignores.push(message)
  }

  /** Champ de sonde : absent = sonde en échec (null), noté comme correction. */
  champ(o: Objet, cle: string, chemin: string): unknown {
    if (!(cle in o)) {
      this.corrections.push(`${chemin}.${cle}`)
      return null
    }
    return o[cle]
  }

  /** Section facultative : objet attendu, sinon null (+ avertissement si ce n'est pas null). */
  section(v: unknown, chemin: string): Objet | null {
    if (v === null) return null
    if (estObjet(v)) return v
    this.ignorer(`${chemin} : objet attendu (${decrire(v)}), section ignorée`)
    return null
  }

  /** Liste facultative : liste attendue, sinon null (+ avertissement si ce n'est pas null). */
  liste(v: unknown, chemin: string): unknown[] | null {
    if (v === null) return null
    if (Array.isArray(v)) return v
    this.ignorer(`${chemin} : liste attendue (${decrire(v)}), section ignorée`)
    return null
  }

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

const FORME_CODE_EXTERNE = /^[A-Z]{2,5}-\d{3,4}$/

function codeExterne(o: Objet, chemin: string, s: Sondes): string | undefined {
  if (!('code_erreur' in o) || o.code_erreur === null || o.code_erreur === undefined) return undefined
  if (typeof o.code_erreur === 'string' && FORME_CODE_EXTERNE.test(o.code_erreur)) {
    // Le préfixe CAR- est réservé à Cartable : un code du relais ne doit pas pouvoir imiter une de nos fiches.
    if (!o.code_erreur.startsWith('CAR-')) return o.code_erreur
    s.ignorer(`${chemin}.code_erreur : préfixe CAR- réservé à Cartable, ignoré`)
    return undefined
  }
  s.ignorer(`${chemin}.code_erreur : code illisible, ignoré`)
  return undefined
}

function maintien(v: unknown, chemin: string, s: Sondes): MaintienBatterie | null {
  const o = s.section(v, chemin)
  if (!o) return null
  return {
    mode: s.texte(s.champ(o, 'mode', chemin), `${chemin}.mode`),
    bas: s.pourcent(s.champ(o, 'bas', chemin), `${chemin}.bas`),
    haut: s.pourcent(s.champ(o, 'haut', chemin), `${chemin}.haut`),
    phase: s.texte(s.champ(o, 'phase', chemin), `${chemin}.phase`)
  }
}

function batterie(v: unknown, s: Sondes): BatterieServeur | null {
  const c = 'batterie'
  const o = s.section(v, c)
  if (!o) return null
  return {
    pourcent: s.pourcent(s.champ(o, 'pourcent', c), `${c}.pourcent`),
    secteur: s.booleen(s.champ(o, 'secteur', c), `${c}.secteur`),
    etat: s.texte(s.champ(o, 'etat', c), `${c}.etat`),
    energie_wh: s.positif(s.champ(o, 'energie_wh', c), `${c}.energie_wh`),
    energie_pleine_wh: s.positif(s.champ(o, 'energie_pleine_wh', c), `${c}.energie_pleine_wh`),
    // La puissance peut être signée selon le sens (charge / décharge) : pas de borne.
    puissance_w: s.nombre(s.champ(o, 'puissance_w', c), `${c}.puissance_w`),
    maintien: maintien(s.champ(o, 'maintien', c), `${c}.maintien`, s)
  }
}

/** Booléen d'état (`ok`, `actif`) : autre chose → null (« inconnu »), avec avertissement. */
function etatBooleen(o: Objet, cle: string, chemin: string, s: Sondes): boolean | null {
  const v = o[cle]
  if (typeof v === 'boolean') return v
  s.ignorer(`${chemin}.${cle} : booléen attendu (${decrire(v)}), rendu inconnu`)
  return null
}

function services(v: unknown, s: Sondes): ServiceServeur[] | null {
  const liste = s.liste(v, 'services')
  if (!liste) return null
  const sortie: ServiceServeur[] = []
  liste.forEach((brut, i) => {
    const c = `services[${i}]`
    if (!estObjet(brut)) return s.ignorer(`${c} : objet attendu (${decrire(brut)}), service ignoré`)
    if (typeof brut.nom !== 'string' || !brut.nom) return s.ignorer(`${c}.nom : texte attendu (${decrire(brut.nom)}), service ignoré`)
    sortie.push({
      nom: brut.nom,
      actif: etatBooleen(brut, 'actif', c, s),
      etat_brut: s.texte(s.champ(brut, 'etat_brut', c), `${c}.etat_brut`)
    })
  })
  return sortie
}

function sites(v: unknown, s: Sondes): SiteServeur[] | null {
  const liste = s.liste(v, 'sites')
  if (!liste) return null
  const sortie: SiteServeur[] = []
  const vus = new Set<string>()
  liste.forEach((brut, i) => {
    const c = `sites[${i}]`
    if (!estObjet(brut)) return s.ignorer(`${c} : objet attendu (${decrire(brut)}), site ignoré`)
    for (const cle of ['id', 'nom'] as const) {
      if (typeof brut[cle] !== 'string' || !brut[cle]) return s.ignorer(`${c}.${cle} : texte attendu (${decrire(brut[cle])}), site ignoré`)
    }
    const id = brut.id as string
    if (vus.has(id)) return s.ignorer(`${c}.id : « ${id} » en double, site ignoré`)
    vus.add(id)
    let url = ''
    if (typeof brut.url === 'string') url = brut.url
    else s.ignorer(`${c}.url : texte attendu (${decrire(brut.url)}), laissée vide`)
    let pastille = 'inconnue'
    if (typeof brut.pastille === 'string' && brut.pastille) pastille = brut.pastille
    else s.ignorer(`${c}.pastille : texte attendu (${decrire(brut.pastille)}), rendue inconnue`)
    const site: SiteServeur = {
      id,
      nom: brut.nom as string,
      url,
      code: s.codeHttp(s.champ(brut, 'code', c), `${c}.code`),
      ms: s.positif(s.champ(brut, 'ms', c), `${c}.ms`),
      ok: etatBooleen(brut, 'ok', c, s),
      pastille
    }
    const code = codeExterne(brut, c, s)
    if (code) site.code_erreur = code
    sortie.push(site)
  })
  return sortie
}

function systeme(v: unknown, s: Sondes): SystemeServeur | null {
  const c = 'systeme'
  const o = s.section(v, c)
  if (!o) return null
  return {
    cpu: s.pourcent(s.champ(o, 'cpu', c), `${c}.cpu`),
    ram: s.pourcent(s.champ(o, 'ram', c), `${c}.ram`),
    disque: s.pourcent(s.champ(o, 'disque', c), `${c}.disque`),
    uptime_s: s.positif(s.champ(o, 'uptime_s', c), `${c}.uptime_s`),
    temperature_c: s.nombre(s.champ(o, 'temperature_c', c), `${c}.temperature_c`),
    conso_w: s.positif(s.champ(o, 'conso_w', c), `${c}.conso_w`)
  }
}

/** Section facultative absente de la réponse : null, avec avertissement. */
function section(o: Objet, cle: string, s: Sondes): unknown {
  if (cle in o) return o[cle]
  s.ignorer(`${cle} : champ manquant, section ignorée`)
  return null
}

function problemes(o: Objet, s: Sondes): string[] {
  const brut = o.problemes
  if (!Array.isArray(brut)) {
    s.ignorer(`problemes : liste attendue (${decrire(brut)}), rendue vide`)
    return []
  }
  const sortie: string[] = []
  brut.forEach((p, i) => {
    if (typeof p === 'string') sortie.push(p)
    else s.ignorer(`problemes[${i}] : texte attendu (${decrire(p)}), ignoré`)
  })
  return sortie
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
    const s = new Sondes()
    const donnees: ReponseCartable = {
      version: 1,
      horodatage,
      duree_mesure_ms: s.positif(s.champ(o, 'duree_mesure_ms', r), 'duree_mesure_ms'),
      etat,
      problemes: problemes(o, s),
      batterie: batterie(section(o, 'batterie', s), s),
      services: services(section(o, 'services', s), s),
      sites: sites(section(o, 'sites', s), s),
      systeme: systeme(section(o, 'systeme', s), s)
    }
    const code = codeExterne(o, 'réponse', s)
    if (code) donnees.code_erreur = code
    return { ok: true, donnees, corrections: s.corrections, ignores: s.ignores }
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
