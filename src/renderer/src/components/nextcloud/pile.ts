/**
 * Boîtes et menus ouverts du Cloud, du plus ancien au plus récent (logique pure, testée) : seul celui du dessus réagit au
 * clavier, et une question qui surgit toute seule attend que la place soit libre.
 */
export class PileBoites {
  private readonly pile: symbol[] = []
  private readonly abonnes = new Set<() => void>()

  /** Ajoute une boîte au-dessus ; renvoie sa marque et la fonction qui la retire. */
  entrer(): { marque: symbol; sortir: () => void } {
    const marque = Symbol('boite')
    this.pile.push(marque)
    this.prevenir()
    return {
      marque,
      sortir: () => {
        const i = this.pile.indexOf(marque)
        if (i < 0) return
        this.pile.splice(i, 1)
        this.prevenir()
      }
    }
  }

  dessus(marque: symbol): boolean {
    return this.pile[this.pile.length - 1] === marque
  }

  nombre = (): number => this.pile.length

  abonner = (rappel: () => void): (() => void) => {
    this.abonnes.add(rappel)
    return () => {
      this.abonnes.delete(rappel)
    }
  }

  private prevenir(): void {
    for (const a of this.abonnes) a()
  }
}

/** Un bouton d'action reste inactif ce temps après son apparition : un clic parti avant ne peut pas tomber dessus. */
export const DELAI_ACTION_MS = 400

/** Clic à prendre en compte : bouton affiché depuis assez longtemps, et pas le deuxième clic d'un double clic. */
export function clicVoulu(apparuA: number, maintenant: number, rang: number): boolean {
  return maintenant - apparuA >= DELAI_ACTION_MS && rang < 2
}
