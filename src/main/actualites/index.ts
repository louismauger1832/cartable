import type { BrowserWindow } from 'electron'
import type { Actualite } from '../../shared/actualites'

/**
 * Actualités de l'Accueil (jalon J6) : points d'accroche, à écrire par le travailleur « Accueil ».
 * Canaux de `CANAUX_ACTUALITES` (src/shared/actualites.ts), validés par `expediteurValide` ; liste gardée sur le PC
 * (chiffrée), sans doublon (id stable), 60 au plus, 30 jours au plus ; changements envoyés à toutes les fenêtres.
 */
export function demarrerActualites(principale: BrowserWindow): void {
  void principale
}

/**
 * Ajoute des actualités (appelé par le module École Directe pour une nouvelle note ou un changement d'emploi du
 * temps, et par la détection Gmail des professeurs absents). Un id déjà connu n'est pas ajouté deux fois.
 * Signature figée par l'engineer : ne pas la changer.
 */
export function ajouterActualites(nouvelles: Omit<Actualite, 'lue'>[]): void {
  void nouvelles
}
