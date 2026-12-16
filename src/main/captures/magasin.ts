import { randomUUID } from 'node:crypto'
import { MAX_CAPTURES, titreCapture, type DemandeCapture } from '../../shared/captures'

/**
 * Captures gardées EN MÉMOIRE dans le principal (jamais sur le disque) : identifiant opaque → image et infos.
 * Une capture vit tant que sa fenêtre est ouverte ; tout disparaît à la fermeture de Cartable.
 * Sans Electron : testé par vitest.
 */
export interface Capture {
  id: string
  png: Uint8Array
  largeur: number
  hauteur: number
  largeurCss: number
  hauteurCss: number
  nomPdf: string
  page: number
  titre: string
  google: boolean
  epinglee: boolean
  /** Identifiant du webContents de la fenêtre qui l'affiche (seule autorisée à la lire). */
  contenu: number | null
}

export class MagasinCaptures {
  private readonly captures = new Map<string, Capture>()

  constructor(private readonly max = MAX_CAPTURES) {}

  get taille(): number {
    return this.captures.size
  }

  plein(): boolean {
    return this.captures.size >= this.max
  }

  /** Enregistre une capture validée ; null si le nombre maximal de fenêtres est atteint. */
  ajouter(d: DemandeCapture): Capture | null {
    if (this.plein()) return null
    const id = randomUUID()
    const c: Capture = {
      id,
      png: d.png,
      largeur: d.largeur,
      hauteur: d.hauteur,
      largeurCss: d.largeurCss,
      hauteurCss: d.hauteurCss,
      nomPdf: d.nomPdf,
      page: d.page,
      titre: titreCapture(d.nomPdf, d.page),
      google: d.google,
      epinglee: true,
      contenu: null
    }
    this.captures.set(id, c)
    return c
  }

  lier(id: string, contenu: number): void {
    const c = this.captures.get(id)
    if (c) c.contenu = contenu
  }

  /** La capture `id`, seulement si elle est affichée par le webContents `contenu`. */
  pour(id: unknown, contenu: number): Capture | null {
    if (typeof id !== 'string') return null
    const c = this.captures.get(id)
    return c && c.contenu !== null && c.contenu === contenu ? c : null
  }

  retirer(id: string): void {
    const c = this.captures.get(id)
    if (!c) return
    // L'image n'est plus référencée : le ramasse-miettes la libère.
    c.png = new Uint8Array(0)
    this.captures.delete(id)
  }

  /** Identifiants des captures venant d'un PDF Google (à effacer à la déconnexion). */
  google(): string[] {
    return [...this.captures.values()].filter((c) => c.google).map((c) => c.id)
  }

  ids(): string[] {
    return [...this.captures.keys()]
  }
}
