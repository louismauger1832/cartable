import { app, BrowserWindow, ipcMain, net } from 'electron'
import { CANAUX_WOLFRAM as C, type EtatWolfram } from '../../shared/wolfram'
import { expediteurValide } from '../ipc'
import log from '../journal'
import { ServiceWolfram } from './service'

/**
 * Wolfram|Alpha (jalon J5a), branchement Electron du service (service.ts). Chaque canal de `CANAUX_WOLFRAM` est validé
 * par `expediteurValide` : la fenêtre principale et les fenêtres outils (calculatrice) y ont droit, les fenêtres de
 * capture non. La clé ne quitte jamais ce processus ; les changements d'état vont à toutes les fenêtres de Cartable.
 */

let service: ServiceWolfram | null = null

/** Pour la synchronisation entre PC : la clé, ou null. */
export function sourceWolfram(): { lire(): unknown; appliquer(v: unknown): void } | null {
  const s = service
  if (!s) return null
  return {
    lire: () => s.cleEnregistree(),
    appliquer: (v) => {
      if (typeof v === 'string' && v) s.enregistrer(v)
      else s.oublier()
    }
  }
}

function diffuser(etat: EtatWolfram): void {
  for (const f of BrowserWindow.getAllWindows()) {
    if (!f.isDestroyed()) f.webContents.send(C.changement, etat)
  }
}

/** Retire « Error invoking remote method … » côté rendu : seul notre message lisible doit rester. */
function erreurLisible(e: unknown): Error {
  return new Error(e instanceof Error ? e.message : 'Erreur inconnue')
}

export function demarrerWolfram(principale: BrowserWindow): void {
  void principale
  if (service) return
  const s = new ServiceWolfram({
    dossier: app.getPath('userData'),
    // Pile réseau de Chromium (proxy système), depuis le principal seulement.
    recuperer: (url, init) => net.fetch(url, init),
    journal: { info: (m) => log.info(m), warn: (m) => log.warn(m) },
    surEtat: diffuser
  })
  service = s

  ipcMain.handle(C.etat, (e) => (expediteurValide(e) ? s.etat() : null))
  ipcMain.handle(C.enregistrer, (e, cle: unknown) => {
    if (!expediteurValide(e)) return null
    try {
      return s.enregistrer(cle)
    } catch (err) {
      throw erreurLisible(err)
    }
  })
  ipcMain.handle(C.oublier, (e) => (expediteurValide(e) ? s.oublier() : null))
  ipcMain.handle(C.tester, (e) => (expediteurValide(e) ? s.tester() : null))
  ipcMain.handle(C.demander, (e, question: unknown) => (expediteurValide(e) ? s.demander(question) : null))
}
