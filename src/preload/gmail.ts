import { ipcRenderer } from 'electron'
import { ecouter } from './ecouter'
import { CANAUX_GMAIL as C, type ApiGmail, type ArbreGmail, type EtatGmail, type ListeFils } from '../shared/gmail'

/** Partie « gmail » de window.cartable (Gmail natif, J3b-2 B). */
export const apiGmail: ApiGmail = {
  etat: () => ipcRenderer.invoke(C.etat),
  surEtat: (rappel) => ecouter<EtatGmail>(C.etatChangement, rappel),
  dossiers: () => ipcRenderer.invoke(C.dossiers),
  surDossiers: (rappel) => ecouter<ArbreGmail>(C.dossiersChangement, rappel),
  fils: (dossierId) => ipcRenderer.invoke(C.fils, dossierId),
  plus: (dossierId) => ipcRenderer.invoke(C.plus, dossierId),
  surFils: (rappel) => ecouter<ListeFils>(C.filsChangement, rappel),
  lireFil: (filId) => ipcRenderer.invoke(C.lireFil, filId),
  marquer: (filId, lu) => ipcRenderer.invoke(C.marquer, filId, lu),
  afficherImages: (filId, messageId) => ipcRenderer.invoke(C.afficherImages, filId, messageId),
  ouvrirPieceJointe: (messageId, partId) => ipcRenderer.invoke(C.ouvrirPieceJointe, messageId, partId),
  enregistrerPieceJointe: (messageId, partId) => ipcRenderer.invoke(C.enregistrerPieceJointe, messageId, partId),
  ouvrirLien: (url) => ipcRenderer.send(C.ouvrirLien, url),
  ouvrirDansGmail: (filId) => ipcRenderer.send(C.ouvrirDansGmail, filId),
  actualiser: () => ipcRenderer.invoke(C.actualiser),
  allerConnecteurs: () => ipcRenderer.send(C.allerConnecteurs),
  nonLus: () => ipcRenderer.invoke(C.nonLus),
  surNonLus: (rappel) => ecouter<number | null>(C.nonLusChangement, rappel)
}
