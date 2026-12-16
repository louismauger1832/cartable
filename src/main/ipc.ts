import { app, BrowserWindow, ipcMain, type IpcMainEvent, type IpcMainInvokeEvent, type WebContents } from 'electron'
import { CANAUX } from '../shared/ipc'
import { estOutilId } from '../shared/outils'
import type { InfosApp } from '../shared/types'
import { ouvrirOutil } from './windows/outils'
import { etatMaj, installerMaj, verifierMaj } from './updater'
import { ecrireReglages, lireReglages } from './reglages'
import log from './journal'

/** N'accepte que les messages venant de nos propres pages (fichier local ou serveur de dev). */
/** Fenêtres de capture (P1) : elles n'ont droit qu'aux canaux des captures, jamais aux autres. */
const fenetresCapture = new WeakSet<WebContents>()
export function marquerFenetreCapture(wc: WebContents): void {
  fenetresCapture.add(wc)
}

function pageCartable(e: IpcMainEvent | IpcMainInvokeEvent): boolean {
  const url = e.senderFrame?.url ?? ''
  const urlDev = app.isPackaged ? undefined : process.env['ELECTRON_RENDERER_URL']
  const ok = url.startsWith('file://') || (urlDev !== undefined && url.startsWith(urlDev))
  if (!ok) log.warn(`IPC refusé depuis ${url}`)
  return ok
}

export function expediteurValide(e: IpcMainEvent | IpcMainInvokeEvent): boolean {
  if (fenetresCapture.has(e.sender)) {
    log.warn('IPC refusé depuis une fenêtre de capture')
    return false
  }
  return pageCartable(e)
}

/** Canaux des captures seulement : un message d'une fenêtre de capture, depuis une page de Cartable. */
export function expediteurCaptureValide(e: IpcMainEvent | IpcMainInvokeEvent): boolean {
  return fenetresCapture.has(e.sender) && pageCartable(e)
}

function fenetreDe(e: IpcMainEvent | IpcMainInvokeEvent): BrowserWindow | null {
  return BrowserWindow.fromWebContents(e.sender)
}

export function enregistrerIpc(options: { quitter: (fenetre: BrowserWindow) => void }): void {
  ipcMain.on(CANAUX.fenetreReduire, (e) => {
    if (expediteurValide(e)) fenetreDe(e)?.minimize()
  })
  ipcMain.on(CANAUX.fenetreBasculerAgrandir, (e) => {
    if (!expediteurValide(e)) return
    const f = fenetreDe(e)
    if (!f || !f.isMaximizable()) return
    if (f.isMaximized()) f.unmaximize()
    else f.maximize()
  })
  ipcMain.on(CANAUX.fenetreFermer, (e) => {
    if (!expediteurValide(e)) return
    const f = fenetreDe(e)
    if (f) options.quitter(f)
  })
  ipcMain.handle(CANAUX.fenetreEstAgrandie, (e) => (expediteurValide(e) ? Boolean(fenetreDe(e)?.isMaximized()) : false))

  ipcMain.handle(CANAUX.outilOuvrir, (e, id: unknown) => {
    if (!expediteurValide(e) || !estOutilId(id)) return
    ouvrirOutil(id)
  })

  ipcMain.handle(CANAUX.appInfos, (e): InfosApp | null => {
    if (!expediteurValide(e)) return null
    return {
      nom: app.getName(),
      version: app.getVersion(),
      electron: process.versions.electron,
      chrome: process.versions.chrome,
      empaquetee: app.isPackaged,
      compteurFps: process.env['CARTABLE_FPS']?.trim() === '1'
    }
  })

  ipcMain.handle(CANAUX.majEtat, (e) => (expediteurValide(e) ? etatMaj() : null))
  ipcMain.handle(CANAUX.majVerifier, (e) => (expediteurValide(e) ? verifierMaj() : null))
  ipcMain.handle(CANAUX.majInstaller, (e) => {
    if (expediteurValide(e)) installerMaj()
  })

  ipcMain.handle(CANAUX.reglagesLire, (e) => (expediteurValide(e) ? lireReglages() : null))
  ipcMain.handle(CANAUX.reglagesEcrire, (e, partiel: unknown) => (expediteurValide(e) ? ecrireReglages(partiel) : null))
}
