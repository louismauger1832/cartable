import { ipcRenderer } from 'electron'
import { ecouter } from './ecouter'
import { CANAUX_WOLFRAM as C, type ApiWolfram, type EtatWolfram } from '../shared/wolfram'

/** Wolfram|Alpha (J5a) : simple relais vers le principal, qui valide chaque message. */
export const apiWolfram: ApiWolfram = {
  etat: () => ipcRenderer.invoke(C.etat),
  enregistrer: (cle) => ipcRenderer.invoke(C.enregistrer, cle),
  oublier: () => ipcRenderer.invoke(C.oublier),
  tester: () => ipcRenderer.invoke(C.tester),
  demander: (question) => ipcRenderer.invoke(C.demander, question),
  surChangement: (rappel) => ecouter<EtatWolfram>(C.changement, rappel)
}
