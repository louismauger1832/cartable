import { ipcRenderer } from 'electron'
import { ecouter } from './ecouter'
import { CANAUX_CONNECTEURS as C, type ApiConnecteurs, type EtatGoogle } from '../shared/connecteurs'

/** Partie « connecteurs » de window.cartable (jalon J3b-1). Aucun jeton ni secret ne revient du principal. */
export const apiConnecteurs: ApiConnecteurs = {
  google: {
    etat: () => ipcRenderer.invoke(C.googleEtat),
    importerClient: () => ipcRenderer.invoke(C.googleImporterClient),
    oublierClient: () => ipcRenderer.invoke(C.googleOublierClient),
    connecter: () => ipcRenderer.invoke(C.googleConnecter),
    annuler: () => ipcRenderer.invoke(C.googleAnnuler),
    deconnecter: () => ipcRenderer.invoke(C.googleDeconnecter),
    tester: () => ipcRenderer.invoke(C.googleTester),
    surChangement: (rappel) => ecouter<EtatGoogle>(C.googleChangement, rappel)
  }
}
