import { contextBridge, ipcRenderer } from 'electron'
import { ecouter } from './ecouter'
import { apiServeur } from './serveur'
import { apiGoogle } from './google'
import { apiCours } from './cours'
import { apiGmail } from './gmail'
import { apiAgenda } from './agenda'
import { apiDrive } from './drive'
import { apiConnecteurs } from './connecteurs'
import { apiNextcloud } from './nextcloud'
import { apiCaptures } from './captures'
import { apiWolfram } from './wolfram'
import { apiEcoleDirecte } from './ecoledirecte'
import { apiActualites } from './actualites'
import { apiClaude } from './claude'
import { apiRecherche } from './recherche'
import { CANAUX } from '../shared/ipc'
import type { CartableApi, EtatMaj, OutilId, PageId, Reglages } from '../shared/types'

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
  },
  serveur: apiServeur,
  google: apiGoogle,
  cours: apiCours,
  gmail: apiGmail,
  agenda: apiAgenda,
  drive: apiDrive,
  connecteurs: apiConnecteurs,
  nextcloud: apiNextcloud,
  captures: apiCaptures,
  wolfram: apiWolfram,
  ecoleDirecte: apiEcoleDirecte,
  actualites: apiActualites,
  claude: apiClaude,
  recherche: apiRecherche
}

// Les fenêtres de capture (P1) ont leur propre preload (capture.ts) : celui-ci n'y est jamais chargé.
contextBridge.exposeInMainWorld('cartable', api)
