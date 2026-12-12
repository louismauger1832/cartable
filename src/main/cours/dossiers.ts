import type { ErreurAffichee } from '../../shared/connecteurs'
import type { FichierDrive, ListeDrive } from '../../shared/drive'
import { analyserPageListe, planListe, urlListe } from '../drive/liste'
import { MIME_DOSSIER, analyserMetadonnees, idDriveValide, urlMetadonnees } from '../drive/telechargement'
import type { RequeteJson } from './recuperation'

/**
 * Dossiers Drive joints dans Classroom (sans Electron, testé), en lecture seule. Le rendu ne peut lister que les
 * dossiers joints dans les données Classroom visibles et leurs sous-dossiers, et n'ouvrir que les fichiers qu'ils
 * contiennent. Chaque identifiant servi reste rattaché au dossier joint dont il vient (sa racine) : si ce dossier
 * disparaît de Classroom, tout ce qui en venait est refusé.
 */

/** Plafond de mémoire : les identifiants les plus anciens partent d'abord (il suffit de rouvrir le dossier). */
export const MAX_SERVIS = 20_000

export const ERREUR_DOSSIER_INCONNU: ErreurAffichee = {
  code: 'inconnue',
  titre: 'Dossier introuvable',
  detail: 'Ce dossier ne fait pas partie de tes cours. Referme le devoir ou le support, puis rouvre-le.'
}

interface Servi {
  dossier: boolean
  racines: Set<string>
}

export interface SourceDossiers {
  /** Pièce jointe Drive présente dans les données Classroom visibles. */
  pieceConnue(id: string): boolean
  /** Pièce jointe que l'analyse a reconnue comme un dossier. */
  dossierJoint(id: string): boolean
  /** Change à la déconnexion ou au changement de compte : tout ce qui a été servi est alors oublié. */
  generation(): number
}

export class AccesDossiers {
  private servis = new Map<string, Servi>()
  private generation: number

  constructor(
    private readonly source: SourceDossiers,
    private readonly max = MAX_SERVIS
  ) {
    this.generation = source.generation()
  }

  private aJour(): void {
    const g = this.source.generation()
    if (g === this.generation) return
    this.servis.clear()
    this.generation = g
  }

  /** Dossiers joints (encore présents dans Classroom) d'où vient cet identifiant. */
  private racinesDe(id: string): string[] {
    this.aJour()
    const racines = [...(this.servis.get(id)?.racines ?? [])].filter((r) => this.source.pieceConnue(r))
    if (this.source.dossierJoint(id) && !racines.includes(id)) racines.push(id)
    return racines
  }

  peutLister(id: unknown): id is string {
    if (!idDriveValide(id)) return false
    const racines = this.racinesDe(id)
    return racines.length > 0 && (this.source.dossierJoint(id) || this.servis.get(id)?.dossier === true)
  }

  /** Élément contenu dans un dossier joint (les pièces jointes elles-mêmes sont vérifiées par le magasin). */
  peutOuvrir(id: unknown): id is string {
    return idDriveValide(id) && this.racinesDe(id).length > 0
  }

  private noter(id: string, dossier: boolean, racines: readonly string[]): void {
    const avant = this.servis.get(id)
    // Réinséré en dernier : c'est maintenant le plus récent.
    this.servis.delete(id)
    this.servis.set(id, { dossier: dossier || avant?.dossier === true, racines: new Set([...(avant?.racines ?? []), ...racines]) })
  }

  /** La pièce jointe `piece` s'est révélée être un dossier (ou un raccourci vers le dossier `dossier`). */
  declarerDossier(piece: string, dossier: string): void {
    this.aJour()
    if (this.source.pieceConnue(piece) && idDriveValide(dossier)) this.noter(dossier, true, [piece])
  }

  /** Enregistre ce que contient un dossier autorisé, juste avant de l'envoyer au rendu. */
  servir(parent: string, fichiers: readonly FichierDrive[]): void {
    const racines = this.racinesDe(parent)
    if (racines.length === 0) return
    for (const f of fichiers) {
      this.noter(f.id, f.type === 'dossier' && !f.dossierCible, racines)
      if (f.dossierCible) this.noter(f.dossierCible, true, racines)
    }
    for (const id of this.servis.keys()) {
      if (this.servis.size <= this.max) break
      this.servis.delete(id)
    }
  }
}

/** Contenu d'un dossier : sous-dossiers d'abord, puis l'ordre des noms (comme Drive), 1 000 éléments au plus. */
export async function listerContenuDossier(id: string, requete: RequeteJson, maintenant = new Date()): Promise<ListeDrive> {
  const plan = planListe({ espace: 'mon-drive', dossier: id, recherche: '' })
  const fichiers: FichierDrive[] = []
  let jeton: string | null = null
  for (let page = 0; page < plan.pagesMax; page++) {
    const r = analyserPageListe(await requete<unknown>(urlListe(plan, jeton)), 'mon-drive')
    fichiers.push(...r.fichiers)
    jeton = r.suivant
    if (!jeton) break
  }
  return { fichiers, misAJour: maintenant.toISOString(), complet: !jeton }
}

/** Identifiant du dossier si ce fichier Drive en est un (ou est un raccourci vers un dossier), sinon null. */
export async function dossierDe(id: string, requete: RequeteJson): Promise<string | null> {
  const meta = analyserMetadonnees(await requete<unknown>(urlMetadonnees(id)))
  if (!meta) return null
  if (meta.mimeType === MIME_DOSSIER) return meta.id
  return meta.raccourci?.mimeType === MIME_DOSSIER ? meta.raccourci.cible : null
}
