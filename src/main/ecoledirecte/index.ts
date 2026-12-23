import { app, BrowserWindow, ipcMain, net } from 'electron'
import { CANAUX_ED as C, type EtatED } from '../../shared/ecoledirecte'
import { ajouterActualites, retirerActualites } from '../actualites'
import { signalerCode } from '../codes'
import { expediteurValide } from '../ipc'
import { creerClientMaison } from './client'
import { ServiceED } from './service'

/**
 * École Directe (jalon J6), branchement Electron du service (service.ts). Chaque canal de `CANAUX_ED` est validé par
 * `expediteurValide` (fenêtre principale et fenêtres outils, pas les fenêtres de capture). Un seul client École
 * Directe maison pour toute l'appli, créé à la première requête (client.ts). Identifiants, jeton et clés de
 * double authentification ne quittent jamais ce processus ; les changements d'état vont à toutes les fenêtres.
 * Aucun minuteur : rien n'est lu sans une demande (fenêtre École Directe, « Actualiser », Agenda).
 */

let service: ServiceED | null = null

/** Pour la synchronisation entre PC. */
export function sourceEcoleDirecte(): { lire(): unknown; appliquer(v: unknown): Promise<void> } | null {
  const s = service
  return s ? { lire: () => s.exporter(), appliquer: (v) => s.importer(v) } : null
}

function diffuser(etat: EtatED): void {
  for (const f of BrowserWindow.getAllWindows()) {
    if (!f.isDestroyed()) f.webContents.send(C.changement, etat)
  }
}

export function demarrerEcoleDirecte(principale: BrowserWindow): void {
  void principale
  if (service) return
  const s = new ServiceED({
    dossier: app.getPath('userData'),
    // Client maison, pile réseau de Chromium (proxy système respecté).
    client: () => creerClientMaison((url, init) => net.fetch(url, init)),
    journal: (code, message) => {
      signalerCode(code, message)
    },
    surEtat: diffuser,
    ajouterActualites,
    retirerActualites: () => retirerActualites('ecoledirecte')
  })
  service = s

  ipcMain.handle(C.etat, (e) => (expediteurValide(e) ? s.etat() : null))
  ipcMain.handle(C.connecter, (e, identifiant: unknown, motDePasse: unknown) => (expediteurValide(e) ? s.connecter(identifiant, motDePasse) : null))
  ipcMain.handle(C.repondre, (e, reponse: unknown) => (expediteurValide(e) ? s.repondre(reponse) : null))
  ipcMain.handle(C.annuler, (e) => (expediteurValide(e) ? s.annuler() : null))
  ipcMain.handle(C.deconnecter, (e) => (expediteurValide(e) ? s.deconnecter() : null))
  ipcMain.handle(C.actualiser, (e) => (expediteurValide(e) ? s.actualiser() : null))
  ipcMain.handle(C.donnees, (e) => (expediteurValide(e) ? s.donnees() : null))
  ipcMain.handle(C.edt, (e, debut: unknown, fin: unknown) => (expediteurValide(e) ? s.edt(debut, fin) : null))
}
