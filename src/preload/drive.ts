import { ipcRenderer } from 'electron'
import { CANAUX_DRIVE as C, type ApiDrive } from '../shared/drive'

/** Partie « drive » de window.cartable (Drive (J3b-2 D)). Aucune requête Google ici : tout passe par le principal. */
export const apiDrive: ApiDrive = {
  cache: (demande) => ipcRenderer.invoke(C.cache, demande),
  lister: (demande) => ipcRenderer.invoke(C.lister, demande),
  ouvrir: (id) => ipcRenderer.invoke(C.ouvrir, id),
  ouvrirNavigateur: (id) => ipcRenderer.send(C.ouvrirNavigateur, id),
  ouvrirConnecteurs: () => ipcRenderer.send(C.ouvrirConnecteurs)
}
