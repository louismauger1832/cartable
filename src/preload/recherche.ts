import { ipcRenderer } from 'electron'
import { CANAUX_RECHERCHE as C, type ApiRecherche } from '../shared/recherche'

/** Recherche globale (Ctrl K) : simple relais vers le principal. */
export const apiRecherche: ApiRecherche = {
  gmail: (texte) => ipcRenderer.invoke(C.gmail, texte),
  nextcloud: (texte) => ipcRenderer.invoke(C.nextcloud, texte)
}
