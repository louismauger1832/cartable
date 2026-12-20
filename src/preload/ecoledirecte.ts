import { ipcRenderer } from 'electron'
import { ecouter } from './ecouter'
import { CANAUX_ED as C, type ApiEcoleDirecte, type EtatED } from '../shared/ecoledirecte'

/** École Directe (J6) : simple relais vers le principal, qui valide chaque message. */
export const apiEcoleDirecte: ApiEcoleDirecte = {
  etat: () => ipcRenderer.invoke(C.etat),
  connecter: (identifiant, motDePasse) => ipcRenderer.invoke(C.connecter, identifiant, motDePasse),
  repondre: (reponse) => ipcRenderer.invoke(C.repondre, reponse),
  annuler: () => ipcRenderer.invoke(C.annuler),
  deconnecter: () => ipcRenderer.invoke(C.deconnecter),
  actualiser: () => ipcRenderer.invoke(C.actualiser),
  donnees: () => ipcRenderer.invoke(C.donnees),
  edt: (debut, fin) => ipcRenderer.invoke(C.edt, debut, fin),
  surChangement: (rappel) => ecouter<EtatED>(C.changement, rappel)
}
