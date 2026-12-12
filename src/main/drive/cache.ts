/**
 * Cache local de l'explorateur Drive (userData/drive-cache.chiffre, CHIFFRÉ) : affichage instantané au lancement et hors ligne.
 * Seulement des métadonnées (noms, dates, tailles), jamais de contenu ni de jeton. Lié au compte connecté : un
 * autre compte ne voit pas le cache du précédent ; il est effacé à la déconnexion. Logique testée (sans Electron).
 */
import { readFile, rename, rm, writeFile } from 'node:fs/promises'
import { ouvrir, sceller } from '../chiffrement'
import type { FichierDrive, ListeDrive, TypeFichier } from '../../shared/drive'
import { idDriveValide } from './telechargement'

export const VERSION_CACHE = 1
/** Nombre de listes gardées (les plus anciennes partent d'abord). */
export const MAX_LISTES = 80

export interface ContenuCache {
  version: number
  compte: string | null
  listes: Record<string, ListeDrive>
}

export const cacheVide = (compte: string | null): ContenuCache => ({ version: VERSION_CACHE, compte, listes: {} })

const TYPES: ReadonlySet<TypeFichier> = new Set<TypeFichier>([
  'dossier',
  'pdf',
  'document',
  'tableur',
  'presentation',
  'dessin',
  'formulaire',
  'image',
  'video',
  'audio',
  'archive',
  'texte',
  'raccourci',
  'autre'
])

const chaineOuNull = (v: unknown): v is string | null => v === null || typeof v === 'string'

function fichierValide(f: unknown): f is FichierDrive {
  if (!f || typeof f !== 'object') return false
  const o = f as Record<string, unknown>
  return (
    idDriveValide(o.id) &&
    typeof o.nom === 'string' &&
    typeof o.mimeType === 'string' &&
    TYPES.has(o.type as TypeFichier) &&
    chaineOuNull(o.date) &&
    (o.taille === null || (typeof o.taille === 'number' && Number.isFinite(o.taille))) &&
    chaineOuNull(o.proprietaire) &&
    typeof o.lisible === 'boolean' &&
    (o.dossierCible === null || idDriveValide(o.dossierCible))
  )
}

function listeValide(l: unknown): l is ListeDrive {
  if (!l || typeof l !== 'object') return false
  const o = l as Record<string, unknown>
  return Array.isArray(o.fichiers) && typeof o.misAJour === 'string' && typeof o.complet === 'boolean'
}

/** Contenu lu sur disque → cache utilisable pour `compte` (vide si illisible, d'une autre version ou d'un autre compte). */
export function analyserCache(brut: unknown, compte: string | null): ContenuCache {
  if (!brut || typeof brut !== 'object') return cacheVide(compte)
  const o = brut as Record<string, unknown>
  if (o.version !== VERSION_CACHE || o.compte !== compte || !o.listes || typeof o.listes !== 'object') return cacheVide(compte)
  const listes: Record<string, ListeDrive> = {}
  for (const [cle, l] of Object.entries(o.listes as Record<string, unknown>)) {
    if (!listeValide(l)) continue
    listes[cle] = { fichiers: l.fichiers.filter(fichierValide), misAJour: l.misAJour, complet: l.complet }
  }
  return { version: VERSION_CACHE, compte, listes }
}

/** Ajoute (ou remplace) une liste et garde les MAX_LISTES plus récentes. */
export function avecListe(cache: ContenuCache, cle: string, liste: ListeDrive, max = MAX_LISTES): ContenuCache {
  const listes = { ...cache.listes }
  delete listes[cle]
  listes[cle] = liste
  const cles = Object.keys(listes)
  if (cles.length > max) {
    const parAge = cles.sort((a, b) => Date.parse(listes[a].misAJour) - Date.parse(listes[b].misAJour))
    for (const c of parAge.slice(0, cles.length - max)) if (c !== cle) delete listes[c]
  }
  return { ...cache, listes }
}

/** Lecture et écriture du fichier de cache (écriture atomique : fichier temporaire puis renommage). */
export class CacheDrive {
  private contenu: ContenuCache | null = null
  private ecriture: Promise<void> = Promise.resolve()

  constructor(private readonly chemin: string) {}

  async charger(compte: string | null): Promise<ContenuCache> {
    if (this.contenu && this.contenu.compte === compte) return this.contenu
    let brut: unknown = null
    try {
      brut = JSON.parse(ouvrir(await readFile(this.chemin)))
    } catch {
      /* absent ou illisible : cache vide */
    }
    this.contenu = analyserCache(brut, compte)
    return this.contenu
  }

  async lire(compte: string | null, cle: string): Promise<ListeDrive | null> {
    return (await this.charger(compte)).listes[cle] ?? null
  }

  /**
   * Génération du cache : augmente à chaque effacement. Une liste demandée AVANT un effacement (déconnexion) ne doit
   * pas recréer le fichier : l'appelant passe la génération lue au début de sa demande.
   */
  get generation(): number {
    return this.gen
  }
  private gen = 0

  async ecrire(compte: string | null, cle: string, liste: ListeDrive, generation = this.gen): Promise<void> {
    if (generation !== this.gen) return
    const contenu = await this.charger(compte)
    if (generation !== this.gen) return
    this.contenu = avecListe(contenu, cle, liste)
    const instantane = JSON.stringify(this.contenu)
    // Écritures en file : jamais deux renommages croisés ; rien n'est écrit si un effacement est passé entre-temps.
    this.ecriture = this.ecriture.catch(() => undefined).then(async () => {
      if (generation !== this.gen) return
      const provisoire = `${this.chemin}.tmp`
      await writeFile(provisoire, sceller(instantane))
      if (generation !== this.gen) {
        await rm(provisoire, { force: true }).catch(() => undefined)
        return
      }
      await rename(provisoire, this.chemin)
    })
    return this.ecriture.catch(() => undefined)
  }

  async effacer(): Promise<void> {
    this.gen++
    this.contenu = null
    await this.ecriture.catch(() => undefined)
    await rm(this.chemin, { force: true }).catch(() => undefined)
  }
}
