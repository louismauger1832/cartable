import { app, BrowserWindow, Notification } from 'electron'
import { autoUpdater } from 'electron-updater'
import { CANAUX } from '../shared/ipc'
import { ligneJournal } from '../shared/codes'
import type { EtatMaj } from '../shared/types'
import { cheminIcone } from './chemins'
import log from './journal'

/**
 * Mises à jour depuis GitHub Releases (electron-updater).
 * Empaquetée : vérification silencieuse au lancement, téléchargement en arrière-plan, notification Windows,
 * installation au clic sur « Redémarrer et installer ». En développement : désactivées.
 */

let etat: EtatMaj = { phase: 'inactive' }
let surNotificationCliquee: (() => void) | null = null
let initialisee = false

function publier(suivant: EtatMaj): void {
  etat = suivant
  for (const f of BrowserWindow.getAllWindows()) {
    if (!f.isDestroyed()) f.webContents.send(CANAUX.majChangement, etat)
  }
}

/** Traduit une erreur technique en phrase lisible, sans pile d'appels. */
export function messageErreur(erreur: unknown): string {
  const brut = erreur instanceof Error ? erreur.message : String(erreur)
  if (/ERR_INTERNET_DISCONNECTED|ERR_NAME_NOT_RESOLVED|ENOTFOUND|EAI_AGAIN|ERR_NETWORK|ECONNREFUSED|ETIMEDOUT|ERR_CONNECTION/i.test(brut)) {
    return 'Pas de connexion à Internet : nouvelle tentative au prochain lancement.'
  }
  if (/\b404\b|Cannot find latest|No published versions|Unable to find latest/i.test(brut)) {
    return 'Aucune version publiée lisible sur GitHub pour l’instant : nouvelle vérification au prochain lancement.'
  }
  if (/\b40[13]\b|rate limit/i.test(brut)) {
    return 'GitHub refuse la demande pour le moment : réessaie plus tard.'
  }
  return 'La vérification a échoué : réessaie plus tard.'
}

function heure(): string {
  return new Date().toISOString()
}

export function etatMaj(): EtatMaj {
  return etat
}

export function initialiserMaj(options: { verifierAuLancement: boolean; surNotification: () => void }): void {
  if (initialisee) return
  initialisee = true
  surNotificationCliquee = options.surNotification

  if (!app.isPackaged) {
    etat = { phase: 'desactivee', message: 'Mises à jour désactivées en développement' }
    return
  }

  // Journal sobre : une ligne par message (pas d'en-têtes HTTP ni de pile d'appels dans main.log).
  const premiereLigne = (m: unknown): string => (m instanceof Error ? m.message : String(m)).split(/\r?\n/)[0].trim()
  autoUpdater.logger = {
    info: (m?: unknown) => log.info(`[maj] ${premiereLigne(m)}`),
    warn: (m?: unknown) => log.warn(`[maj] ${premiereLigne(m)}`),
    error: (m?: unknown) => log.error(`[maj] ${premiereLigne(m)}`),
    debug: () => undefined
  }
  autoUpdater.autoDownload = true
  // L'installation se fait au clic sur « Redémarrer et installer » (contrat J1).
  autoUpdater.autoInstallOnAppQuit = false
  autoUpdater.allowPrerelease = false

  autoUpdater.on('checking-for-update', () => publier({ ...etat, phase: 'verification', message: undefined }))
  autoUpdater.on('update-not-available', () =>
    publier({ phase: 'a_jour', derniereVerification: heure() })
  )
  autoUpdater.on('update-available', (info) =>
    publier({ phase: 'disponible', version: info.version, progression: 0, derniereVerification: heure() })
  )
  autoUpdater.on('download-progress', (p) =>
    publier({ ...etat, phase: 'telechargement', progression: Math.round(p.percent) })
  )
  autoUpdater.on('update-downloaded', (info) => {
    publier({ ...etat, phase: 'prete', version: info.version, progression: 100 })
    notifier(info.version)
  })
  autoUpdater.on('error', (erreur) => {
    log.warn(ligneJournal('CAR-600', `[maj] état « erreur » affiché : ${messageErreur(erreur)}`))
    publier({ ...etat, phase: 'erreur', message: messageErreur(erreur), derniereVerification: heure() })
  })

  if (options.verifierAuLancement) {
    setTimeout(() => void verifierMaj(), 3000)
  }
}

export async function verifierMaj(): Promise<EtatMaj> {
  if (!app.isPackaged) return etat
  if (['verification', 'disponible', 'telechargement', 'prete'].includes(etat.phase)) return etat
  try {
    publier({ ...etat, phase: 'verification', message: undefined })
    await autoUpdater.checkForUpdates()
  } catch (erreur) {
    // L'évènement « error » a déjà publié l'état ; on s'assure seulement de ne jamais rester bloqué.
    if (etat.phase === 'verification') {
      publier({ ...etat, phase: 'erreur', message: messageErreur(erreur), derniereVerification: heure() })
    }
  }
  return etat
}

export function installerMaj(): void {
  if (etat.phase !== 'prete') return
  log.info(`Mises à jour : installation de ${etat.version ?? '?'} et redémarrage`)
  // Installation silencieuse (même dossier), puis relance de l'appli.
  setImmediate(() => autoUpdater.quitAndInstall(true, true))
}

function notifier(version: string): void {
  if (!Notification.isSupported()) return
  const n = new Notification({
    title: 'Mise à jour disponible',
    body: `Cartable ${version} est prête. Redémarrez l’appli depuis les Paramètres pour l’installer.`,
    icon: cheminIcone(),
    silent: false
  })
  n.on('click', () => surNotificationCliquee?.())
  n.show()
}
