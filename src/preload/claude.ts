import { ipcRenderer, webUtils } from 'electron'
import { ecouter } from './ecouter'
import { CANAUX_CLAUDE as C, type ApiClaude, type EtatClaude, type EvenementClaude } from '../shared/claude'

/** Claude professeur (J7) : simple relais vers le principal, qui valide chaque message. */
export const apiClaude: ApiClaude = {
  etat: () => ipcRenderer.invoke(C.etat),
  lister: () => ipcRenderer.invoke(C.lister),
  ouvrir: (id) => ipcRenderer.invoke(C.ouvrir, id),
  nouvelle: () => ipcRenderer.invoke(C.nouvelle),
  envoyer: (conversation, texte, pieces, mode) => ipcRenderer.invoke(C.envoyer, conversation, texte, pieces, mode),
  arreter: (conversation) => ipcRenderer.invoke(C.arreter, conversation),
  supprimer: (id) => ipcRenderer.invoke(C.supprimer, id),
  expliquerZone: (png, contexte, mode) => ipcRenderer.invoke(C.expliquerZone, png, contexte, mode),
  analyserPdf: (octets, contexte, action) => ipcRenderer.invoke(C.analyserPdf, octets, contexte, action),
  demander: (texte, mode, titre) => ipcRenderer.invoke(C.demander, texte, mode, titre),
  exporterPdf: (titre) => ipcRenderer.invoke(C.exporterPdf, titre),
  zones: (cle) => ipcRenderer.invoke(C.zones, cle),
  montrer: (conversation) => ipcRenderer.invoke(C.montrer, conversation),
  rechercher: (texte) => ipcRenderer.invoke(C.rechercher, texte),
  seConnecter: () => ipcRenderer.invoke(C.seConnecter),
  cheminFichier: (fichier) => {
    try {
      return webUtils.getPathForFile(fichier)
    } catch {
      return ''
    }
  },
  surEvenement: (rappel) => ecouter<EvenementClaude>(C.evenement, rappel),
  surChangement: (rappel) => ecouter<EtatClaude>(C.changement, rappel)
}
