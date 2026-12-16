/**
 * File commune à toutes les requêtes du Cloud (logique pure, testée). Le serveur de Louis n'a que 8 processus PHP, dont un par
 * onglet Talk ouvert : Cartable n'en occupe jamais plus de 3, et le travail de fond (envois, téléchargements, vérifications)
 * jamais plus de 2, pour qu'une place reste libre pour ce que Louis demande à l'instant (naviguer, ouvrir, gérer).
 * Une requête qui attend part plus tard, une seule fois ; annulée pendant l'attente, elle ne part pas.
 */
import { ErreurNextcloud } from './erreurs'

export type Priorite = 'louis' | 'fond'

export const PLACES = 3
/** Places gardées pour les actions de Louis. */
export const RESERVEES = 1

interface Attente {
  priorite: Priorite
  partir: () => void
}

export class Limiteur {
  private enVol = 0
  private readonly attentes: Attente[] = []

  constructor(
    private readonly places = PLACES,
    private readonly reservees = RESERVEES
  ) {}

  get occupees(): number {
    return this.enVol
  }

  private libre(priorite: Priorite): boolean {
    return this.enVol < (priorite === 'louis' ? this.places : this.places - this.reservees)
  }

  /** Attend une place ; renvoie de quoi la rendre (une seule fois, même appelé deux fois). */
  async prendre(priorite: Priorite, signal?: AbortSignal): Promise<() => void> {
    if (signal?.aborted) throw new ErreurNextcloud('annule')
    if (this.libre(priorite) && !this.attentes.some((a) => a.priorite === 'louis' || priorite === 'fond')) {
      this.enVol++
    } else {
      await new Promise<void>((partir, renoncer) => {
        const attente: Attente = {
          priorite,
          partir: () => {
            signal?.removeEventListener('abort', abandon)
            partir()
          }
        }
        const abandon = (): void => {
          const i = this.attentes.indexOf(attente)
          if (i < 0) return
          this.attentes.splice(i, 1)
          renoncer(new ErreurNextcloud('annule'))
        }
        this.attentes.push(attente)
        signal?.addEventListener('abort', abandon, { once: true })
      })
    }
    let rendue = false
    return () => {
      if (rendue) return
      rendue = true
      this.enVol--
      this.servir()
    }
  }

  /** Les demandes de Louis passent d'abord ; chaque groupe dans l'ordre d'arrivée. */
  private servir(): void {
    for (;;) {
      const i = this.attentes.findIndex((a) => a.priorite === 'louis' && this.libre('louis'))
      const j = i >= 0 ? i : this.attentes.findIndex((a) => a.priorite === 'fond' && this.libre('fond'))
      if (j < 0) return
      const [a] = this.attentes.splice(j, 1)
      this.enVol++
      a.partir()
    }
  }
}
