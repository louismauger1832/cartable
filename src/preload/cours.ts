import { ipcRenderer } from 'electron'
import { ecouter } from './ecouter'
import { CANAUX_COURS as C, type ApiCours, type DonneesCours, type EtatCours } from '../shared/cours'

/** Partie « cours » de window.cartable (Classroom natif, J3b-2 A). Les requêtes Google restent dans le principal. */
export const apiCours: ApiCours = {
  etat: () => ipcRenderer.invoke(C.etat),
  donnees: () => ipcRenderer.invoke(C.donnees),
  actualiser: (force) => ipcRenderer.invoke(C.actualiser, force === true),
  ouvrirDrive: (driveId) => ipcRenderer.invoke(C.ouvrirDrive, driveId),
  ouvrirLien: (url) => ipcRenderer.invoke(C.ouvrirLien, url),
  listerDossier: (dossierId) => ipcRenderer.invoke(C.listerDossier, dossierId),
  ouvrirDriveNavigateur: (driveId) => ipcRenderer.invoke(C.ouvrirDriveNavigateur, driveId),
  allerConnecteurs: () => ipcRenderer.send(C.allerConnecteurs),
  surEtat: (rappel) => ecouter<EtatCours>(C.changementEtat, rappel),
  surDonnees: (rappel) => ecouter<DonneesCours | null>(C.changementDonnees, rappel),
  choix: () => ipcRenderer.invoke(C.choix),
  choisir: (matiereId, id, oui) => ipcRenderer.invoke(C.choisir, matiereId, id, oui === true),
  surChoix: (rappel) => ecouter<string[]>(C.changementChoix, rappel)
}
