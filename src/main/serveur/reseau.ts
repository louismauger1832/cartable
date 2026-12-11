import type { NetworkInterfaceInfo } from 'node:os'

/**
 * Réseau et saisies (logique pure, testée par reseau.test.ts) : détection d'une adresse Tailscale locale,
 * validation de l'adresse du serveur et du jeton, en-têtes HTTP sûrs.
 */

/** Adresse IPv4 dans 100.64.0.0/10 (plage CGNAT utilisée par Tailscale : 100.64.0.0 à 100.127.255.255). */
export function estAdresseTailscale(ip: string): boolean {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip.trim())
  if (!m) return false
  const octets = m.slice(1).map(Number)
  if (octets.some((o) => o > 255)) return false
  return octets[0] === 100 && octets[1] >= 64 && octets[1] <= 127
}

type Interfaces = NodeJS.Dict<NetworkInterfaceInfo[]>

/** Le PC a-t-il une adresse Tailscale (interface active, non interne) ? Vérifié sans interroger le serveur. */
export function surTailnet(interfaces: Interfaces): boolean {
  for (const liste of Object.values(interfaces)) {
    for (const i of liste ?? []) {
      // `family` vaut 'IPv4' (ou 4 sur d'anciennes versions de Node).
      const ipv4 = i.family === 'IPv4' || (i.family as unknown) === 4
      if (ipv4 && !i.internal && estAdresseTailscale(i.address)) return true
    }
  }
  return false
}

export type AdresseValidee = { ok: true; adresse: string } | { ok: false; message: string }

/**
 * Adresse du serveur saisie dans les Paramètres (ex. « http://hôte:port »). Normalisée sans « / » final.
 * Aucune valeur par défaut : vide = non configuré.
 */
export function validerAdresse(saisie: string): AdresseValidee {
  const brut = saisie.trim()
  if (!brut) return { ok: false, message: 'Adresse vide.' }
  if (!/^https?:\/\//i.test(brut)) return { ok: false, message: 'L’adresse doit commencer par http:// ou https://' }
  let url: URL
  try {
    url = new URL(brut)
  } catch {
    return { ok: false, message: 'Adresse illisible.' }
  }
  if (!url.hostname) return { ok: false, message: 'Il manque le nom ou l’IP du serveur.' }
  if (url.username || url.password) return { ok: false, message: 'Pas d’identifiants dans l’adresse : le jeton se saisit à part.' }
  if (url.search || url.hash) return { ok: false, message: 'Pas de « ? » ni de « # » dans l’adresse.' }
  const chemin = url.pathname.replace(/\/+$/, '')
  if (/\/v2\/cartable$/i.test(chemin)) return { ok: false, message: 'Donne seulement l’adresse du serveur, sans /v2/cartable.' }
  return { ok: true, adresse: `${url.protocol}//${url.host}${chemin}` }
}

/** URL interrogée : `<adresse>/v2/cartable`. */
export function urlCartable(adresse: string): string {
  return `${adresse.replace(/\/+$/, '')}/v2/cartable`
}

export type JetonValide = { ok: true; jeton: string } | { ok: false; message: string }

/** Jeton : caractères imprimables ASCII sans espace (il part dans un en-tête HTTP). */
export function validerJeton(saisie: string): JetonValide {
  const jeton = saisie.trim()
  if (!jeton) return { ok: false, message: 'Jeton vide.' }
  if (jeton.length > 4096) return { ok: false, message: 'Jeton trop long.' }
  if (!/^[\x21-\x7e]+$/.test(jeton)) return { ok: false, message: 'Le jeton contient des espaces ou des caractères inattendus.' }
  return { ok: true, jeton }
}

/** Valeur d'en-tête sûre (ASCII imprimable) : un nom de PC accentué ne doit pas faire échouer la requête. */
export function nettoyerEnTete(valeur: string): string {
  const propre = valeur
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\x20-\x7e]/g, '?')
    .trim()
  return propre.slice(0, 128) || 'inconnu'
}
