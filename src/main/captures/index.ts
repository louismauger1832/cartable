import { app, clipboard, ClipboardItem, dialog, ipcMain, nativeImage, type BrowserWindow, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  CANAUX_CAPTURES as C,
  MAX_CAPTURES,
  avecExtensionPng,
  nomFichierCapture,
  validerDemande,
  type ImageCapture,
  type ResultatCapture,
  type ResultatEnregistrement
} from '../../shared/captures'
import { suivreCompte, type CompteSuivi } from '../../shared/google'
import { expediteurCaptureValide, expediteurValide } from '../ipc'
import { etatGoogle, surChangementGoogle } from '../connecteurs/google'
import { creerFenetreCapture, tailleOrigineFenetre } from '../windows/capture'
import log from '../journal'
import { fenetresCachees } from '../mode'
import { MagasinCaptures, type Capture } from './magasin'

/**
 * Captures de zone du lecteur PDF (P1), processus principal.
 * - La fenêtre principale envoie le PNG (rendu par pdf.js) : il est vérifié (en-tête PNG, dimensions, taille) puis
 *   gardé EN MÉMOIRE sous un identifiant opaque ; une fenêtre flottante s'ouvre en cascade près du lecteur.
 * - Chaque fenêtre de capture ne peut lire, copier, enregistrer, épingler ou fermer QUE sa propre capture
 *   (expediteurValide + webContents lié à l'identifiant).
 * - Une capture disparaît à la fermeture de sa fenêtre, à la fermeture de Cartable (rien sur le disque) et, si elle
 *   vient d'un PDF Google, à la déconnexion de Google (ou au changement de compte).
 */
const magasin = new MagasinCaptures(MAX_CAPTURES)
const fenetres = new Map<string, BrowserWindow>()

function fermerCapture(id: string): void {
  const f = fenetres.get(id)
  if (f && !f.isDestroyed()) f.close()
  else magasin.retirer(id)
}

/** Capture de la fenêtre qui envoie le message, si l'identifiant est bien le sien. */
function captureDe(e: IpcMainEvent | IpcMainInvokeEvent, id: unknown): Capture | null {
  if (!expediteurCaptureValide(e)) return null
  return magasin.pour(id, e.sender.id)
}

function fenetreDe(c: Capture): BrowserWindow | null {
  const f = fenetres.get(c.id)
  return f && !f.isDestroyed() ? f : null
}

export function demarrerCaptures(principale: BrowserWindow): void {
  const dePrincipale = (e: IpcMainEvent | IpcMainInvokeEvent): boolean =>
    expediteurValide(e) && !principale.isDestroyed() && e.sender === principale.webContents

  ipcMain.handle(C.creer, (e, brut: unknown): ResultatCapture => {
    if (!dePrincipale(e)) return { ok: false, message: 'Capture refusée.' }
    const d = validerDemande(brut)
    if (!d) {
      log.warn('Capture : demande invalide refusée')
      return { ok: false, message: 'Capture illisible.' }
    }
    // L'image doit vraiment être un PNG décodable.
    const essai = nativeImage.createFromBuffer(Buffer.from(d.png.buffer, d.png.byteOffset, d.png.byteLength))
    const t = essai.getSize()
    if (essai.isEmpty() || t.width !== d.largeur || t.height !== d.hauteur) {
      log.warn('Capture : image non décodable refusée')
      return { ok: false, message: 'Capture illisible.' }
    }
    const rang = magasin.taille
    const c = magasin.ajouter(d)
    if (!c) return { ok: false, message: `Déjà ${MAX_CAPTURES} captures ouvertes : ferme-en une.` }
    // Mode caché (capture / headless) : jamais au premier plan.
    c.epinglee = !fenetresCachees()

    // Lecteur en coordonnées de l'écran : zone cliente de la fenêtre principale + rectangle du lecteur.
    const client = principale.getContentBounds()
    const fenetre = creerFenetreCapture({
      id: c.id,
      titre: c.titre,
      largeurCss: c.largeurCss,
      hauteurCss: c.hauteurCss,
      largeur: c.largeur,
      hauteur: c.hauteur,
      lecteurEcran: { x: client.x + d.lecteur.x, y: client.y + d.lecteur.y, width: d.lecteur.width, height: d.lecteur.height },
      rang
    })
    magasin.lier(c.id, fenetre.webContents.id)
    fenetres.set(c.id, fenetre)
    fenetre.on('closed', () => {
      fenetres.delete(c.id)
      magasin.retirer(c.id)
    })
    log.info(`Capture ouverte (${c.largeur}×${c.hauteur} px, ${Math.round(c.png.byteLength / 1024)} Ko, ${magasin.taille} ouverte(s))`)
    return { ok: true, id: c.id }
  })

  ipcMain.handle(C.image, (e, id: unknown): ImageCapture | null => {
    const c = captureDe(e, id)
    if (!c) return null
    return { png: c.png, largeur: c.largeur, hauteur: c.hauteur, titre: c.titre, epinglee: c.epinglee }
  })

  ipcMain.handle(C.copier, async (e, id: unknown): Promise<boolean> => {
    const c = captureDe(e, id)
    if (!c) return false
    try {
      // API du presse-papiers d'Electron 45 (asynchrone, modèle W3C) : l'image part en PNG, Windows la colle en image.
      await clipboard.write([new ClipboardItem({ 'image/png': new Blob([c.png as Uint8Array<ArrayBuffer>], { type: 'image/png' }) })])
      return true
    } catch (err) {
      log.warn('Capture : copie impossible', err)
      return false
    }
  })

  ipcMain.handle(C.enregistrer, async (e, id: unknown): Promise<ResultatEnregistrement> => {
    const c = captureDe(e, id)
    const f = c && fenetreDe(c)
    if (!c || !f) return 'erreur'
    const choix = await dialog.showSaveDialog(f, {
      title: 'Enregistrer la capture',
      buttonLabel: 'Enregistrer',
      defaultPath: join(app.getPath('pictures'), nomFichierCapture(c.nomPdf, c.page)),
      filters: [{ name: 'Image PNG', extensions: ['png'] }],
      properties: ['showOverwriteConfirmation']
    })
    if (choix.canceled || !choix.filePath) return 'annule'
    // La capture a pu être fermée pendant la boîte de dialogue.
    if (magasin.pour(id, e.sender.id) !== c) return 'annule'
    try {
      await writeFile(avecExtensionPng(choix.filePath), c.png)
      log.info('Capture enregistrée en PNG (dossier choisi par Louis)')
      return 'enregistre'
    } catch (err) {
      log.warn('Capture : enregistrement impossible', err)
      return 'erreur'
    }
  })

  ipcMain.on(C.fermer, (e, id: unknown) => {
    const c = captureDe(e, id)
    if (c) fermerCapture(c.id)
  })

  ipcMain.handle(C.epingler, (e, id: unknown, actif: unknown): boolean => {
    const c = captureDe(e, id)
    const f = c && fenetreDe(c)
    if (!c || !f) return false
    if (typeof actif === 'boolean') {
      c.epinglee = actif
      f.setAlwaysOnTop(actif)
    }
    return c.epinglee
  })

  ipcMain.on(C.tailleOrigine, (e, id: unknown) => {
    const c = captureDe(e, id)
    const f = c && fenetreDe(c)
    if (c && f) tailleOrigineFenetre(f, c.largeurCss, c.largeur, c.hauteur)
  })

  // Déconnexion de Google (ou autre compte) : les captures venues de ses PDF disparaissent.
  let compte: CompteSuivi = suivreCompte(undefined, etatGoogle()).compte
  surChangementGoogle((etat) => {
    const suivi = suivreCompte(compte, etat)
    compte = suivi.compte
    if (!suivi.change) return
    const ids = magasin.google()
    for (const id of ids) fermerCapture(id)
    if (ids.length) log.info(`Google déconnecté : ${ids.length} capture(s) fermée(s)`)
  })

  // Fermeture de Cartable : tout est oublié (les fenêtres se ferment avec l'appli).
  app.once('will-quit', () => {
    for (const id of magasin.ids()) magasin.retirer(id)
  })
}
