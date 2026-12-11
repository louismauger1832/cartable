import { ipcRenderer } from 'electron'
import { ecouter } from './ecouter'
import { CANAUX_GOOGLE as C, type ApiGoogle, type EtatCompte, type EtatVue, type PdfOuvert, type TelechargementPdf } from '../shared/google'

/** Partie « google » de window.cartable (jalon J3). Les pages Google elles-mêmes n'ont AUCUN preload. */
export const apiGoogle: ApiGoogle = {
  disposer: (vue, rect) => ipcRenderer.send(C.disposer, vue, rect),
  etats: () => ipcRenderer.invoke(C.etats),
  surEtat: (rappel) => ecouter<EtatVue>(C.etatChangement, rappel),
  naviguer: (vue, action) => ipcRenderer.send(C.naviguer, vue, action),
  reessayer: (vue) => ipcRenderer.send(C.reessayer, vue),
  capturer: (vue) => ipcRenderer.invoke(C.capturer, vue),
  ouvrirDansNavigateur: (vue) => ipcRenderer.send(C.ouvrirDansNavigateur, vue),
  connexionNavigateur: () => ipcRenderer.send(C.connexionNavigateur),

  nonLus: () => ipcRenderer.invoke(C.nonLus),
  surNonLus: (rappel) => ecouter<number | null>(C.nonLusChangement, rappel),

  compte: () => ipcRenderer.invoke(C.compte),
  surCompte: (rappel) => ecouter<EtatCompte>(C.compteChangement, rappel),
  deconnecter: () => ipcRenderer.invoke(C.deconnecter),

  surPdf: (rappel) => ecouter<PdfOuvert>(C.pdfOuvert, rappel),
  surTelechargementPdf: (rappel) => ecouter<TelechargementPdf>(C.pdfTelechargement, rappel),
  lirePdf: (id) => ipcRenderer.invoke(C.pdfLire, id),
  ouvrirSourcePdf: (id) => ipcRenderer.send(C.pdfOuvrirSource, id),
  lireSurlignages: (cle) => ipcRenderer.invoke(C.surlignagesLire, cle),
  ecrireSurlignages: (cle, liste) => ipcRenderer.invoke(C.surlignagesEcrire, cle, liste),
  pleinEcran: (actif) => ipcRenderer.send(C.pleinEcran, actif),
  surPleinEcran: (rappel) => ecouter<boolean>(C.pleinEcranChangement, rappel)
}
