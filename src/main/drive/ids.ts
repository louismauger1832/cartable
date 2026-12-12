/**
 * Liste blanche des identifiants Drive servis au rendu (logique pure, testée) : seuls les fichiers et dossiers que
 * le principal a lui-même renvoyés (listes, cache, recherche, récents) peuvent ensuite être ouverts, listés ou
 * montrés dans le navigateur. Un rendu compromis ne peut donc pas faire télécharger un fichier Drive arbitraire.
 * Liée au compte : vidée à la déconnexion et au changement de compte.
 */
import type { FichierDrive } from '../../shared/drive'
import { idDriveValide } from './telechargement'

/** Plafond de mémoire (une longue journée de navigation reste très en dessous) : les plus anciens partent d'abord. */
export const MAX_IDS_CONNUS = 50_000

export class IdsConnus {
  private ids = new Set<string>()
  private compte: string | null = null

  constructor(private readonly max = MAX_IDS_CONNUS) {}

  /** À appeler avant chaque usage : un autre compte que celui des ids enregistrés les efface. */
  pourCompte(compte: string | null): this {
    if (compte !== this.compte) {
      this.ids.clear()
      this.compte = compte
    }
    return this
  }

  /** Enregistre l'id et la cible (raccourci vers un dossier) de chaque fichier servi au rendu. */
  ajouter(fichiers: readonly FichierDrive[]): void {
    for (const f of fichiers) {
      this.noter(f.id)
      if (f.dossierCible) this.noter(f.dossierCible)
    }
    for (const id of this.ids) {
      if (this.ids.size <= this.max) break
      this.ids.delete(id)
    }
  }

  /** Un id servi de nouveau redevient le plus récent (un Set garde l'ordre d'insertion). */
  private noter(id: string): void {
    if (!idDriveValide(id)) return
    this.ids.delete(id)
    this.ids.add(id)
  }

  connu(id: unknown): id is string {
    return typeof id === 'string' && this.ids.has(id)
  }

  vider(): void {
    this.ids.clear()
    this.compte = null
  }

  get taille(): number {
    return this.ids.size
  }
}
