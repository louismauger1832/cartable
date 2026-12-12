/**
 * Liste blanche du Cloud (logique pure, testée) : le rendu ne reçoit que des identifiants tirés au hasard, et ne peut
 * désigner que des éléments que le principal lui a servis. Un identifiant vaut pour un chemin ET une version : si le
 * fichier change, l'ancien identifiant garde la version que Louis a vue, et le serveur refusera d'y toucher.
 */
import { randomUUID } from 'node:crypto'
import { cleChemin, dansOuEgal, type Chemin } from './chemins'
import type { Infos } from './client'

export const MAX_IDS = 50_000

export class Registre {
  private parId = new Map<string, Infos>()
  private parVersion = new Map<string, string>()

  constructor(private readonly max = MAX_IDS) {}

  private cle(i: Infos): string {
    return `${cleChemin(i.chemin)}\n${i.etag ?? ''}\n${i.fileId ?? ''}\n${i.dossier ? 'd' : 'f'}`
  }

  /** Enregistre un élément servi au rendu et renvoie son identifiant. */
  noter(i: Infos): string {
    const cle = this.cle(i)
    const id = this.parVersion.get(cle) ?? randomUUID()
    // Réinséré : il redevient le plus récent.
    this.parId.delete(id)
    this.parId.set(id, i)
    this.parVersion.set(cle, id)
    for (const [ancien, infos] of this.parId) {
      if (this.parId.size <= this.max) break
      this.parId.delete(ancien)
      this.parVersion.delete(this.cle(infos))
    }
    return id
  }

  trouver(id: unknown): Infos | null {
    return typeof id === 'string' ? (this.parId.get(id) ?? null) : null
  }

  /** Après un renommage, un déplacement ou une suppression : plus rien ne désigne cet élément ni son contenu. */
  oublier(chemin: Chemin): void {
    for (const [id, i] of this.parId) {
      if (!dansOuEgal(i.chemin, chemin)) continue
      this.parId.delete(id)
      this.parVersion.delete(this.cle(i))
    }
  }

  vider(): void {
    this.parId.clear()
    this.parVersion.clear()
  }
}

const DUREE_JETON_MS = 5 * 60_000

/** Confirmations à usage unique : un jeton ne sert qu'une fois, et seulement pendant 5 minutes. */
export class Jetons<T> {
  private valeurs = new Map<string, { valeur: T; fin: number }>()

  constructor(private readonly maintenant: () => number = Date.now) {}

  creer(valeur: T): string {
    const t = this.maintenant()
    for (const [j, v] of this.valeurs) if (v.fin <= t) this.valeurs.delete(j)
    const jeton = randomUUID()
    this.valeurs.set(jeton, { valeur, fin: t + DUREE_JETON_MS })
    return jeton
  }

  prendre(jeton: unknown): T | null {
    if (typeof jeton !== 'string') return null
    const v = this.valeurs.get(jeton)
    this.valeurs.delete(jeton)
    return v && v.fin > this.maintenant() ? v.valeur : null
  }

  vider(): void {
    this.valeurs.clear()
  }
}
