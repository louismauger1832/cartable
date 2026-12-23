import { app, BrowserWindow, Menu } from 'electron'
import { rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import log from './journal'
import { APP_ID } from '../shared/constantes'
import { CANAUX } from '../shared/ipc'
import { creerFenetrePrincipale } from './windows/principale'
import { enregistrerIpc } from './ipc'
import { initialiserMaj } from './updater'
import { dossierCapture, lancerCapture } from './capture'
import { ecrireReglages } from './reglages'
import { fenetresCachees } from './mode'
import { effacerRestesEnClair } from './chiffrement'
import { demarrerServeur } from './serveur'
import { demarrerGoogle } from './google'
import { demarrerConnecteurs } from './connecteurs'
import { demarrerCours } from './cours'
import { demarrerGmail } from './gmail'
import { demarrerAgenda } from './agenda'
import { demarrerDrive } from './drive'
import { demarrerNextcloud } from './nextcloud'
import { demarrerCaptures } from './captures'
import { demarrerWolfram } from './wolfram'
import { demarrerEcoleDirecte } from './ecoledirecte'
import { demarrerActualites } from './actualites'
import { demarrerClaude } from './claude'
import { demarrerSynchro } from './synchro'
import { demarrerRecherche } from './recherche'

// Rendu sur la carte graphique (demande de Louis du 11/12/2026 : latence et fluidité à 240 Hz).
// Carte graphique « haute performance » même sur un PC à deux GPU, liste noire GPU de Chromium ignorée, tramage et
// copies faits par le GPU. La synchronisation verticale est gardée (pas de déchirure, cadence calée sur l'écran).
app.commandLine.appendSwitch('force_high_performance_gpu')
app.commandLine.appendSwitch('ignore-gpu-blocklist')
app.commandLine.appendSwitch('enable-gpu-rasterization')
app.commandLine.appendSwitch('enable-zero-copy')

const capture = dossierCapture()
if (capture) {
  // Mode capture : profil jetable, pour ne toucher ni aux réglages ni à la fenêtre retenus de Louis.
  const profil = join(tmpdir(), 'cartable-capture')
  rmSync(profil, { recursive: true, force: true })
  app.setPath('userData', profil)
}
let principale: BrowserWindow | null = null

// Une seule instance : relancer Cartable ramène la fenêtre existante.
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => montrerPrincipale())
  demarrer()
}

function montrerPrincipale(): BrowserWindow | null {
  if (!principale || principale.isDestroyed()) return null
  if (fenetresCachees()) return principale
  if (principale.isMinimized()) principale.restore()
  principale.show()
  principale.focus()
  return principale
}

/** Écrit dans le journal la carte graphique utilisée et l'état de l'accélération (preuve du rendu GPU). */
function journaliserGpu(): void {
  // L'état lu juste après « ready » est provisoire (le processus GPU n'a pas fini de démarrer) : on attend
  // les informations complètes du GPU avant de lire l'état de l'accélération.
  app
    .getGPUInfo('complete')
    .then((info) => {
      const i = info as {
        gpuDevice?: Array<{ active?: boolean; deviceString?: string; driverVersion?: string }>
        auxAttributes?: { glRenderer?: string }
      }
      const actif = i.gpuDevice?.find((d) => d.active)
      const etat = app.getGPUFeatureStatus()
      log.info(
        `GPU actif : ${actif?.deviceString ?? 'inconnu'} (pilote ${actif?.driverVersion ?? '?'}) ; ` +
          `rendu ${i.auxAttributes?.glRenderer ?? '?'}`
      )
      log.info(
        `GPU : composition ${etat.gpu_compositing}, tramage ${etat.rasterization}, ` +
          `WebGL ${etat.webgl}, décodage vidéo ${etat.video_decode}`
      )
    })
    .catch((e: unknown) => log.warn(`GPU : informations indisponibles (${String(e)})`))
}

function demarrer(): void {
  log.info(`Cartable ${app.getVersion()} : démarrage (Electron ${process.versions.electron}, empaquetée : ${app.isPackaged})`)
  if (capture) log.info(`Mode capture actif : ${capture}`)
  if (fenetresCachees()) log.info('Fenêtres cachées : aucune fenêtre ne sera affichée')

  // Nécessaire pour les notifications Windows (et cohérent avec appId d'electron-builder).
  app.setAppUserModelId(APP_ID)
  Menu.setApplicationMenu(null)

  app.whenReady().then(() => {
    // Avant toute session : plus rien de Google en clair sur le disque (restes des versions précédentes).
    try {
      const effaces = effacerRestesEnClair(app.getPath('userData'))
      if (effaces.length > 0) log.info(`Données Google non chiffrées effacées : ${effaces.join(', ')}`)
    } catch (e) {
      log.warn('Données Google non chiffrées : effacement incomplet', e)
    }
    journaliserGpu()
    enregistrerIpc({
      // Fermer la fenêtre principale quitte l'appli ; fermer un outil ne ferme que lui.
      quitter: (fenetre) => (fenetre === principale ? app.quit() : fenetre.close())
    })

    principale = creerFenetrePrincipale(!fenetresCachees())
    principale.on('closed', () => {
      principale = null
      app.quit()
    })

    demarrerServeur(principale)
    demarrerGoogle(principale)
    demarrerConnecteurs(principale)
    demarrerCours(principale)
    demarrerGmail(principale)
    demarrerAgenda(principale)
    demarrerDrive(principale)
    demarrerNextcloud(principale)
    demarrerCaptures(principale)
    demarrerWolfram(principale)
    demarrerActualites(principale)
    demarrerEcoleDirecte(principale)
    // Après Nextcloud, Wolfram, serveur et École Directe : la synchronisation lit et remplit leurs réglages.
    demarrerSynchro()
    demarrerRecherche()
    demarrerClaude(principale)

    initialiserMaj({
      verifierAuLancement: true,
      surNotification: () => {
        const f = montrerPrincipale()
        f?.webContents.send(CANAUX.navigationAller, 'parametres')
      }
    })

    if (capture) {
      // Curseur forcé pour que les captures le montrent, même si Windows réduit les animations.
      ecrireReglages({ curseurAnime: 'oui' })
      void lancerCapture(principale, capture)
    }
  })

  app.on('window-all-closed', () => app.quit())
  app.on('before-quit', () => log.info('Cartable : arrêt'))
}

// Toute fenêtre créée hérite des règles de sécurité de windows/commun.ts ; on refuse les webviews.
app.on('web-contents-created', (_e, contenu) => {
  contenu.on('will-attach-webview', (evenement) => evenement.preventDefault())
})

