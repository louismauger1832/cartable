import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { CANAUX } from '../shared/ipc'
import type { CartableApi, EtatMaj, OutilId, PageId, Reglages } from '../shared/types'

/** Abonne un rappel à un canal ; renvoie la fonction de désabonnement. */
function ecouter<T>(canal: string, rappel: (valeur: T) => void): () => void {
  const auditeur = (_e: IpcRendererEvent, valeur: T): void => rappel(valeur)
  ipcRenderer.on(canal, auditeur)
  return () => {
    ipcRenderer.removeListener(canal, auditeur)
  }
}

const api: CartableApi = {
  fenetre: {
    reduire: () => ipcRenderer.send(CANAUX.fenetreReduire),
    basculerAgrandir: () => ipcRenderer.send(CANAUX.fenetreBasculerAgrandir),
    fermer: () => ipcRenderer.send(CANAUX.fenetreFermer),
    estAgrandie: () => ipcRenderer.invoke(CANAUX.fenetreEstAgrandie),
    surChangementAgrandie: (rappel) => ecouter<boolean>(CANAUX.fenetreChangementAgrandie, rappel)
  },
  outils: {
    ouvrir: (id: OutilId) => ipcRenderer.invoke(CANAUX.outilOuvrir, id)
  },
  app: {
    infos: () => ipcRenderer.invoke(CANAUX.appInfos)
  },
  maj: {
    etat: () => ipcRenderer.invoke(CANAUX.majEtat),
    verifier: () => ipcRenderer.invoke(CANAUX.majVerifier),
    installer: () => ipcRenderer.invoke(CANAUX.majInstaller),
    surChangement: (rappel) => ecouter<EtatMaj>(CANAUX.majChangement, rappel)
  },
  reglages: {
    lire: () => ipcRenderer.invoke(CANAUX.reglagesLire),
    ecrire: (partiel: Partial<Reglages>) => ipcRenderer.invoke(CANAUX.reglagesEcrire, partiel),
    surChangement: (rappel) => ecouter<Reglages>(CANAUX.reglagesChangement, rappel)
  },
  navigation: {
    surAller: (rappel) => ecouter<PageId>(CANAUX.navigationAller, rappel)
  }
}

contextBridge.exposeInMainWorld('cartable', api)
