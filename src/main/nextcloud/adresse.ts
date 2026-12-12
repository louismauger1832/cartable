/** Adresse du Nextcloud : https obligatoire, et ce que le serveur annonce reste de la même origine (logique pure, testée). */
import { ErreurNextcloud } from './erreurs'

export interface OptionsAdresse {
  /** RÉSERVÉ AUX TESTS : accepte http://127.0.0.1 (faux Nextcloud). Jamais passé par le code livré (`index.ts`). */
  httpLocalPourTests?: boolean
}

function protocoleAccepte(u: URL, options: OptionsAdresse): boolean {
  return u.protocol === 'https:' || (options.httpLocalPourTests === true && u.protocol === 'http:' && u.hostname === '127.0.0.1')
}

/**
 * Adresse saisie → base sans « / » final (sous-dossier gardé). Un lien copié depuis le navigateur est accepté : la partie
 * à partir de `index.php`, `apps` ou `login` est retirée.
 */
export function validerAdresse(saisie: unknown, options: OptionsAdresse = {}): string {
  const refus = (detail: string): ErreurNextcloud => new ErreurNextcloud('adresse', { detail })
  if (typeof saisie !== 'string' || !saisie.trim()) throw refus('Saisis l’adresse de ton Nextcloud.')
  const brut = saisie.trim()
  if (brut.length > 500) throw refus('Adresse trop longue.')
  const complet = /^[a-z][a-z0-9+.-]*:\/\//i.test(brut) ? brut : `https://${brut}`
  let u: URL
  try {
    u = new URL(complet)
  } catch {
    throw refus('Adresse illisible.')
  }
  if (!protocoleAccepte(u, options)) throw refus('L’adresse doit commencer par https:// : sans lui, tes identifiants passeraient en clair.')
  if (u.username || u.password) throw refus('Pas d’identifiants dans l’adresse : la connexion se fait dans ton navigateur.')
  const chemin = u.pathname.replace(/\/(?:index\.php|apps|login)(?:\/.*)?$/, '').replace(/\/+$/, '')
  return `${u.origin}${chemin}`
}

/** Adresse annoncée par le serveur : même origine que la base, sinon refus. */
export function exigerMemeOrigine(annoncee: unknown, base: string): string {
  try {
    if (typeof annoncee === 'string') {
      const u = new URL(annoncee)
      if (u.origin === new URL(base).origin && !u.username && !u.password) return u.toString()
    }
  } catch {
    /* illisible : refusée ci-dessous */
  }
  throw new ErreurNextcloud('origine')
}
