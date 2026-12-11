import { ipcRenderer } from 'electron'
import { ecouter } from './ecouter'
import { CANAUX_SERVEUR, type ApiServeur, type InstantaneServeur } from '../shared/serveur'

/** Partie « serveur » de window.cartable (jalon J2). Le jeton part vers le principal, il n'en revient jamais. */
export const apiServeur: ApiServeur = {
  instantane: () => ipcRenderer.invoke(CANAUX_SERVEUR.instantane),
  actualiser: () => ipcRenderer.invoke(CANAUX_SERVEUR.actualiser),
  surChangement: (rappel) => ecouter<InstantaneServeur>(CANAUX_SERVEUR.changement, rappel),
  surOuvrirPanneau: (rappel) => ecouter<void>(CANAUX_SERVEUR.ouvrirPanneau, () => rappel()),
  config: () => ipcRenderer.invoke(CANAUX_SERVEUR.config),
  enregistrerAdresse: (adresse: string) => ipcRenderer.invoke(CANAUX_SERVEUR.enregistrerAdresse, adresse),
  enregistrerJeton: (jeton: string) => ipcRenderer.invoke(CANAUX_SERVEUR.enregistrerJeton, jeton),
  effacerJeton: () => ipcRenderer.invoke(CANAUX_SERVEUR.effacerJeton),
  enregistrerFrequence: (secondes: number) => ipcRenderer.invoke(CANAUX_SERVEUR.enregistrerFrequence, secondes),
  tester: (adresse?: string) => ipcRenderer.invoke(CANAUX_SERVEUR.tester, adresse)
}
