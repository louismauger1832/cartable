import { app } from 'electron'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { cleDevoir } from '../../shared/cours'

/**
 * Devoirs que Louis a choisis lui-même comme « à rendre » (23/12/2026). Les professeurs publient souvent un cours avec
 * une partie à rendre qui n'est jamais rendue : rien n'est donc à rendre tant que Louis ne l'a pas choisi.
 * Fichier : userData/devoirs-choisis.json, seulement des identifiants Classroom (« matière/devoir »), aucun contenu.
 */
export const FICHIER_CHOIX = 'devoirs-choisis.json'
export const MAX_CHOIX = 3000
const CLE = /^[\w-]{1,64}\/[\w-]{1,64}$/

export function choixValides(brut: unknown): string[] {
  if (!Array.isArray(brut)) return []
  return [...new Set(brut.filter((c): c is string => typeof c === 'string' && CLE.test(c)))].sort().slice(0, MAX_CHOIX)
}

export class ChoixDevoirs {
  private memoire: string[] | null = null
  private readonly rappels = new Set<(choix: string[]) => void>()

  constructor(private readonly fichier: () => string) {}

  lire(): string[] {
    if (this.memoire) return this.memoire
    try {
      this.memoire = choixValides(JSON.parse(readFileSync(this.fichier(), 'utf8')))
    } catch {
      this.memoire = []
    }
    return this.memoire
  }

  /** Remplace toute la liste (synchronisation entre PC). Lève une erreur si le disque refuse. */
  remplacer(brut: unknown): string[] {
    const choix = choixValides(brut)
    const f = this.fichier()
    mkdirSync(dirname(f), { recursive: true })
    writeFileSync(`${f}.tmp`, JSON.stringify(choix), 'utf8')
    renameSync(`${f}.tmp`, f)
    this.memoire = choix
    for (const r of this.rappels) r(choix)
    return choix
  }

  choisir(matiereId: unknown, id: unknown, oui: unknown): string[] {
    if (typeof matiereId !== 'string' || typeof id !== 'string') return this.lire()
    const cle = cleDevoir({ matiereId, id })
    const sans = this.lire().filter((c) => c !== cle)
    return this.remplacer(oui === true ? [...sans, cle] : sans)
  }

  surChangement(rappel: (choix: string[]) => void): () => void {
    this.rappels.add(rappel)
    return () => this.rappels.delete(rappel)
  }
}

/** Choix de ce PC, partagés par Cours, l'Accueil (agenda) et la synchronisation. */
export const choixDevoirs = new ChoixDevoirs(() => join(app.getPath('userData'), FICHIER_CHOIX))
