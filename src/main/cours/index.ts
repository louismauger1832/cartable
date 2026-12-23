import { app, ipcMain, shell, type BrowserWindow, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron'
import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { CANAUX_COURS as C, FICHIER_CACHE_COURS, type DonneesCours, type EtatCours, type ResultatOuvertureDrive } from '../../shared/cours'
import type { ReponseListe } from '../../shared/drive'
import { CANAUX } from '../../shared/ipc'
import { expediteurValide } from '../ipc'
import { fenetresCachees } from '../mode'
import log from '../journal'
import { etatGoogle, requeteGoogleJson, surChangementGoogle } from '../connecteurs/google'
import { ErreurGoogle, versErreurGoogle } from '../connecteurs/google/erreurs'
import { OuvertureRemplacee, PdfTropGros, messageEchecPdf, ouvrirFichierDrive } from '../google/pdf'
import { ecrireCache, lireCache } from './cache'
import { choixDevoirs } from './choix'
import { AccesDossiers, ERREUR_DOSSIER_INCONNU, dossierDe, listerContenuDossier } from './dossiers'
import { recupererCours } from './recuperation'
import { idDriveValide, urlSure } from './analyse'
import { MagasinCours } from './magasin'

/**
 * Module Cours (Classroom natif, J3b-2 A), processus principal :
 * - cache JSON dans userData (affichage instantané, hors ligne), lié au compte Google qui l'a produit, EFFACÉ à la
 *   déconnexion ou au changement de compte (voir magasin.ts) ;
 * - actualisation en arrière-plan : à l'ouverture de la page si les données ont plus de 2 min, au démarrage
 *   (8 s après), toutes les 20 min, à la connexion de Google, et sur le bouton Actualiser ;
 * - IPC validé (expediteurValide + fenêtre principale seulement) ; seules les adresses et fichiers Drive présents
 *   dans les données visibles, et le contenu des dossiers Drive joints (dossiers.ts), peuvent être ouverts depuis le
 *   rendu. Lecture seule.
 */

const DELAI_DEMARRAGE_MS = 8_000
const INTERVALLE_MS = 20 * 60_000

export function demarrerCours(principale: BrowserWindow): void {
  const cheminCache = join(app.getPath('userData'), FICHIER_CACHE_COURS)
  const valide = (e: IpcMainEvent | IpcMainInvokeEvent): boolean =>
    expediteurValide(e) && !principale.isDestroyed() && e.sender === principale.webContents
  const envoyer = (canal: string, valeur: unknown): void => {
    if (!principale.isDestroyed()) principale.webContents.send(canal, valeur)
  }

  let dernieresDonneesEnvoyees: DonneesCours | null | undefined
  const etat = (): EtatCours => {
    const g = etatGoogle()
    return {
      connecte: g.phase === 'connecte',
      reconnexion: g.phase === 'erreur',
      compte: g.compte,
      actualisation: magasin.actualisation,
      misAJour: magasin.misAJour,
      aDesDonnees: magasin.donneesVisibles() !== null,
      erreur: magasin.erreur,
      avertissements: magasin.avertissements
    }
  }
  const diffuser = (): void => {
    envoyer(C.changementEtat, etat())
    const d = magasin.donneesVisibles()
    if (d === dernieresDonneesEnvoyees) return
    dernieresDonneesEnvoyees = d
    envoyer(C.changementDonnees, d)
  }

  const magasin = new MagasinCours({
    situation: () => {
      const g = etatGoogle()
      return { phase: g.phase, compte: g.compte }
    },
    recuperer: (precedent) => recupererCours(requeteJson, precedent),
    lireDisque: () => lireCache(cheminCache),
    ecrireDisque: (c) => ecrireCache(cheminCache, c),
    effacerDisque: () => rm(cheminCache, { force: true }),
    erreurAffichee: (e) => versErreurGoogle(e).affichee(),
    journal: { info: (m) => log.info(m), warn: (m) => log.warn(m) },
    changement: diffuser
  })

  const requeteJson = <T>(url: string): Promise<T> => requeteGoogleJson<T>(url)
  const dossiers = new AccesDossiers({
    pieceConnue: (id) => magasin.driveConnu(id),
    dossierJoint: (id) => magasin.dossierConnu(id),
    generation: () => magasin.generationCourante
  })

  // Cache du disque : chargé tout de suite, avant toute requête (effacé s'il n'est plus au compte connecté).
  void magasin.charger()

  let avant = { phase: etatGoogle().phase, compte: etatGoogle().compte }
  surChangementGoogle((g) => {
    const suivant = { phase: g.phase, compte: g.compte }
    const connecter = magasin.surGoogle(avant, suivant)
    avant = suivant
    if (connecter) void magasin.actualiser(true)
  })

  if (!fenetresCachees()) {
    setTimeout(() => void magasin.actualiser(false), DELAI_DEMARRAGE_MS).unref?.()
    setInterval(() => void magasin.actualiser(false), INTERVALLE_MS).unref?.()
  }

  ipcMain.handle(C.etat, (e) => (valide(e) ? etat() : null))
  ipcMain.handle(C.donnees, (e) => {
    if (!valide(e)) return null
    const d = magasin.donneesVisibles()
    dernieresDonneesEnvoyees = d
    return d
  })
  ipcMain.handle(C.choix, (e) => (valide(e) ? choixDevoirs.lire() : null))
  ipcMain.handle(C.choisir, (e, matiereId: unknown, id: unknown, oui: unknown) => (valide(e) ? choixDevoirs.choisir(matiereId, id, oui) : null))
  choixDevoirs.surChangement((choix) => envoyer(C.changementChoix, choix))
  ipcMain.handle(C.actualiser, async (e, force: unknown) => {
    if (!valide(e)) return null
    await magasin.actualiser(force === true)
    return etat()
  })

  ipcMain.handle(C.ouvrirDrive, async (e, id: unknown): Promise<ResultatOuvertureDrive | null> => {
    if (!valide(e)) return null
    if (!idDriveValide(id) || !(magasin.driveConnu(id) || dossiers.peutOuvrir(id))) {
      return { ok: false, raison: 'inconnu', message: 'Ce fichier ne fait pas partie de tes cours.' }
    }
    try {
      const r = await ouvrirFichierDrive(id, 'classroom')
      if (r === 'pas-pdf' && magasin.driveConnu(id)) {
        // Classroom ne signale pas les dossiers : une pièce jointe non lisible en est peut-être un.
        const dossier = await dossierDe(id, requeteJson).catch(() => null)
        if (dossier) {
          dossiers.declarerDossier(id, dossier)
          if (dossiers.peutLister(dossier)) return { ok: false, raison: 'dossier', dossierId: dossier, message: 'Cette pièce jointe est un dossier.' }
        }
      }
      if (r === 'pas-pdf') return { ok: false, raison: 'pas-pdf', message: 'Ce fichier ne s’ouvre pas dans le lecteur de Cartable.' }
      return { ok: true }
    } catch (err) {
      // Une autre pièce jointe a été demandée entre-temps : c'est elle qui s'ouvre, rien à signaler ici.
      if (err instanceof OuvertureRemplacee) return { ok: true }
      return { ok: false, raison: err instanceof PdfTropGros ? 'trop-gros' : 'erreur', message: messageEchecPdf(err) }
    }
  })

  ipcMain.handle(C.ouvrirLien, async (e, url: unknown) => {
    if (!valide(e) || typeof url !== 'string' || !magasin.lienConnu(url)) return false
    const sure = urlSure(url)
    if (!sure) return false
    try {
      await shell.openExternal(sure)
      return true
    } catch (err) {
      log.warn(`Cours : lien non ouvert (${String(err)})`)
      return false
    }
  })

  ipcMain.handle(C.listerDossier, async (e, id: unknown): Promise<ReponseListe | null> => {
    if (!valide(e)) return null
    if (!dossiers.peutLister(id)) {
      log.warn('Cours : dossier refusé (identifiant non servi au rendu)')
      return { ok: false, erreur: ERREUR_DOSSIER_INCONNU }
    }
    const generation = magasin.generationCourante
    try {
      if (etatGoogle().phase !== 'connecte') throw new ErreurGoogle('non_connecte')
      const liste = await listerContenuDossier(id, requeteJson)
      // Déconnecté, autre compte ou dossier retiré de Classroom pendant la requête : rien n'est servi.
      if (generation !== magasin.generationCourante || !dossiers.peutLister(id)) return { ok: false, erreur: ERREUR_DOSSIER_INCONNU }
      dossiers.servir(id, liste.fichiers)
      return { ok: true, liste }
    } catch (err) {
      const g = versErreurGoogle(err)
      log.warn(`Cours : dossier non lu (${g.message})`)
      return { ok: false, erreur: g.affichee() }
    }
  })

  ipcMain.handle(C.ouvrirDriveNavigateur, async (e, id: unknown) => {
    if (!valide(e) || !idDriveValide(id) || !(magasin.driveConnu(id) || dossiers.peutOuvrir(id))) return false
    try {
      // Adresse construite ici (jamais fournie par le rendu) : Drive redirige vers le fichier ou le dossier.
      await shell.openExternal(`https://drive.google.com/open?id=${encodeURIComponent(id)}`)
      return true
    } catch (err) {
      log.warn(`Cours : fichier Drive non ouvert dans le navigateur (${String(err)})`)
      return false
    }
  })

  ipcMain.on(C.allerConnecteurs, (e) => {
    if (valide(e)) envoyer(CANAUX.navigationAller, 'parametres')
  })
}
