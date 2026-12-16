import { ipcRenderer } from 'electron'
import { CANAUX_CAPTURES as C, type ApiCaptures, type ApiFenetreCapture } from '../shared/captures'

/** Fenêtre principale : envoyer une capture de zone du lecteur PDF (P1). */
export const apiCaptures: ApiCaptures = {
  creer: (demande) => ipcRenderer.invoke(C.creer, demande)
}

/**
 * Fenêtres de capture : SEULE API exposée (window.cartableCapture). Le principal n'accepte chaque message que de la
 * fenêtre qui affiche la capture demandée.
 */
export const apiFenetreCapture: ApiFenetreCapture = {
  image: (id) => ipcRenderer.invoke(C.image, id),
  copier: (id) => ipcRenderer.invoke(C.copier, id),
  enregistrer: (id) => ipcRenderer.invoke(C.enregistrer, id),
  fermer: (id) => ipcRenderer.send(C.fermer, id),
  epingler: (id, actif) => ipcRenderer.invoke(C.epingler, id, actif),
  tailleOrigine: (id) => ipcRenderer.send(C.tailleOrigine, id)
}
