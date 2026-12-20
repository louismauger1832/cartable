import type { ApiEcoleDirecte } from '../../../../shared/ecoledirecte'

/**
 * Accès protégé à window.cartable pour la fenêtre École Directe : le module principal peut ne pas être prêt (canal non
 * branché, exception) ; rien ici ne doit faire tomber la fenêtre.
 */

/** Partie École Directe de window.cartable, ou null si elle manque. */
export function apiED(): ApiEcoleDirecte | null {
  try {
    return window.cartable?.ecoleDirecte ?? null
  } catch {
    return null
  }
}

/** Appel protégé : toute exception (rejet IPC « No handler registered »…) devient null. */
export async function sur<T>(appel: () => Promise<T>): Promise<T | null> {
  try {
    return await appel()
  } catch {
    return null
  }
}

/**
 * Montre Paramètres dans la fenêtre principale. Moyen existant : `agenda.ouvrirPage('parametres')`, accepté depuis une
 * fenêtre outil (il envoie `navigation:aller` à la fenêtre principale). Il ne ramène pas la fenêtre principale au
 * premier plan et ne fait pas défiler jusqu'à la carte École Directe (voir « besoin hors périmètre »).
 */
export function ouvrirConnecteurs(): void {
  try {
    void window.cartable?.agenda?.ouvrirPage('parametres')?.catch(() => undefined)
  } catch {
    /* rien : le chemin reste écrit à l'écran */
  }
}
