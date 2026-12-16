import { app, BrowserWindow, shell, type BrowserWindowConstructorOptions } from 'electron'
import { CANAUX } from '../../shared/ipc'
import { COULEURS } from '../../shared/constantes'
import { cheminIcone, cheminPreload, cheminRendu } from '../chemins'
import log from '../journal'
import { fenetresCachees } from '../mode'

/**
 * Crée une fenêtre Cartable : sans cadre, sécurisée, au thème graphite.
 * `preload` : « capture » pour les fenêtres de capture (P1), qui ont leur propre preload restreint.
 */
export function creerFenetre(nom: string, options: BrowserWindowConstructorOptions, preload: 'index' | 'capture' = 'index'): BrowserWindow {
  const fenetre = new BrowserWindow({
    frame: false,
    show: false,
    backgroundColor: COULEURS.fond,
    icon: cheminIcone(),
    autoHideMenuBar: true,
    paintWhenInitiallyHidden: true,
    ...options,
    webPreferences: {
      preload: cheminPreload(preload),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false,
      // Fenêtres cachées (capture / headless) SEULEMENT : rendu hors écran, sans jamais montrer la fenêtre
      // (une fenêtre simplement cachée voit ses animations ralenties à 1 image/s par Chromium).
      // Fenêtres normales : accélération GPU, synchronisées à l'écran (240 Hz visé), aucune limite de fréquence.
      offscreen: fenetresCachees(),
      backgroundThrottling: !fenetresCachees()
    }
  })
  // Hors écran, Chromium vise 60 images/s par défaut : on demande le maximum accepté (240) pour coller à l'écran de Louis.
  if (fenetresCachees()) fenetre.webContents.setFrameRate(240)

  // Aucune nouvelle fenêtre depuis le rendu : les liens http(s) s'ouvrent dans le navigateur.
  fenetre.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  // Le rendu ne quitte jamais sa page.
  fenetre.webContents.on('will-navigate', (evenement, url) => {
    if (url !== fenetre.webContents.getURL()) evenement.preventDefault()
  })

  fenetre.webContents.on('console-message', (details) => {
    if (details.level === 'error') log.error(`[rendu ${nom}] ${details.message}`)
    else if (details.level === 'warning') log.warn(`[rendu ${nom}] ${details.message}`)
  })
  fenetre.webContents.on('render-process-gone', (_e, raison) => {
    log.error(`[rendu ${nom}] processus arrêté : ${raison.reason} (code ${raison.exitCode})`)
  })
  fenetre.webContents.on('did-fail-load', (_e, code, description) => {
    log.error(`[rendu ${nom}] échec de chargement : ${code} ${description}`)
  })

  const envoyerAgrandie = (): void => {
    if (!fenetre.isDestroyed()) fenetre.webContents.send(CANAUX.fenetreChangementAgrandie, fenetre.isMaximized())
  }
  fenetre.on('maximize', envoyerAgrandie)
  fenetre.on('unmaximize', envoyerAgrandie)

  return fenetre
}

/** Montre la fenêtre quand elle est prête, sauf en mode caché (jamais affichée, jamais de focus). */
export function montrerQuandPrete(fenetre: BrowserWindow): void {
  if (fenetresCachees()) return
  fenetre.once('ready-to-show', () => fenetre.show())
}

/** Charge le rendu ; `hash` distingue les fenêtres outils (ex. « outil=calculatrice »). */
export function chargerRendu(fenetre: BrowserWindow, hash = ''): Promise<void> {
  // Le serveur de dev n'est jamais utilisé par la version empaquetée.
  const urlDev = app.isPackaged ? undefined : process.env['ELECTRON_RENDERER_URL']
  if (urlDev) return fenetre.loadURL(hash ? `${urlDev}#${hash}` : urlDev)
  return fenetre.loadFile(cheminRendu(), hash ? { hash } : undefined)
}
