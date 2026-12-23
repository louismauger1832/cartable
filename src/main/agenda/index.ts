import { app, ipcMain, shell, type BrowserWindow, type IpcMainInvokeEvent } from 'electron'
import { watchFile } from 'node:fs'
import { join } from 'node:path'
import { CANAUX_AGENDA as C, type EtatAgenda } from '../../shared/agenda'
import { FICHIER_CACHE_COURS } from '../../shared/cours'
import { CANAUX } from '../../shared/ipc'
import { etatGoogle, requeteGoogle, surChangementGoogle } from '../connecteurs/google'
import { expediteurValide } from '../ipc'
import { fenetresCachees } from '../mode'
import log from '../journal'
import { creerStockageCache } from './cache'
import { choixDevoirs } from '../cours/choix'
import { lireDevoirsCours } from './cours'
import { periodeValide, ServiceAgenda } from './service'

/** Premier rafraîchissement après le lancement (après la vérification du jeton Google, à 3 s). */
const DELAI_DEMARRAGE_MS = 4000
/** Rafraîchissement de fond tant que Cartable est ouvert. */
const INTERVALLE_MS = 15 * 60_000
/** Lecture de la date du cache de Cours (un simple `stat`), pour tenir à jour les devoirs de l'Accueil. */
const INTERVALLE_COURS_MS = 5000

/**
 * Agenda, évaluations et Accueil (J3b-2 C), côté principal : toutes les requêtes Google partent d'ici
 * (`requeteGoogle`), le rendu ne reçoit que des données mises en forme. Chaque message IPC est validé par
 * expediteurValide et limité à la fenêtre principale.
 */
export function demarrerAgenda(principale: BrowserWindow): void {
  const dossier = app.getPath('userData')
  const service = new ServiceAgenda({
    requete: requeteGoogle,
    etatGoogle,
    cache: creerStockageCache(join(dossier, 'agenda-cache.chiffre'), (m) => log.warn(m)),
    lireDevoirs: () => lireDevoirsCours(dossier, etatGoogle().compte, new Date(), choixDevoirs.lire()),
    journal: { info: (m) => log.info(m), warn: (m) => log.warn(m) }
  })
  const valide = (e: IpcMainInvokeEvent): boolean =>
    expediteurValide(e) && !principale.isDestroyed() && e.sender === principale.webContents

  const envoyer = (): void => {
    void service.etat().then((etat: EtatAgenda) => {
      if (!principale.isDestroyed()) principale.webContents.send(C.changement, etat)
    })
  }
  service.surChangement(envoyer)

  ipcMain.handle(C.etat, (e) => (valide(e) ? service.etat() : null))
  ipcMain.handle(C.actualiser, async (e, force: unknown) => {
    if (!valide(e)) return null
    await service.actualiser(force === true)
    return service.etat()
  })
  ipcMain.handle(C.periode, (e, debut: unknown, fin: unknown) => {
    if (!valide(e) || !periodeValide(debut, fin)) return null
    return service.periode(debut as string, fin as string)
  })
  ipcMain.handle(C.ajouter, (e, saisie: unknown) => (valide(e) ? service.ajouter(saisie) : null))
  ipcMain.handle(C.modifier, (e, id: unknown, saisie: unknown) => (valide(e) ? service.modifier(id, saisie) : null))
  ipcMain.handle(C.supprimer, (e, id: unknown) => (valide(e) ? service.supprimer(id) : null))
  ipcMain.handle(C.ouvrirPage, (e, page: unknown) => {
    // Fenêtre principale ou fenêtre outil (École Directe, J6) ; jamais une fenêtre de capture (expediteurValide).
    if (!expediteurValide(e) || principale.isDestroyed() || (page !== 'parametres' && page !== 'agenda' && page !== 'cours')) return
    principale.webContents.send(CANAUX.navigationAller, page)
    // Demandé depuis une fenêtre outil (École Directe, J6) : la fenêtre principale revient au premier plan.
    if (!principale.isDestroyed() && !fenetresCachees()) {
      if (principale.isMinimized()) principale.restore()
      principale.show()
      principale.focus()
    }
  })
  ipcMain.handle(C.ouvrirGoogleAgenda, async (e) => {
    if (!valide(e)) return
    await shell.openExternal('https://calendar.google.com/calendar/r/agenda')
  })

  // Connexion Google qui change : déconnexion → cache effacé (mémoire et disque) ; connexion → rafraîchissement.
  let avant = etatGoogle()
  // Cache resté d'une ancienne session alors que Google n'est plus connecté : effacé dès le lancement.
  if (avant.phase === 'deconnecte' || avant.phase === 'non_configure') service.oublier()
  surChangementGoogle((g) => {
    const precedent = avant
    avant = g
    service.surGoogle(precedent, g, !fenetresCachees())
  })

  // Cours vient d'écrire son cache (lecture seule ici) : l'Accueil reçoit les nouveaux devoirs sans changer de page.
  watchFile(join(dossier, FICHIER_CACHE_COURS), { interval: INTERVALLE_COURS_MS, persistent: false }, (courant, precedent) => {
    if (courant.mtimeMs !== precedent.mtimeMs) service.signaler()
  })

  // Devoir choisi ou retiré (page Cours, ou autre PC) : l'Accueil suit aussitôt.
  choixDevoirs.surChangement(() => service.signaler())

  // Modes capture / headless : aucun appel réseau automatique (l'IPC répond quand même, depuis le cache).
  if (!fenetresCachees()) {
    setTimeout(() => void service.actualiser(false), DELAI_DEMARRAGE_MS).unref()
    setInterval(() => void service.actualiser(false), INTERVALLE_MS).unref()
  }
}
