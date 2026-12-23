/**
 * Synchronisation élément par élément (surlignages des PDF, conversations Claude) : un fichier brouillé par élément dans
 * `/.cartable-synchro/elements/`, nommé `<collection>-<id>.bin`, dont la date de modification (X-OC-MTime) est celle de
 * l'élément. Le plus récent gagne ; une suppression est un élément « supprimé » daté, qui gagne s'il est plus récent.
 * Logique pure ici (testée) ; les accès réseau et disque sont dans index.ts.
 */

/** Ce qu'une collection présente : ses éléments locaux (null = supprimé, gardé comme trace). */
export interface ElementLocal {
  id: string
  /** Dernière modification (ms). */
  maj: number
  contenu: unknown | null
}

export interface Collection {
  nom: 'surlignages' | 'conversations'
  lister(): Promise<ElementLocal[]> | ElementLocal[]
  /** Applique un élément reçu de l'autre PC (contenu null : le supprimer), en gardant sa date. */
  appliquer(id: string, contenu: unknown | null, maj: number): Promise<void> | void
}

const ID = /^[A-Za-z0-9_-]{1,80}$/

export const nomFichier = (collection: string, id: string): string => `${collection}-${id}.bin`

export function lireNomFichier(nom: string): { collection: string; id: string } | null {
  const m = /^(surlignages|conversations)-([A-Za-z0-9_-]{1,80})\.bin$/.exec(nom)
  return m ? { collection: m[1], id: m[2] } : null
}

/**
 * Qui envoie, qui reçoit. Dates comparées à la seconde (précision des dates de fichier du Nextcloud). Un élément
 * distant inconnu ici est reçu ; un élément local absent du Nextcloud est envoyé.
 */
export function comparer(locaux: { id: string; maj: number }[], distants: { id: string; maj: number }[]): { envoyer: string[]; recevoir: string[] } {
  const s = (ms: number): number => Math.floor(ms / 1000)
  const loin = new Map(distants.filter((d) => ID.test(d.id)).map((d) => [d.id, s(d.maj)]))
  const ici = new Map(locaux.filter((l) => ID.test(l.id)).map((l) => [l.id, s(l.maj)]))
  const envoyer: string[] = []
  const recevoir: string[] = []
  for (const [id, m] of ici) {
    const d = loin.get(id)
    if (d === undefined || m > d) envoyer.push(id)
    else if (d > m) recevoir.push(id)
  }
  for (const id of loin.keys()) if (!ici.has(id)) recevoir.push(id)
  return { envoyer, recevoir }
}
