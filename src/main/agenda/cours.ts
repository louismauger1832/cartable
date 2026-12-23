import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { ouvrir } from '../chiffrement'
import { partiesParis, type DevoirASuivre } from '../../shared/agenda'
import { cleDevoir, etatDuRendu, FICHIER_CACHE_COURS, VERSION_CACHE_COURS, type Devoir, type Matiere } from '../../shared/cours'

/**
 * Devoirs Classroom pour le cadre « À suivre » de l'Accueil : lus en LECTURE SEULE dans le cache du module Cours
 * (`userData/cours-cache.chiffre`, format `CacheCours` publié par le travailleur A dans src/shared/cours.ts). Aucun fichier
 * de Cours n'est modifié ; aucune requête Google n'est faite ici. Cache absent, illisible, d'une autre version ou
 * d'un autre compte → null (l'Accueil n'affiche alors que les évaluations).
 */

const tableau = (v: unknown): v is unknown[] => Array.isArray(v)

/** Devoirs choisis par Louis, « à faire » avec une échéance, mis en forme (logique pure, testée). */
export function devoirsDepuisCacheCours(brut: unknown, compte: string | null, maintenant: Date, choix: ReadonlySet<string>): DevoirASuivre[] | null {
  if (!brut || typeof brut !== 'object') return null
  const c = brut as { version?: unknown; compte?: unknown; donnees?: { matieres?: unknown; devoirs?: unknown } }
  if (c.version !== VERSION_CACHE_COURS || !c.donnees) return null
  if (typeof c.compte === 'string' && compte && c.compte !== compte) return null
  const { matieres, devoirs } = c.donnees
  if (!tableau(matieres) || !tableau(devoirs)) return null

  const noms = new Map<string, string>()
  for (const m of matieres as Partial<Matiere>[]) {
    if (m && typeof m.id === 'string' && typeof m.nom === 'string') noms.set(m.id, m.nom)
  }
  const resultat: DevoirASuivre[] = []
  for (const d of devoirs as Partial<Devoir>[]) {
    if (!d || typeof d.id !== 'string' || typeof d.titre !== 'string') continue
    if (typeof d.matiereId !== 'string' || !choix.has(cleDevoir({ matiereId: d.matiereId, id: d.id }))) continue
    if (typeof d.echeance !== 'number' || !Number.isFinite(d.echeance)) continue
    const rendu = d.rendu && typeof d.rendu === 'object' ? d.rendu : null
    if (etatDuRendu({ echeance: d.echeance, rendu }, maintenant.getTime()) !== 'a_faire') continue
    const p = partiesParis(new Date(d.echeance))
    resultat.push({
      id: d.id,
      titre: d.titre.trim() || '(sans titre)',
      matiere: noms.get(d.matiereId) ?? '',
      echeance: p.date,
      ...(d.echeanceHeure === true ? { heure: p.heure } : {}),
      ...(typeof d.lien === 'string' && d.lien ? { lien: d.lien } : {})
    })
  }
  return resultat
}

export async function lireDevoirsCours(dossierUtilisateur: string, compte: string | null, maintenant: Date, choix: readonly string[]): Promise<DevoirASuivre[] | null> {
  try {
    const texte = ouvrir(await readFile(join(dossierUtilisateur, FICHIER_CACHE_COURS)))
    return devoirsDepuisCacheCours(JSON.parse(texte), compte, maintenant, new Set(choix))
  } catch {
    return null
  }
}
