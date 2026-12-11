/**
 * Logique pure de l'outil IP (IPv4) : lecture des saisies, analyse d'un réseau, découpage en sous-réseaux (nombre,
 * hôtes, VLSM) et conversions décimal / binaire / hexadécimal. Les adresses sont des entiers non signés 0…2³²−1.
 */

export type Resultat<T> = { ok: true; valeur: T } | { ok: false; erreur: string }

const ok = <T>(valeur: T): Resultat<T> => ({ ok: true, valeur })
const echec = <T>(erreur: string): Resultat<T> => ({ ok: false, erreur })

export const TOUTES = 2 ** 32

// ---------- Adresses et masques ----------

export function texteAdresse(a: number): string {
  return [a >>> 24, (a >>> 16) & 255, (a >>> 8) & 255, a & 255].join('.')
}

export function octets(a: number): [number, number, number, number] {
  return [a >>> 24, (a >>> 16) & 255, (a >>> 8) & 255, a & 255]
}

/** Les 4 octets en binaire sur 8 bits. */
export function bitsAdresse(a: number): string[] {
  return octets(a).map((o) => o.toString(2).padStart(8, '0'))
}

export function lireAdresse(texte: string): Resultat<number> {
  const t = texte.trim()
  if (!t) return echec('Saisis une adresse IPv4 (ex. 192.168.1.10/24).')
  const parties = t.split('.')
  if (parties.length !== 4) return echec('Une adresse IPv4 a 4 octets séparés par des points (ex. 192.168.1.10).')
  let a = 0
  for (const p of parties) {
    if (p === '') return echec('Il manque un octet entre deux points.')
    if (!/^\d+$/.test(p)) return echec(`« ${p} » n'est pas un nombre entier.`)
    if (p.length > 3 || Number(p) > 255) return echec(`L'octet « ${p} » dépasse 255.`)
    a = a * 256 + Number(p)
  }
  return ok(a)
}

export function masqueDepuisPrefixe(p: number): number {
  return p === 0 ? 0 : (0xffffffff << (32 - p)) >>> 0
}

/** Préfixe d'un masque, ou null si ses bits à 1 ne sont pas contigus. */
export function prefixeDepuisMasque(m: number): number | null {
  const inverse = ~m >>> 0
  if ((inverse & (inverse + 1)) !== 0) return null // l'inverse doit être de la forme 0…01…1
  let p = 32
  for (let x = inverse; x !== 0; x >>>= 1) p--
  return p
}

export function lirePrefixe(texte: string): Resultat<number> {
  const t = texte.trim().replace(/^\//, '')
  if (!/^\d{1,2}$/.test(t) || Number(t) > 32) return echec(`« /${t} » : le préfixe CIDR va de /0 à /32.`)
  return ok(Number(t))
}

/** Masque pointé (255.255.255.0) ou préfixe (24 ou /24) → préfixe. */
export function lireMasque(texte: string): Resultat<number> {
  const t = texte.trim()
  if (!t.includes('.')) return lirePrefixe(t)
  const m = lireAdresse(t)
  if (!m.ok) return echec(`Masque invalide : ${m.erreur.charAt(0).toLowerCase()}${m.erreur.slice(1)}`)
  const p = prefixeDepuisMasque(m.valeur)
  if (p === null) return echec(`${t} n'est pas un masque : ses bits à 1 doivent être contigus, à gauche.`)
  return ok(p)
}

export type Classe = 'A' | 'B' | 'C' | 'D' | 'E'

export function classe(a: number): Classe {
  const o = a >>> 24
  if (o < 128) return 'A'
  if (o < 192) return 'B'
  if (o < 224) return 'C'
  if (o < 240) return 'D'
  return 'E'
}

/** Masque par défaut de la classe (ancien adressage par classes), ou null pour D et E. */
export function prefixeDeClasse(c: Classe): number | null {
  return c === 'A' ? 8 : c === 'B' ? 16 : c === 'C' ? 24 : null
}

export interface Saisie {
  ip: number
  prefixe: number
  /** Aucun masque saisi : celui de la classe a été pris. */
  masqueDeduit: boolean
}

/**
 * Lit « 192.168.1.10/24 », « 192.168.1.10/255.255.255.0 », « 192.168.1.10 255.255.255.0 », ou l'adresse seule
 * avec le masque dans le second champ. Sans masque, celui de la classe est pris (et signalé).
 */
export function lireSaisie(adresse: string, masque = ''): Resultat<Saisie> {
  const t = adresse.trim()
  if (t.endsWith('/')) return echec('Il manque le préfixe après « / » (ex. /24).')
  const m =/^(\S+?)\s*(?:\/\s*(\S+)|\s+(\S+))$/.exec(t)
  const texteIp = m ? m[1] : t
  const masqueColle = m ? (m[2] ?? m[3]) : undefined
  const ip = lireAdresse(texteIp)
  if (!ip.ok) return ip
  let prefixe: number | null = null
  if (masqueColle !== undefined) {
    const p = lireMasque(masqueColle)
    if (!p.ok) return p
    prefixe = p.valeur
  }
  if (masque.trim()) {
    const p = lireMasque(masque)
    if (!p.ok) return p
    if (prefixe !== null && p.valeur !== prefixe) {
      return echec(`Deux masques différents : /${prefixe} dans l'adresse et /${p.valeur} dans le champ masque.`)
    }
    prefixe = p.valeur
  }
  if (prefixe !== null) return ok({ ip: ip.valeur, prefixe, masqueDeduit: false })
  const c = classe(ip.valeur)
  const parDefaut = prefixeDeClasse(c)
  if (parDefaut === null) return echec(`Adresse de classe ${c} : elle n'a pas de masque par défaut, précise-le (ex. /24).`)
  return ok({ ip: ip.valeur, prefixe: parDefaut, masqueDeduit: true })
}

// ---------- Nature d'une adresse ----------

export type Categorie = 'privée' | 'publique' | 'bouclage' | 'APIPA' | 'multicast' | 'réservée' | 'partagée' | 'non spécifiée' | 'diffusion'

function dans(a: number, reseau: string, p: number): boolean {
  const r = lireAdresse(reseau)
  if (!r.ok) return false
  const m = masqueDepuisPrefixe(p)
  return ((a & m) >>> 0) === ((r.valeur & m) >>> 0)
}

export function nature(a: number): { categorie: Categorie; detail: string } {
  if (a === 0xffffffff) return { categorie: 'diffusion', detail: 'Diffusion limitée (255.255.255.255)' }
  if (dans(a, '0.0.0.0', 8)) return { categorie: 'non spécifiée', detail: '« Ce réseau » (0.0.0.0/8), non routable' }
  if (dans(a, '127.0.0.0', 8)) return { categorie: 'bouclage', detail: 'Bouclage (127.0.0.0/8, localhost)' }
  if (dans(a, '10.0.0.0', 8)) return { categorie: 'privée', detail: 'Privée (10.0.0.0/8, RFC 1918)' }
  if (dans(a, '172.16.0.0', 12)) return { categorie: 'privée', detail: 'Privée (172.16.0.0/12, RFC 1918)' }
  if (dans(a, '192.168.0.0', 16)) return { categorie: 'privée', detail: 'Privée (192.168.0.0/16, RFC 1918)' }
  if (dans(a, '169.254.0.0', 16)) return { categorie: 'APIPA', detail: 'APIPA, lien local (169.254.0.0/16)' }
  if (dans(a, '100.64.0.0', 10)) return { categorie: 'partagée', detail: 'Partagée, NAT opérateur (100.64.0.0/10)' }
  if (dans(a, '224.0.0.0', 4)) return { categorie: 'multicast', detail: 'Multicast (224.0.0.0/4)' }
  if (dans(a, '240.0.0.0', 4)) return { categorie: 'réservée', detail: 'Réservée (240.0.0.0/4)' }
  return { categorie: 'publique', detail: 'Publique (routable sur Internet)' }
}

// ---------- Analyse d'un réseau ----------

export interface SousReseau {
  reseau: number
  prefixe: number
  masque: number
  /** Masque inverse (wildcard). */
  inverse: number
  /** Null pour /31 et /32 (pas de diffusion). */
  broadcast: number | null
  premiere: number
  derniere: number
  nbAdresses: number
  hotes: number
}

/** Hôtes utilisables : 2^(32−p) − 2, sauf /31 = 2 (lien point à point, RFC 3021) et /32 = 1 (hôte seul). */
export function hotesUtilisables(p: number): number {
  if (p === 32) return 1
  if (p === 31) return 2
  return 2 ** (32 - p) - 2
}

export function sousReseau(adresse: number, prefixe: number): SousReseau {
  const masque = masqueDepuisPrefixe(prefixe)
  const inverse = ~masque >>> 0
  const reseau = (adresse & masque) >>> 0
  const fin = (reseau | inverse) >>> 0
  const base = { reseau, prefixe, masque, inverse, nbAdresses: 2 ** (32 - prefixe), hotes: hotesUtilisables(prefixe) }
  if (prefixe >= 31) return { ...base, broadcast: null, premiere: reseau, derniere: fin }
  return { ...base, broadcast: fin, premiere: reseau + 1, derniere: fin - 1 }
}

export interface Analyse extends SousReseau {
  ip: number
  classe: Classe
  categorie: Categorie
  detail: string
  /** Rôle de l'adresse saisie dans son réseau. */
  role: 'réseau' | 'broadcast' | 'hôte'
}

export function analyser(ip: number, prefixe: number): Analyse {
  const s = sousReseau(ip, prefixe)
  const n = nature(ip)
  const role = prefixe < 31 && ip === s.reseau ? 'réseau' : ip === s.broadcast ? 'broadcast' : 'hôte'
  return { ...s, ip, classe: classe(ip), categorie: n.categorie, detail: n.detail, role }
}

// ---------- Découpage ----------

/** Nombre de sous-réseaux listés au plus (le total reste donné). */
export const LISTE_MAX = 256

export interface Decoupage {
  prefixe: number
  masque: number
  /** Nombre total de sous-réseaux obtenus (puissance de 2). */
  total: number
  hotesParSousReseau: number
  liste: SousReseau[]
  tronque: boolean
}

function lister(reseau: number, prefixeParent: number, prefixe: number): Decoupage {
  const total = 2 ** (prefixe - prefixeParent)
  const pas = 2 ** (32 - prefixe)
  const liste: SousReseau[] = []
  for (let i = 0; i < Math.min(total, LISTE_MAX); i++) liste.push(sousReseau(reseau + i * pas, prefixe))
  return { prefixe, masque: masqueDepuisPrefixe(prefixe), total, hotesParSousReseau: hotesUtilisables(prefixe), liste, tronque: total > LISTE_MAX }
}

/** Plus petit nombre de bits b tel que 2^b ≥ n. */
function bitsPour(n: number): number {
  let b = 0
  while (2 ** b < n) b++
  return b
}

/** Découpe en au moins `n` sous-réseaux égaux (on emprunte ⌈log₂ n⌉ bits à la partie hôte). */
export function decouperParNombre(ip: number, prefixe: number, n: number): Resultat<Decoupage> {
  if (!Number.isInteger(n) || n < 1) return echec('Le nombre de sous-réseaux doit être un entier au moins égal à 1.')
  const b = bitsPour(n)
  if (prefixe + b > 32) {
    return echec(`${n} sous-réseaux demandent ${b} bits, il n'en reste que ${32 - prefixe} dans un /${prefixe}.`)
  }
  return ok(lister(sousReseau(ip, prefixe).reseau, prefixe, prefixe + b))
}

/**
 * Préfixe le plus long (bloc le plus petit) offrant au moins `hotes` hôtes, en gardant une adresse réseau et une
 * de diffusion (méthode du cours : 2 hôtes → /30). Null si impossible.
 */
export function prefixePourHotes(hotes: number): number | null {
  if (!Number.isInteger(hotes) || hotes < 1) return null
  for (let q = 30; q >= 0; q--) if (2 ** (32 - q) - 2 >= hotes) return q
  return null
}

/** Découpe en sous-réseaux égaux d'au moins `hotes` hôtes chacun. */
export function decouperParHotes(ip: number, prefixe: number, hotes: number): Resultat<Decoupage> {
  if (!Number.isInteger(hotes) || hotes < 1) return echec("Le nombre d'hôtes doit être un entier au moins égal à 1.")
  const q = prefixePourHotes(hotes)
  if (q === null || q < prefixe) {
    return echec(`Un /${prefixe} n'offre que ${hotesUtilisables(prefixe).toLocaleString('fr-FR')} hôtes, pas ${hotes.toLocaleString('fr-FR')}.`)
  }
  return ok(lister(sousReseau(ip, prefixe).reseau, prefixe, q))
}

export interface Besoin {
  nom: string
  hotes: number
}

export interface Allocation extends SousReseau {
  nom: string
  besoin: number
  /** Position du besoin dans la liste saisie (0, 1, …). */
  rang: number
  /** Hôtes utilisables non demandés. */
  perdus: number
}

export interface PlanVlsm {
  allocations: Allocation[]
  total: number
  utilisees: number
  libres: number
  /** Première adresse non attribuée, ou null si le réseau est plein. */
  premiereLibre: number | null
}

/**
 * VLSM : besoins triés du plus grand au plus petit (à égalité, ordre de saisie), chacun reçoit le plus petit bloc
 * suffisant, alloués à la suite depuis l'adresse réseau. Trié ainsi, chaque bloc tombe aligné sur sa taille.
 */
export function vlsm(ip: number, prefixe: number, besoins: readonly Besoin[]): Resultat<PlanVlsm> {
  if (besoins.length === 0) return echec("Indique au moins un besoin d'hôtes (ex. 100, 50, 20, 2).")
  for (const b of besoins) {
    if (!Number.isInteger(b.hotes) || b.hotes < 1) return echec(`Besoin « ${b.nom} » : il faut un nombre entier d'hôtes, au moins 1.`)
  }
  const parent = sousReseau(ip, prefixe)
  const fin = parent.reseau + parent.nbAdresses
  const ordre = besoins.map((b, rang) => ({ ...b, rang })).sort((x, y) => y.hotes - x.hotes || x.rang - y.rang)
  let curseur = parent.reseau
  const allocations: Allocation[] = []
  for (const b of ordre) {
    const q = prefixePourHotes(b.hotes)
    const taille = q === null ? Infinity : 2 ** (32 - q)
    if (q === null || q < prefixe || curseur + taille > fin) {
      const reste = fin - curseur
      return echec(
        `« ${b.nom} » (${b.hotes.toLocaleString('fr-FR')} hôtes${q === null ? '' : `, un /${q}`}) ne tient plus : ` +
          `il reste ${reste.toLocaleString('fr-FR')} adresse${reste > 1 ? 's' : ''} dans ${texteAdresse(parent.reseau)}/${prefixe}.`
      )
    }
    allocations.push({ ...sousReseau(curseur, q), nom: b.nom, besoin: b.hotes, rang: b.rang, perdus: hotesUtilisables(q) - b.hotes })
    curseur += taille
  }
  return ok({
    allocations,
    total: parent.nbAdresses,
    utilisees: curseur - parent.reseau,
    libres: fin - curseur,
    premiereLibre: curseur < fin ? curseur : null
  })
}

/**
 * Lit une liste de besoins : « 100, 50, 20, 2 » ou avec des noms « Compta: 100; Direction: 20 » (séparateurs :
 * virgule, point-virgule, retour à la ligne). Sans nom, les besoins s'appellent « Réseau 1 », « Réseau 2 »…
 */
export function lireBesoins(texte: string): Resultat<Besoin[]> {
  const morceaux = texte
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter((s) => s !== '')
  if (morceaux.length === 0) return echec("Indique au moins un besoin d'hôtes (ex. 100, 50, 20, 2).")
  const besoins: Besoin[] = []
  for (const [i, m] of morceaux.entries()) {
    const r = /^(?:(.+?)\s*[:=]\s*)?(\d+)$/.exec(m)
    if (!r) return echec(`« ${m} » : écris un nombre d'hôtes, éventuellement précédé d'un nom (ex. Compta: 100).`)
    const hotes = Number(r[2])
    if (hotes < 1) return echec(`« ${m} » : il faut au moins 1 hôte.`)
    besoins.push({ nom: r[1]?.trim() || `Réseau ${i + 1}`, hotes })
  }
  return ok(besoins)
}

// ---------- Conversions libres ----------

export type FormatNombre = 'dec' | 'bin' | 'hex'

export interface Conversion {
  genre: 'octet' | 'adresse' | 'entier'
  dec: string
  bin: string
  hex: string
  /** Adresse en décimal pointé (adresse ou entier 32 bits), sinon null. */
  pointee: string | null
  /** Entier 32 bits en décimal (adresse ou entier), sinon null. */
  entier: string | null
}

const NOM_FORMAT: Record<FormatNombre, string> = { dec: 'décimal', bin: 'binaire', hex: 'hexadécimal' }
const MOTIF: Record<FormatNombre, RegExp> = { dec: /^\d+$/, bin: /^[01]+$/, hex: /^[0-9a-f]+$/i }

function lireNombre(t: string, format: FormatNombre): bigint | null {
  const s = format === 'hex' ? t.replace(/^0x/i, '') : format === 'bin' ? t.replace(/^0b/i, '') : t
  if (!MOTIF[format].test(s)) return null
  return BigInt((format === 'hex' ? '0x' : format === 'bin' ? '0b' : '') + s)
}

function deAdresse(a: number, genre: 'adresse' | 'entier'): Conversion {
  const o = octets(a)
  return {
    genre,
    dec: genre === 'adresse' ? texteAdresse(a) : String(a),
    bin: bitsAdresse(a).join('.'),
    hex: genre === 'adresse' ? o.map((x) => x.toString(16).toUpperCase().padStart(2, '0')).join('.') : a.toString(16).toUpperCase().padStart(8, '0'),
    pointee: texteAdresse(a),
    entier: String(a)
  }
}

/**
 * Convertit un octet (≤ 255), une adresse pointée (4 octets écrits dans le format source) ou un entier 32 bits.
 * Espaces ignorés ; préfixes 0x / 0b tolérés.
 */
export function convertir(texte: string, source: FormatNombre): Resultat<Conversion> {
  const t = texte.replace(/\s+/g, '')
  if (!t) return echec(`Saisis un nombre ou une adresse en ${NOM_FORMAT[source]}.`)
  if (t.includes('.')) {
    const parties = t.split('.')
    if (parties.length !== 4) return echec('Une adresse a 4 octets séparés par des points.')
    let a = 0
    for (const p of parties) {
      const v = p === '' ? null : lireNombre(p, source)
      if (v === null) return echec(`« ${p} » n'est pas un octet ${NOM_FORMAT[source]}.`)
      if (v > 255n) return echec(`L'octet « ${p} » dépasse 255.`)
      a = a * 256 + Number(v)
    }
    return ok(deAdresse(a, 'adresse'))
  }
  const v = lireNombre(t, source)
  if (v === null) return echec(`« ${texte.trim()} » n'est pas un nombre ${NOM_FORMAT[source]}.`)
  if (v > 0xffffffffn) return echec('Trop grand : 32 bits au plus (4 294 967 295).')
  const n = Number(v)
  if (n > 255) return ok(deAdresse(n, 'entier'))
  return ok({
    genre: 'octet',
    dec: String(n),
    bin: n.toString(2).padStart(8, '0'),
    hex: n.toString(16).toUpperCase().padStart(2, '0'),
    pointee: null,
    entier: null
  })
}
