import type { BrowserWindow } from 'electron'

/**
 * Wolfram|Alpha (jalon J5a) : point d'accroche appelé par `src/main/index.ts`, à écrire par le travailleur « Wolfram ».
 * Canaux de `CANAUX_WOLFRAM` (src/shared/wolfram.ts), chacun validé par `expediteurValide` (src/main/ipc.ts) ; les
 * fenêtres outils (calculatrice) y ont droit comme la principale. Clé chiffrée (`sceller` / `ouvrir`), requêtes par
 * `net.fetch`, changements d'état envoyés à toutes les fenêtres de Cartable.
 */
export function demarrerWolfram(principale: BrowserWindow): void {
  void principale
}
