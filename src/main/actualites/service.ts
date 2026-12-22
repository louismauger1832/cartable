import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { ChiffrementIndisponible, ouvrir, sceller } from '../chiffrement'
import type { Actualite, TypeActualite } from '../../shared/actualites'
import type { PageId } from '../../shared/types'

/**
 * Actualités de l'Accueil (J6), logique sans Electron (testée par service.test.ts).
 * - liste gardée dans un fichier CHIFFRÉ (`sceller`) ; chiffrement indisponible : en mémoire seulement, jamais en clair ;
 * - id stable : un id déjà vu n'est jamais rajouté (ni relu comme « non lu »), même après être sorti de la liste ;
 * - 60 au plus, 30 jours au plus, les plus récentes d'abord ;
 * - chaque changement est annoncé par `surChangement` (diffusé à toutes les fenêtres par index.ts).
 */

export const MAX_ACTUALITES = 60
export const DUREE_MAX_MS = 30 * 24 * 3600 * 1000
/** Ids déjà vus retenus pour ne pas refaire une actualité sortie de la liste (bornés). */
export const MAX_IDS_CONNUS = 1000
const VERSION = 1

const TYPES: readonly TypeActualite[] = ['note', 'edt']
const SOURCES: readonly Actualite['source'][] = ['ecoledirecte']
const PAGES: readonly PageId[] = ['accueil', 'cours', 'gmail', 'agenda', 'drive', 'parametres']

export interface OptionsService {
  chemin: string
  maintenant?: () => number
  /** Journal : code CAR-6xx et message sans secret. */
  signaler?: (code: string, message: string) => void
  surChangement?: (liste: Actualite[]) => void
}

const texte = (v: unknown, max: number): string | null => {
  if (typeof v !== 'string') return null
  const t = v.replace(/\s+/g, ' ').trim()
  return t ? t.slice(0, max) : null
}

function lireCible(v: unknown): Actualite['cible'] | undefined {
  if (v === null) return null
  if (!v || typeof v !== 'object') return undefined
  const o = v as Record<string, unknown>
  if (o['outil'] === 'ecole-directe') return { outil: 'ecole-directe' }
  if (typeof o['page'] === 'string' && (PAGES as readonly string[]).includes(o['page'])) {
    return { page: o['page'] as PageId }
  }
  return undefined
}

/** Valide une actualité (venue d'un autre module ou du fichier) ; null si elle est mal formée. */
export function lireActualite(v: unknown, lueParDefaut = false): Actualite | null {
  if (!v || typeof v !== 'object') return null
  const o = v as Record<string, unknown>
  const id = texte(o['id'], 200)
  const titre = texte(o['titre'], 200)
  const type = o['type'] as TypeActualite
  const source = o['source'] as Actualite['source']
  const date = typeof o['date'] === 'string' ? o['date'] : ''
  const cible = lireCible(o['cible'])
  if (!id || !titre || !TYPES.includes(type) || !SOURCES.includes(source)) return null
  if (Number.isNaN(Date.parse(date)) || cible === undefined) return null
  return {
    id,
    type,
    source,
    titre,
    detail: texte(o['detail'], 500),
    date,
    cible,
    lue: typeof o['lue'] === 'boolean' ? o['lue'] : lueParDefaut
  }
}

interface IdConnu {
  id: string
  source: Actualite['source']
}

/** Id connu relu du fichier (objet `{ id, source }` ; ancienne forme : simple chaîne, source École Directe). */
function lireIdConnu(v: unknown): IdConnu | null {
  if (typeof v === 'string') return v ? { id: v, source: 'ecoledirecte' } : null
  if (!v || typeof v !== 'object') return null
  const o = v as Record<string, unknown>
  const source = o['source'] as Actualite['source']
  return typeof o['id'] === 'string' && o['id'] && SOURCES.includes(source) ? { id: o['id'], source } : null
}

export class ServiceActualites {
  private liste: Actualite[] = []
  /** Ids déjà vus avec leur source : la déconnexion d'un compte oublie aussi ceux sortis de la liste. */
  private connus: IdConnu[] = []
  private readonly maintenant: () => number
  /** Faux si le fichier n'a pas pu être écrit (chiffrement indisponible) : la liste vit en mémoire. */
  private persistant = true

  constructor(private readonly o: OptionsService) {
    this.maintenant = o.maintenant ?? Date.now
    this.charger()
  }

  /** Les plus récentes d'abord, 60 au plus, 30 jours au plus (copie). */
  lister(): Actualite[] {
    if (this.elaguer()) this.enregistrer()
    return this.liste.map((a) => ({ ...a }))
  }

  /** Ajoute les nouvelles (ids inconnus seulement). Renvoie le nombre réellement ajouté. */
  ajouter(nouvelles: readonly unknown[]): number {
    if (!Array.isArray(nouvelles)) return 0
    const vus = new Set(this.connus.map((c) => c.id))
    let n = 0
    for (const brute of nouvelles) {
      const a = lireActualite(brute, false)
      if (!a || vus.has(a.id)) continue
      // Toujours « non lue » à l'arrivée, quoi qu'en dise l'appelant (le contrat retire `lue`).
      a.lue = false
      vus.add(a.id)
      this.connus.push({ id: a.id, source: a.source })
      this.liste.push(a)
      n++
    }
    if (n === 0) return 0
    if (this.connus.length > MAX_IDS_CONNUS) this.connus = this.connus.slice(-MAX_IDS_CONNUS)
    this.elaguer()
    this.enregistrer()
    this.annoncer()
    return n
  }

  /** Marque lues les actualités données (toutes si `ids` est absent). */
  marquerLues(ids?: unknown): Actualite[] {
    const cibles = ids === undefined || ids === null ? null : Array.isArray(ids) ? new Set(ids.filter((x): x is string => typeof x === 'string')) : new Set<string>()
    let change = false
    for (const a of this.liste) {
      if (!a.lue && (cibles === null || cibles.has(a.id))) {
        a.lue = true
        change = true
      }
    }
    if (change) {
      this.enregistrer()
      this.annoncer()
    }
    return this.lister()
  }

  /** Retire toutes les actualités d'une source (déconnexion du compte : rien de l'ancien compte ne reste). */
  retirerSource(source: Actualite['source']): void {
    const avant = this.liste.length
    const connusAvant = this.connus.length
    this.liste = this.liste.filter((a) => a.source !== source)
    // Tous les ids de la source, y compris ceux déjà sortis de la liste : un autre compte repart de zéro.
    this.connus = this.connus.filter((c) => c.source !== source)
    if (this.liste.length !== avant || this.connus.length !== connusAvant) {
      this.enregistrer()
      this.annoncer()
    }
  }

  // ---------- interne ----------

  /** Trie, retire ce qui a plus de 30 jours et coupe à 60. Vrai si quelque chose a changé. */
  private elaguer(): boolean {
    const limite = this.maintenant() - DUREE_MAX_MS
    const avant = this.liste.length
    const gardees = this.liste
      .filter((a) => Date.parse(a.date) >= limite)
      .sort((a, b) => Date.parse(b.date) - Date.parse(a.date) || a.id.localeCompare(b.id))
      .slice(0, MAX_ACTUALITES)
    const change = gardees.length !== avant || gardees.some((a, i) => a !== this.liste[i])
    this.liste = gardees
    return change
  }

  private annoncer(): void {
    this.o.surChangement?.(this.lister())
  }

  private charger(): void {
    let octets: Buffer
    try {
      octets = readFileSync(this.o.chemin)
    } catch {
      return // Pas encore de fichier.
    }
    try {
      const brut = JSON.parse(ouvrir(octets)) as Record<string, unknown>
      if (brut['version'] !== VERSION) return
      const liste = Array.isArray(brut['liste']) ? brut['liste'] : []
      this.liste = liste.map((x) => lireActualite(x, true)).filter((a): a is Actualite => a !== null)
      const connus = (Array.isArray(brut['connus']) ? brut['connus'] : []).map(lireIdConnu).filter((c): c is IdConnu => c !== null)
      const parId = new Map<string, IdConnu>()
      for (const c of [...connus, ...this.liste.map((a) => ({ id: a.id, source: a.source }))]) if (!parId.has(c.id)) parId.set(c.id, c)
      this.connus = [...parId.values()].slice(-MAX_IDS_CONNUS)
      this.elaguer()
    } catch (e) {
      this.liste = []
      this.connus = []
      this.o.signaler?.('CAR-651', `Actualités : fichier illisible, liste repartie à zéro (${e instanceof Error ? e.name : 'erreur'})`)
    }
  }

  private enregistrer(): void {
    const chemin = this.o.chemin
    try {
      const contenu = sceller(JSON.stringify({ version: VERSION, liste: this.liste, connus: this.connus }))
      mkdirSync(dirname(chemin), { recursive: true })
      writeFileSync(`${chemin}.tmp`, contenu, { mode: 0o600 })
      renameSync(`${chemin}.tmp`, chemin)
      this.persistant = true
    } catch (e) {
      if (this.persistant) {
        const cause = e instanceof ChiffrementIndisponible ? 'chiffrement Windows indisponible' : ((e as NodeJS.ErrnoException).code ?? 'erreur d’écriture')
        this.o.signaler?.('CAR-650', `Actualités non enregistrées sur ce PC (${cause}) : gardées en mémoire`)
      }
      this.persistant = false
      try {
        rmSync(`${chemin}.tmp`, { force: true })
      } catch {
        // Rien de plus à faire.
      }
    }
  }
}
