import { ipcRenderer } from 'electron'
import { ecouter } from './ecouter'
import { CANAUX_ACTUALITES as C, type Actualite, type ApiActualites } from '../shared/actualites'

/** Actualités de l'Accueil (J6) : simple relais vers le principal. */
export const apiActualites: ApiActualites = {
  lister: () => ipcRenderer.invoke(C.lister),
  marquerLues: (ids) => ipcRenderer.invoke(C.marquerLues, ids),
  surChangement: (rappel) => ecouter<Actualite[]>(C.changement, rappel)
}
