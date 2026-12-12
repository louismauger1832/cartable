import { ipcRenderer, webUtils } from 'electron'
import { ecouter } from './ecouter'
import { CANAUX_NEXTCLOUD as C, type ApiNextcloud, type EtatCopies, type EtatEnvoi, type EtatNextcloud } from '../shared/nextcloud'

/** Partie « nextcloud » de window.cartable (Cloud, J3c). Toutes les requêtes partent du principal. */
export const apiNextcloud: ApiNextcloud = {
  etat: () => ipcRenderer.invoke(C.etat),
  connecter: (adresse) => ipcRenderer.invoke(C.connecter, adresse),
  annulerConnexion: () => ipcRenderer.invoke(C.annulerConnexion),
  deconnecter: () => ipcRenderer.invoke(C.deconnecter),
  tester: () => ipcRenderer.invoke(C.tester),
  surEtat: (rappel) => ecouter<EtatNextcloud>(C.etatChangement, rappel),

  lister: (dossier) => ipcRenderer.invoke(C.lister, dossier),
  ouvrir: (id) => ipcRenderer.invoke(C.ouvrir, id),
  enregistrer: (id) => ipcRenderer.invoke(C.enregistrer, id),
  ouvrirNavigateur: (id) => ipcRenderer.send(C.ouvrirNavigateur, id),
  creerDossier: (parent, nom) => ipcRenderer.invoke(C.creerDossier, parent, nom),
  renommer: (id, nom) => ipcRenderer.invoke(C.renommer, id, nom),
  deplacer: (id, vers) => ipcRenderer.invoke(C.deplacer, id, vers),
  resoudreConflit: (jeton, choix) => ipcRenderer.invoke(C.resoudreConflit, jeton, choix),
  demanderSuppression: (id) => ipcRenderer.invoke(C.demanderSuppression, id),
  supprimer: (jeton) => ipcRenderer.invoke(C.supprimer, jeton),

  choisirEtEnvoyer: (dossier, quoi) => ipcRenderer.invoke(C.choisirEtEnvoyer, dossier, quoi),
  // Le chemin n'existe que pour un fichier vraiment déposé ; il part vers le principal sans passer par la page.
  envoyerDepot: (dossier, fichiers) =>
    ipcRenderer.invoke(C.envoyerDepot, dossier, fichiers.map((f) => webUtils.getPathForFile(f)).filter((chemin) => chemin !== '')),
  envois: () => ipcRenderer.invoke(C.envois),
  repondreConflit: (envoi, question, choix, pourTous) => ipcRenderer.invoke(C.repondreConflit, envoi, question, choix, pourTous),
  annulerEnvoi: (envoi) => ipcRenderer.invoke(C.annulerEnvoi, envoi),
  reessayerEnvoi: (envoi) => ipcRenderer.invoke(C.reessayerEnvoi, envoi),
  fermerEnvoi: (envoi) => ipcRenderer.invoke(C.fermerEnvoi, envoi),
  surEnvois: (rappel) => ecouter<EtatEnvoi[]>(C.envoisChangement, rappel),

  copies: () => ipcRenderer.invoke(C.copies),
  listerCopies: (dossier) => ipcRenderer.invoke(C.listerCopies, dossier),
  verifierCopies: () => ipcRenderer.invoke(C.verifierCopies),
  ajouterCopie: (id, jeton) => ipcRenderer.invoke(C.ajouterCopie, id, jeton),
  mettreAJourCopie: (id, jeton) => ipcRenderer.invoke(C.mettreAJourCopie, id, jeton),
  annulerCopie: () => ipcRenderer.invoke(C.annulerCopie),
  retirerCopie: (id) => ipcRenderer.invoke(C.retirerCopie, id),
  ouvrirCopie: (id) => ipcRenderer.invoke(C.ouvrirCopie, id),
  enregistrerCopie: (id) => ipcRenderer.invoke(C.enregistrerCopie, id),
  copieNavigateur: (id) => ipcRenderer.send(C.copieNavigateur, id),
  recommencerCopies: () => ipcRenderer.invoke(C.recommencerCopies),
  surCopies: (rappel) => ecouter<EtatCopies>(C.copiesChangement, rappel),

  allerConnecteurs: () => ipcRenderer.send(C.allerConnecteurs)
}
