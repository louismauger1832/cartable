import { app, dialog, ipcMain, net, shell, type BrowserWindow, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron'
import { statfs } from 'node:fs/promises'
import { networkInterfaces } from 'node:os'
import { join } from 'node:path'
import { CANAUX } from '../../shared/ipc'
import { CANAUX_NEXTCLOUD as C } from '../../shared/nextcloud'
import { annoncerOuverturePdf, ouvrirPdfOctets, signalerEchecPdf } from '../google/pdf'
import { nettoyerNomFichier } from '../google/liens'
import { expediteurValide } from '../ipc'
import log from '../journal'
import { surTailnet } from '../serveur/reseau'
import { ServiceNextcloud } from './service'

/**
 * Cloud (J3c), processus principal : branche le service sur Electron. Chaque message est validé par `expediteurValide` et
 * limité à la fenêtre principale. Rien n'est demandé au Nextcloud au lancement (règle de Louis du 12/12/2026).
 */
let serviceCourant: ServiceNextcloud | null = null

/** Pour la synchronisation des connecteurs entre PC : le compte connecté et son client (null avant le démarrage). */
export function nextcloudPourSynchro(): ServiceNextcloud['connexion'] | null {
  return serviceCourant ? serviceCourant.connexion : null
}

/** Recherche globale (Ctrl K) dans le Nextcloud connecté. */
export function nextcloudRecherche(texte: string): ReturnType<ServiceNextcloud['rechercher']> {
  return serviceCourant ? serviceCourant.rechercher(texte) : Promise.resolve([])
}

export function demarrerNextcloud(principale: BrowserWindow): void {
  const versRendu = (canal: string, valeur: unknown): void => {
    if (!principale.isDestroyed()) principale.webContents.send(canal, valeur)
  }
  const service = new ServiceNextcloud({
    dossier: app.getPath('userData'),
    journal: { info: (m) => log.info(m), warn: (m) => log.warn(m) },
    // Pile réseau de Chromium (proxy système) ; https obligatoire : voir adresse.ts.
    recuperer: (url, init) => net.fetch(url, init),
    ouvrirNavigateur: (url) => shell.openExternal(url),
    surTailnet: () => surTailnet(networkInterfaces()),
    placeLibre: async (dossier) => {
      const s = await statfs(dossier)
      return s.bavail * s.bsize
    },
    lecteur: {
      annoncer: () => annoncerOuverturePdf('classroom'),
      ouvrir: (octets, infos) => ouvrirPdfOctets(octets, { ...infos, origine: 'classroom' }),
      echec: (e, ticket) => signalerEchecPdf('classroom', e, ticket)
    },
    demanderDestination: async (nom) => {
      const choix = await dialog.showSaveDialog(principale, {
        title: 'Enregistrer sous…',
        buttonLabel: 'Enregistrer',
        defaultPath: join(app.getPath('downloads'), nettoyerNomFichier(nom) ?? 'Fichier')
      })
      return choix.canceled || !choix.filePath ? null : choix.filePath
    },
    surEtat: (etat) => versRendu(C.etatChangement, etat),
    surCopies: (etat) => versRendu(C.copiesChangement, etat),
    surEnvois: (envois) => versRendu(C.envoisChangement, envois)
  })
  serviceCourant = service

  const valide = (e: IpcMainEvent | IpcMainInvokeEvent): boolean =>
    expediteurValide(e) && !principale.isDestroyed() && e.sender === principale.webContents
  const repondre = (canal: string, f: (...args: unknown[]) => unknown): void => {
    ipcMain.handle(canal, (e, ...args: unknown[]) => (valide(e) ? f(...args) : null))
  }
  const ecouter = (canal: string, f: (...args: unknown[]) => void): void => {
    ipcMain.on(canal, (e, ...args: unknown[]) => {
      if (valide(e)) f(...args)
    })
  }

  repondre(C.etat, () => service.connexion.etat())
  repondre(C.connecter, (adresse) => service.connecter(adresse))
  repondre(C.annulerConnexion, () => service.connexion.annuler())
  repondre(C.deconnecter, () => service.deconnecter())
  repondre(C.tester, () => service.connexion.tester())

  repondre(C.lister, (dossier) => service.lister(dossier))
  repondre(C.ouvrir, (id) => service.ouvrir(id))
  repondre(C.enregistrer, (id) => service.enregistrer(id))
  ecouter(C.ouvrirNavigateur, (id) => service.ouvrirDansNavigateur(id))
  repondre(C.creerDossier, (parent, nom) => service.creerDossier(parent, nom))
  repondre(C.renommer, (id, nom) => service.renommer(id, nom))
  repondre(C.deplacer, (id, vers) => service.deplacer(id, vers))
  repondre(C.resoudreConflit, (jeton, choix) => service.resoudreConflit(jeton, choix))
  repondre(C.demanderSuppression, (id) => service.demanderSuppression(id))
  repondre(C.supprimer, (jeton) => service.supprimer(jeton))

  repondre(C.choisirEtEnvoyer, (dossier, quoi) =>
    service.envoyer(dossier, async () => {
      const choix = await dialog.showOpenDialog(principale, {
        title: quoi === 'dossier' ? 'Envoyer un dossier vers le Nextcloud' : 'Envoyer des fichiers vers le Nextcloud',
        buttonLabel: 'Envoyer',
        properties: [quoi === 'dossier' ? 'openDirectory' : 'openFile', 'multiSelections', 'dontAddToRecent']
      })
      return choix.canceled ? [] : choix.filePaths
    })
  )
  // Chemins tirés par le preload des fichiers déposés (webUtils.getPathForFile) : le rendu ne les voit pas.
  repondre(C.envoyerDepot, (dossier, chemins) =>
    service.envoyer(dossier, async () => (Array.isArray(chemins) ? chemins.filter((c): c is string => typeof c === 'string') : []))
  )
  repondre(C.envois, () => service.envois.liste())
  repondre(C.repondreConflit, (envoi, question, choix, pourTous) => service.envois.repondre(envoi, question, choix, pourTous))
  repondre(C.annulerEnvoi, (id) => service.envois.annuler(id))
  repondre(C.reessayerEnvoi, (id) => service.envois.reessayer(id))
  repondre(C.fermerEnvoi, (id) => service.envois.fermer(id))

  repondre(C.copies, () => service.copies.etat())
  repondre(C.listerCopies, (dossier) => service.copies.lister(dossier))
  repondre(C.verifierCopies, () => service.verifierCopies())
  repondre(C.ajouterCopie, (id, jeton) => service.ajouterCopie(id, jeton))
  repondre(C.mettreAJourCopie, (id, jeton) => service.mettreAJourCopie(id, jeton))
  repondre(C.annulerCopie, () => service.copies.annuler())
  repondre(C.retirerCopie, (id) => service.retirerCopie(id))
  repondre(C.ouvrirCopie, (id) => service.ouvrirCopie(id))
  repondre(C.enregistrerCopie, (id) => service.enregistrerCopie(id))
  ecouter(C.copieNavigateur, (id) => service.ouvrirCopieDansNavigateur(id))
  repondre(C.recommencerCopies, () => service.recommencerCopies())

  ecouter(C.allerConnecteurs, () => principale.webContents.send(CANAUX.navigationAller, 'parametres'))
}
