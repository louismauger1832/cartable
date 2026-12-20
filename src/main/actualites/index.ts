import { app, BrowserWindow, ipcMain } from 'electron'
import { join } from 'node:path'
import { CANAUX_ACTUALITES as C, type Actualite } from '../../shared/actualites'
import { signalerCode } from '../codes'
import { expediteurValide } from '../ipc'
import { ServiceActualites } from './service'

/**
 * Actualités de l'Accueil (jalon J6), branchement Electron du service (service.ts).
 * Canaux de `CANAUX_ACTUALITES`, validés par `expediteurValide` (fenêtre principale et fenêtres outils ; jamais les
 * fenêtres de capture) ; liste chiffrée dans `userData/actualites.chiffre`, sans doublon (id stable), 60 au plus,
 * 30 jours au plus ; chaque changement est envoyé à toutes les fenêtres. Aucune notification système.
 */

let service: ServiceActualites | null = null
/** Actualités reçues avant le démarrage (un autre module peut démarrer avant celui-ci). */
let enAttente: Omit<Actualite, 'lue'>[] = []
let sourcesARetirer: Actualite['source'][] = []

function diffuser(liste: Actualite[]): void {
  for (const f of BrowserWindow.getAllWindows()) {
    if (!f.isDestroyed()) f.webContents.send(C.changement, liste)
  }
}

export function demarrerActualites(principale: BrowserWindow): void {
  void principale
  if (service) return
  const s = new ServiceActualites({
    chemin: join(app.getPath('userData'), 'actualites.chiffre'),
    signaler: (code, message) => signalerCode(code, message),
    surChangement: diffuser
  })
  service = s
  for (const source of sourcesARetirer) s.retirerSource(source)
  sourcesARetirer = []
  if (enAttente.length) s.ajouter(enAttente)
  enAttente = []

  ipcMain.handle(C.lister, (e) => (expediteurValide(e) ? s.lister() : []))
  ipcMain.handle(C.marquerLues, (e, ids: unknown) => (expediteurValide(e) ? s.marquerLues(ids) : []))
}

/**
 * Ajoute des actualités (appelé par le module École Directe pour une nouvelle note ou un changement d'emploi du
 * temps, et par la détection Gmail des professeurs absents). Un id déjà connu n'est pas ajouté deux fois.
 * Signature figée par l'engineer : ne pas la changer.
 */
export function ajouterActualites(nouvelles: Omit<Actualite, 'lue'>[]): void {
  if (!Array.isArray(nouvelles) || nouvelles.length === 0) return
  if (service) service.ajouter(nouvelles)
  else enAttente = [...enAttente, ...nouvelles].slice(-200)
}

/**
 * Retire toutes les actualités d'une source : à appeler à la déconnexion du compte (Google pour « gmail », École
 * Directe pour « ecoledirecte »), pour que rien de l'ancien compte ne reste sur le PC.
 */
export function retirerActualites(source: Actualite['source']): void {
  if (service) service.retirerSource(source)
  else {
    enAttente = enAttente.filter((a) => a.source !== source)
    if (!sourcesARetirer.includes(source)) sourcesARetirer.push(source)
  }
}
