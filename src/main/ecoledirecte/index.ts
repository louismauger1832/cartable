import type { BrowserWindow } from 'electron'

/**
 * École Directe (jalon J6) : point d'accroche appelé par `src/main/index.ts`, à écrire par le travailleur « ED ».
 * Canaux de `CANAUX_ED` (src/shared/ecoledirecte.ts), chacun validé par `expediteurValide` (src/main/ipc.ts).
 * Un seul client @blockshub/blocksdirecte pour toute l'appli ; identifiants, jeton et clés de double authentification
 * chiffrés (`sceller` / `ouvrir`) ; cache chiffré ; nouvelles notes et changements d'emploi du temps transmis au bloc
 * Actualités par `ajouterActualites` (src/main/actualites).
 */
export function demarrerEcoleDirecte(principale: BrowserWindow): void {
  void principale
}
