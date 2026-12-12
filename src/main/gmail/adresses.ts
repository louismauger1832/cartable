import { BlockList, isIP } from 'node:net'

/**
 * Adresses qu'un mail n'a pas le droit de viser par ses images (logique pure, testée) : l'ordinateur lui-même, la
 * box, le serveur de Louis, Tailscale… « Afficher les images » fait partir de vraies requêtes depuis ce PC, donc
 * depuis l'intérieur du réseau : un mail ne doit pas pouvoir s'en servir.
 */

const IPV4_INTERDITES = new BlockList()
for (const [reseau, taille] of [
  ['0.0.0.0', 8], // « ce réseau »
  ['10.0.0.0', 8], // privé
  ['100.64.0.0', 10], // opérateur, Tailscale
  ['127.0.0.0', 8], // ce PC
  ['169.254.0.0', 16], // lien local, métadonnées
  ['172.16.0.0', 12], // privé
  ['192.0.0.0', 24], // protocoles
  ['192.168.0.0', 16], // privé
  ['198.18.0.0', 15], // bancs d'essai
  ['224.0.0.0', 3] // multicast, réservé, diffusion
] as const) {
  IPV4_INTERDITES.addSubnet(reseau, taille, 'ipv4')
}

/**
 * IPv6 : liste BLANCHE. Seules les adresses publiques (2000::/3) passent, ce qui écarte d'un coup ::, ::1, fc00::/7,
 * fe80::/10, ff00::/8 et les IPv4 cachées dans une IPv6 (::ffff:a.b.c.d, 64:ff9b::/96). Dans 2000::/3, les tunnels
 * 6to4 et Teredo, qui transportent aussi une IPv4, sont refusés.
 */
const IPV6_PUBLIQUES = new BlockList()
IPV6_PUBLIQUES.addSubnet('2000::', 3, 'ipv6')
const IPV6_INTERDITES = new BlockList()
IPV6_INTERDITES.addSubnet('2002::', 16, 'ipv6') // 6to4
IPV6_INTERDITES.addSubnet('2001::', 32, 'ipv6') // Teredo
IPV6_INTERDITES.addSubnet('2001:db8::', 32, 'ipv6') // documentation

/** Vrai si `ip` n'est pas une adresse publique d'Internet (ou n'est pas une adresse du tout). */
export function ipInterdite(ip: string): boolean {
  const type = isIP(ip)
  if (type === 4) return IPV4_INTERDITES.check(ip, 'ipv4')
  if (type !== 6 || ip.includes('%')) return true
  return !IPV6_PUBLIQUES.check(ip, 'ipv6') || IPV6_INTERDITES.check(ip, 'ipv6')
}

const SUFFIXES_LOCAUX = ['localhost', 'local', 'ts.net', 'internal', 'intranet', 'lan', 'home', 'home.arpa', 'box', 'test', 'invalid']

/** Résolution de nom (celle de Chromium dans l'appli, une fausse dans les tests). */
export type ResoudreHote = (hote: string) => Promise<string[]>

/** Nom d'hôte d'une URL analysée : minuscules, sans crochets ni point final. */
function hoteDe(u: URL): string {
  return u.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '')
}

/** Nom qui ne peut désigner qu'une machine locale : sans point (« box », « nas ») ou suffixe local. */
export function nomLocal(hote: string): boolean {
  return !hote.includes('.') || SUFFIXES_LOCAUX.some((s) => hote === s || hote.endsWith(`.${s}`))
}

/**
 * Une image peut-elle être demandée à cette adresse ? `new URL()` a déjà ramené les écritures détournées
 * (2130706433, 0x7f.1, 0177.0.0.1) à une IPv4 normale. Un nom public est résolu : TOUTES ses adresses doivent être
 * publiques, et un nom qui ne se résout pas est refusé.
 */
export async function adresseAutorisee(url: string, resoudre: ResoudreHote): Promise<boolean> {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return false
  }
  if ((u.protocol !== 'http:' && u.protocol !== 'https:') || u.username || u.password) return false
  const hote = hoteDe(u)
  if (isIP(hote)) return !ipInterdite(hote)
  if (!hote || nomLocal(hote)) return false
  const ips = await resoudre(hote)
  return ips.length > 0 && !ips.some(ipInterdite)
}
