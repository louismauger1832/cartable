import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { ouvrir, sceller } from '../chiffrement'
import { estDateCivile, type EvenementAgenda, type Evaluation } from '../../shared/agenda'

/**
 * Cache local de l'onglet Agenda (`userData/agenda-cache.chiffre`, CHIFFRÉ) : affichage instantané au lancement et hors ligne.
 * Garde aussi l'identifiant de l'agenda « Évaluations (Cartable) » (sinon on le retrouve par son nom).
 * Aucun jeton ici : seulement des données d'agenda du compte connecté.
 */

export const VERSION_CACHE = 1

export interface DonneesAgenda {
  version: number
  /** Compte Google auquel appartiennent ces données (changement de compte = cache remis à zéro). */
  compte: string | null
  calendrierId: string | null
  evaluations: Evaluation[]
  matieres: string[]
  evenements: EvenementAgenda[]
  fenetre: { debut: string; fin: string } | null
  majLe: string | null
}

export function donneesVides(compte: string | null = null): DonneesAgenda {
  return { version: VERSION_CACHE, compte, calendrierId: null, evaluations: [], matieres: [], evenements: [], fenetre: null, majLe: null }
}

const chaine = (v: unknown): v is string => typeof v === 'string'

function lireEvaluationCache(v: unknown): Evaluation | null {
  if (!v || typeof v !== 'object') return null
  const o = v as Record<string, unknown>
  if (!chaine(o['id']) || !estDateCivile(o['date']) || !chaine(o['matiere']) || !chaine(o['intitule'])) return null
  return { id: o['id'], date: o['date'], matiere: o['matiere'], intitule: o['intitule'] }
}

function lireEvenementCache(v: unknown): EvenementAgenda | null {
  if (!v || typeof v !== 'object') return null
  const o = v as Record<string, unknown>
  if (!chaine(o['id']) || !chaine(o['titre']) || !estDateCivile(o['debut']) || !estDateCivile(o['fin'])) return null
  const e: EvenementAgenda = { id: o['id'], titre: o['titre'], debut: o['debut'], fin: o['fin'], journeeEntiere: o['journeeEntiere'] === true }
  if (chaine(o['heureDebut'])) e.heureDebut = o['heureDebut']
  if (chaine(o['heureFin'])) e.heureFin = o['heureFin']
  if (chaine(o['lieu'])) e.lieu = o['lieu']
  return e
}

/** Relit le contenu du fichier en ignorant tout ce qui est mal formé (jamais d'exception). */
export function analyserCache(texte: string): DonneesAgenda {
  let brut: unknown
  try {
    brut = JSON.parse(texte)
  } catch {
    return donneesVides()
  }
  if (!brut || typeof brut !== 'object') return donneesVides()
  const o = brut as Record<string, unknown>
  if (o['version'] !== VERSION_CACHE) return donneesVides()
  const liste = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
  const f = o['fenetre'] as Record<string, unknown> | null | undefined
  return {
    version: VERSION_CACHE,
    compte: chaine(o['compte']) ? o['compte'] : null,
    calendrierId: chaine(o['calendrierId']) && o['calendrierId'] ? o['calendrierId'] : null,
    evaluations: liste(o['evaluations']).map(lireEvaluationCache).filter((e): e is Evaluation => e !== null),
    matieres: liste(o['matieres']).filter(chaine),
    evenements: liste(o['evenements']).map(lireEvenementCache).filter((e): e is EvenementAgenda => e !== null),
    fenetre: f && estDateCivile(f['debut']) && estDateCivile(f['fin']) ? { debut: f['debut'], fin: f['fin'] } : null,
    majLe: chaine(o['majLe']) && !Number.isNaN(Date.parse(o['majLe'])) ? o['majLe'] : null
  }
}

export interface StockageCache {
  lire(): DonneesAgenda
  ecrire(d: DonneesAgenda): void
  /** Supprime le fichier (déconnexion de Google). */
  effacer(): void
}

export function creerStockageCache(chemin: string, avertir: (m: string) => void = () => undefined): StockageCache {
  return {
    lire() {
      try {
        return analyserCache(ouvrir(readFileSync(chemin)))
      } catch {
        return donneesVides()
      }
    },
    ecrire(d) {
      try {
        mkdirSync(dirname(chemin), { recursive: true })
        const temporaire = `${chemin}.tmp`
        writeFileSync(temporaire, sceller(JSON.stringify(d)), { mode: 0o600 })
        renameSync(temporaire, chemin)
      } catch (e) {
        avertir(`Agenda : cache non enregistré (${String(e)})`)
      }
    },
    effacer() {
      for (const f of [chemin, `${chemin}.tmp`]) {
        try {
          rmSync(f, { force: true })
        } catch (e) {
          avertir(`Agenda : cache non supprimé (${String(e)})`)
        }
      }
    }
  }
}
