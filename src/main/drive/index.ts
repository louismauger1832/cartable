import { app, ipcMain, shell, type BrowserWindow, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron'
import { join } from 'node:path'
import { CANAUX_DRIVE as C, type ListeDrive, type ReponseListe, type ResultatOuverture } from '../../shared/drive'
import { CANAUX } from '../../shared/ipc'
import { expediteurValide } from '../ipc'
import log from '../journal'
import { etatGoogle, requeteGoogleJson, surChangementGoogle } from '../connecteurs/google'
import { ErreurGoogle, versErreurGoogle } from '../connecteurs/google/erreurs'
import { OuvertureRemplacee, ouvrirFichierDrive } from '../google/pdf'
import { CacheDrive } from './cache'
import { IdsConnus } from './ids'
import { analyserPageListe, cleDemande, demandeValide, planListe, urlListe } from './liste'

/**
 * Onglet Drive (J3b-2 D), processus principal : toutes les requêtes Drive partent d'ici (`requeteGoogle`, portée
 * drive.readonly), le rendu ne reçoit que des listes déjà mises en forme. Lecture seule.
 * Liste blanche : le rendu ne peut ouvrir, lister ou montrer dans le navigateur QUE des ids que le principal lui a
 * servis (listes, cache, recherche, récents) pour le compte courant.
 */
export function demarrerDrive(principale: BrowserWindow): void {
  const cache = new CacheDrive(join(app.getPath('userData'), 'drive-cache.chiffre'))
  const ids = new IdsConnus()
  const dePrincipale = (e: IpcMainEvent | IpcMainInvokeEvent): boolean =>
    expediteurValide(e) && !principale.isDestroyed() && e.sender === principale.webContents
  /** Compte courant si Google est connecté (sinon null) ; aligne la liste blanche sur ce compte. */
  const compteConnecte = (): { compte: string | null } | null => {
    const etat = etatGoogle()
    if (etat.phase !== 'connecte') return null
    ids.pourCompte(etat.compte)
    return { compte: etat.compte }
  }
  const refuser = (quoi: string): void => log.warn(`Drive : ${quoi} refusé (identifiant non servi au rendu)`)

  // Déconnexion de Google : liste blanche et cache (noms de fichiers du compte) effacés.
  surChangementGoogle((etat) => {
    if (etat.phase === 'deconnecte' || etat.phase === 'non_configure') {
      ids.vider()
      void cache.effacer()
    }
  })

  ipcMain.handle(C.cache, async (e, brut: unknown): Promise<ListeDrive | null> => {
    if (!dePrincipale(e)) return null
    const demande = demandeValide(brut)
    const cle = demande && cleDemande(demande)
    const connexion = compteConnecte()
    if (!demande || !cle || !connexion) return null
    if (demande.dossier && !ids.connu(demande.dossier)) return null
    const liste = await cache.lire(connexion.compte, cle)
    // Déconnecté ou autre compte pendant la lecture : rien n'est servi.
    const apres = compteConnecte()
    if (!liste || !apres || apres.compte !== connexion.compte) return null
    ids.ajouter(liste.fichiers)
    return liste
  })

  ipcMain.handle(C.lister, async (e, brut: unknown): Promise<ReponseListe | null> => {
    if (!dePrincipale(e)) return null
    const demande = demandeValide(brut)
    if (!demande) return null
    try {
      const connexion = compteConnecte()
      if (!connexion) throw new ErreurGoogle('non_connecte')
      if (demande.dossier && !demande.recherche && !ids.connu(demande.dossier)) {
        refuser('dossier')
        return { ok: false, erreur: { code: 'inconnue', titre: 'Dossier introuvable', detail: 'Reviens à la racine de l’espace.' } }
      }
      const generation = cache.generation
      const plan = planListe(demande)
      const liste: ListeDrive = { fichiers: [], misAJour: '', complet: true }
      let jeton: string | null = null
      for (let page = 0; page < plan.pagesMax; page++) {
        const r = analyserPageListe(await requeteGoogleJson<unknown>(urlListe(plan, jeton)), demande.espace)
        liste.fichiers.push(...r.fichiers)
        jeton = r.suivant
        if (!jeton) break
      }
      // Récents et recherche n'ont qu'une page voulue : seul un dossier tronqué est « incomplet ».
      liste.complet = !jeton || plan.pagesMax === 1
      liste.misAJour = new Date().toISOString()
      // Déconnecté ou autre compte pendant la requête : rien n'est servi ni gardé.
      const apres = compteConnecte()
      if (!apres || apres.compte !== connexion.compte || cache.generation !== generation) throw new ErreurGoogle('non_connecte')
      ids.ajouter(liste.fichiers)
      const cle = cleDemande(demande)
      if (cle) void cache.ecrire(connexion.compte, cle, liste, generation).catch((err: unknown) => log.warn('Drive : cache non écrit', err))
      return { ok: true, liste }
    } catch (err) {
      const g = versErreurGoogle(err)
      if (g.code !== 'non_connecte') log.warn(`Drive : liste impossible (${g.message})`)
      return { ok: false, erreur: g.affichee() }
    }
  })

  ipcMain.handle(C.ouvrir, async (e, id: unknown): Promise<ResultatOuverture | null> => {
    if (!dePrincipale(e)) return null
    if (!compteConnecte() || !ids.connu(id)) {
      refuser('ouverture')
      return null
    }
    try {
      return (await ouvrirFichierDrive(id, 'drive')) === 'pas-pdf' ? 'pas-pdf' : 'pdf'
    } catch (err) {
      // Message déjà affiché par le lecteur de la page Drive (sauf une ouverture remplacée par une plus récente).
      return err instanceof OuvertureRemplacee ? 'remplacee' : 'erreur'
    }
  })

  ipcMain.on(C.ouvrirNavigateur, (e, id: unknown) => {
    if (!dePrincipale(e)) return
    if (!compteConnecte() || !ids.connu(id)) {
      refuser('ouverture dans le navigateur')
      return
    }
    // Adresse construite ici (jamais fournie par le rendu) : Drive redirige vers l'aperçu du fichier ou du dossier.
    void shell.openExternal(`https://drive.google.com/open?id=${encodeURIComponent(id)}`)
  })

  ipcMain.on(C.ouvrirConnecteurs, (e) => {
    if (dePrincipale(e)) principale.webContents.send(CANAUX.navigationAller, 'parametres')
  })
}
