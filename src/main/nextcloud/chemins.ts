/**
 * Chemins du Nextcloud, toujours manipulés en segments (logique pure, testée) : jamais de « .. », de nom vide ni de « / »
 * caché dans un nom. Encodage WebDAV segment par segment.
 */
import { ErreurNextcloud } from './erreurs'

export type Chemin = readonly string[]

const TAILLE_NOM_MAX = 250

/** Interdits dans un nom choisi par Louis ou venu du PC. */
// eslint-disable-next-line no-control-regex
const INTERDITS = /[/\\\u0000-\u001f\u007f]/

/** Segment de chemin sans danger. Un nom déjà sur le serveur peut contenir des caractères inhabituels : ils sont encodés. */
export function segmentValide(nom: unknown): nom is string {
  return typeof nom === 'string' && nom !== '' && nom !== '.' && nom !== '..' && !nom.includes('/') && !nom.includes('\u0000')
}

/** Nom saisi par Louis (nouveau dossier, renommage) : normalisé, ou erreur lisible. */
export function validerNom(saisie: unknown): string {
  const nom = typeof saisie === 'string' ? saisie.normalize('NFC').trim() : ''
  if (!nom) throw new ErreurNextcloud('nom', { detail: 'Le nom est vide.' })
  if (nom === '.' || nom === '..') throw new ErreurNextcloud('nom', { detail: 'Ce nom est réservé.' })
  if (INTERDITS.test(nom)) throw new ErreurNextcloud('nom', { detail: 'Les caractères / et \\ ne sont pas permis.' })
  if (Buffer.byteLength(nom, 'utf-8') > TAILLE_NOM_MAX) throw new ErreurNextcloud('nom', { detail: 'Nom trop long.' })
  return nom
}

/** `encodeURIComponent` laisse ! ' ( ) * : encodés aussi (le chemin est cité dans l'en-tête « If »). */
export function encoderSegment(nom: string): string {
  if (!segmentValide(nom)) throw new ErreurNextcloud('nom')
  try {
    return encodeURIComponent(nom).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)
  } catch {
    throw new ErreurNextcloud('nom') // demi-caractère Unicode isolé
  }
}

export function encoderChemin(chemin: Chemin): string {
  return chemin.map(encoderSegment).join('/')
}

export function memeChemin(a: Chemin, b: Chemin): boolean {
  return a.length === b.length && a.every((s, i) => s === b[i])
}

/** `chemin` est `dossier` lui-même, ou à l'intérieur. */
export function dansOuEgal(chemin: Chemin, dossier: Chemin): boolean {
  return chemin.length >= dossier.length && dossier.every((s, i) => s === chemin[i])
}

/** Clé de dictionnaire (un segment ne contient jamais « / »). */
export function cleChemin(chemin: Chemin): string {
  return chemin.join('/')
}

/** Ajoute un suffixe avant l'extension d'un fichier. */
export function avecSuffixe(nom: string, suffixe: string, dossier = false): string {
  const point = dossier ? -1 : nom.lastIndexOf('.')
  return point > 0 ? `${nom.slice(0, point)}${suffixe}${nom.slice(point)}` : `${nom}${suffixe}`
}

/** « cours.pdf » → « cours (2).pdf », premier numéro libre (casse ignorée, pour ne pas créer deux noms presque égaux). */
export function nomLibre(nom: string, pris: Iterable<string>, dossier = false): string {
  const occupes = new Set([...pris].map((n) => n.toLowerCase()))
  for (let i = 2; ; i++) {
    const essai = avecSuffixe(nom, ` (${i})`, dossier)
    if (!occupes.has(essai.toLowerCase())) return essai
  }
}
