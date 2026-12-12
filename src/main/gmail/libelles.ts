import type { Dossier } from '../../shared/gmail'

/**
 * Libellés Gmail → arbre de dossiers de la colonne de gauche (logique pure, testée).
 * Un libellé « Prof/Sous » est l'enfant de « Prof » ; si « Prof » n'existe pas comme libellé, un dossier parent sans
 * identifiant est créé (il se déplie mais ne s'ouvre pas). Seuls les libellés utilisateur visibles sont gardés
 * (les libellés masqués dans Gmail, `labelHide`, le restent ici).
 */

export interface LibelleBrut {
  id: string
  name: string
  type?: string
  labelListVisibility?: string
  threadsUnread?: number
  messagesUnread?: number
}

const COLLATEUR = new Intl.Collator('fr', { numeric: true, sensitivity: 'base' })

export function libellesVisibles(libelles: LibelleBrut[]): LibelleBrut[] {
  return libelles.filter((l) => l.type === 'user' && l.labelListVisibility !== 'labelHide' && typeof l.name === 'string' && l.name.trim())
}

export function construireArbre(libelles: LibelleBrut[]): Dossier[] {
  const racine: Dossier[] = []
  const parChemin = new Map<string, Dossier>()

  for (const l of libellesVisibles(libelles)) {
    const segments = l.name.split('/').map((s) => s.trim()).filter(Boolean)
    if (!segments.length) continue
    let enfants = racine
    let chemin = ''
    segments.forEach((segment, i) => {
      chemin = chemin ? `${chemin}/${segment}` : segment
      let d = parChemin.get(chemin)
      if (!d) {
        d = { id: null, nom: segment, chemin, nonLus: 0, nonLusTotal: 0, enfants: [] }
        parChemin.set(chemin, d)
        enfants.push(d)
      }
      if (i === segments.length - 1) {
        d.id = l.id
        d.nonLus = Math.max(0, Math.floor(l.threadsUnread ?? 0))
      }
      enfants = d.enfants
    })
  }

  const finir = (liste: Dossier[]): number => {
    liste.sort((a, b) => COLLATEUR.compare(a.nom, b.nom))
    let total = 0
    for (const d of liste) {
      d.nonLusTotal = d.nonLus + finir(d.enfants)
      total += d.nonLusTotal
    }
    return total
  }
  finir(racine)
  return racine
}
