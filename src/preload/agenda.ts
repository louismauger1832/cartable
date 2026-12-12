import { ipcRenderer } from 'electron'
import { ecouter } from './ecouter'
import { CANAUX_AGENDA as C, type ApiAgenda, type EtatAgenda } from '../shared/agenda'

/** Partie « agenda » de window.cartable (Agenda, évaluations et Accueil, J3b-2 C). */
export const apiAgenda: ApiAgenda = {
  etat: () => ipcRenderer.invoke(C.etat),
  actualiser: (force) => ipcRenderer.invoke(C.actualiser, force),
  periode: (debut, fin) => ipcRenderer.invoke(C.periode, debut, fin),
  ajouter: (saisie) => ipcRenderer.invoke(C.ajouter, saisie),
  modifier: (id, saisie) => ipcRenderer.invoke(C.modifier, id, saisie),
  supprimer: (id) => ipcRenderer.invoke(C.supprimer, id),
  ouvrirPage: (page) => ipcRenderer.invoke(C.ouvrirPage, page),
  ouvrirGoogleAgenda: () => ipcRenderer.invoke(C.ouvrirGoogleAgenda),
  surChangement: (rappel) => ecouter<EtatAgenda>(C.changement, rappel)
}
