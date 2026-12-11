import { dialog, ipcMain, type BrowserWindow, type IpcMainInvokeEvent } from 'electron'
import { readFile, stat } from 'node:fs/promises'
import { CANAUX_CONNECTEURS as C, type ResultatGoogle } from '../../shared/connecteurs'
import { expediteurValide } from '../ipc'
import { fenetresCachees } from '../mode'
import log from '../journal'
import { ErreurGoogle, versErreurGoogle } from './google/erreurs'
import { TAILLE_MAX_CLIENT } from './google/client'
import { sessionGoogle, testerGoogle } from './google'

/** Délai avant la vérification du jeton Google au démarrage : le lancement de Cartable passe d'abord. */
const DELAI_VERIFICATION_MS = 3000

/**
 * Onglet Connecteurs (jalon J3b-1), côté principal : canaux IPC de la carte Google (chaque message validé par
 * expediteurValide et limité à la fenêtre principale) et vérification de la connexion au démarrage.
 * Ni le fichier client ni aucun jeton ne sont renvoyés au rendu.
 */
export function demarrerConnecteurs(principale: BrowserWindow): void {
  const session = sessionGoogle()
  const valide = (e: IpcMainInvokeEvent): boolean =>
    expediteurValide(e) && !principale.isDestroyed() && e.sender === principale.webContents

  session.surChangement((etat) => {
    if (!principale.isDestroyed()) principale.webContents.send(C.googleChangement, etat)
  })

  const reussite = (): ResultatGoogle => ({ ok: true, etat: session.etat() })
  const echec = (e: unknown): ResultatGoogle => ({ ok: false, etat: session.etat(), erreur: versErreurGoogle(e).affichee() })

  ipcMain.handle(C.googleEtat, (e) => (valide(e) ? session.etat() : null))

  ipcMain.handle(C.googleImporterClient, async (e): Promise<ResultatGoogle | null> => {
    if (!valide(e)) return null
    const choix = await dialog.showOpenDialog(principale, {
      title: 'Importer le fichier client Google',
      buttonLabel: 'Importer',
      filters: [{ name: 'Fichier client Google (JSON)', extensions: ['json'] }],
      properties: ['openFile', 'dontAddToRecent']
    })
    const chemin = choix.filePaths[0]
    if (choix.canceled || !chemin) return { ok: false, etat: session.etat() }
    try {
      const infos = await stat(chemin)
      if (!infos.isFile() || infos.size > TAILLE_MAX_CLIENT) {
        throw new ErreurGoogle('client_invalide', { titre: 'Ce fichier n’est pas un fichier client Google.' })
      }
      await session.importerClient(await readFile(chemin, 'utf-8'))
      return reussite()
    } catch (err) {
      if (!(err instanceof ErreurGoogle)) log.warn(`Google : import du fichier client impossible (${String(err)})`)
      return echec(err)
    }
  })

  ipcMain.handle(C.googleOublierClient, async (e) => {
    if (!valide(e)) return null
    try {
      await session.oublierClient()
      return reussite()
    } catch (err) {
      return echec(err)
    }
  })

  ipcMain.handle(C.googleConnecter, async (e) => {
    if (!valide(e)) return null
    try {
      await session.connecter()
      return reussite()
    } catch (err) {
      return echec(err)
    }
  })

  ipcMain.handle(C.googleAnnuler, (e) => {
    if (valide(e)) session.annuler()
  })

  ipcMain.handle(C.googleDeconnecter, async (e): Promise<ResultatGoogle | null> => {
    if (!valide(e)) return null
    const revoque = await session.deconnecter()
    return revoque
      ? reussite()
      : {
          ok: true,
          etat: session.etat(),
          erreur: {
            code: 'reseau',
            titre: 'Déconnecté de ce PC',
            detail: 'Google n’a pas pu être prévenu (hors ligne ?) : l’accès sera retiré à l’expiration du jeton, ou depuis ton compte Google.'
          }
        }
  })

  ipcMain.handle(C.googleTester, (e) => (valide(e) ? testerGoogle() : null))

  // Modes capture / headless : aucun appel réseau au démarrage (l'IPC répond quand même).
  if (!fenetresCachees()) setTimeout(() => void session.verifier(), DELAI_VERIFICATION_MS)
}
