import { app, ipcMain, shell, type BrowserWindow, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron'
import {
  CANAUX_GOOGLE as C,
  URL_CONNEXION_GOOGLE,
  VUES_WEB,
  estVueWeb,
  suivreCompte,
  type ActionNavigation,
  type EtatCompte,
  type EtatVue,
  type TelechargementPdf,
  type VueGoogle,
  type VueWeb
} from '../../shared/google'
import { expediteurValide } from '../ipc'
import { fenetresCachees } from '../mode'
import log from '../journal'
import { sessionGoogle } from './session'
import { etatGoogle, surChangementGoogle } from '../connecteurs/google'
import { GestionnaireVues } from './vues'
import { lireTitreGmail } from './titre'
import { cleValide, rectangleValide } from './validation'
import { ouvrableDehors } from './liens'
import {
  MESSAGE_PDF_TROP_GROS,
  PdfTropGros,
  TAILLE_MAX_PDF,
  annulerOuvertures,
  brancherLecteurCommun,
  ecrireSurlignages,
  estTelechargementPdf,
  intercepterTelechargement,
  lirePdf,
  lireSurlignages,
  ouvrirSource,
  telechargerPdf,
  viderDossierPdf
} from './pdf'

const ACTIONS: readonly ActionNavigation[] = ['retour', 'avant', 'recharger', 'accueil']
/** Cookies de session Google : leur présence signifie « connecté ». */
const COOKIES_SESSION = new Set(['SID', '__Secure-1PSID', '__Secure-3PSID'])
/** Délai avant de charger Gmail en arrière-plan (pastille des non-lus) : le démarrage de Cartable passe d'abord. */
const DELAI_GMAIL_MS = 2500
const MO_MAX = Math.round(TAILLE_MAX_PDF / (1024 * 1024))
const MESSAGE_TROP_GROS = MESSAGE_PDF_TROP_GROS

/**
 * Vues web Classroom/Gmail de J3 : remplacées par les onglets natifs (J3b). Désactivées le 12/12/2026 : elles chargeaient
 * encore Gmail en arrière-plan et gardaient cookies et cache NON CHIFFRÉS dans la partition « persist:google ».
 */
const VUES_WEB_ACTIVES: boolean = false

/** Démarre le lecteur PDF commun côté principal (et l'IPC des anciennes vues web). Appelé une fois la fenêtre principale créée. */
export function demarrerGoogle(principale: BrowserWindow): void {
  // Aucune vue web Google (ni réseau, ni session sur le disque) ; l'IPC répond quand même.
  const actif = VUES_WEB_ACTIVES && !fenetresCachees()
  const envoyer = (canal: string, valeur: unknown): void => {
    if (!principale.isDestroyed()) principale.webContents.send(canal, valeur)
  }
  const dePrincipale = (e: IpcMainEvent | IpcMainInvokeEvent): boolean =>
    expediteurValide(e) && !principale.isDestroyed() && e.sender === principale.webContents

  let nonLus: number | null = null
  let compte: EtatCompte = { connecte: false, compte: null }
  const majCompte = (partiel: Partial<EtatCompte>): void => {
    const suivant = { ...compte, ...partiel }
    if (suivant.connecte === compte.connecte && suivant.compte === compte.compte) return
    compte = suivant
    envoyer(C.compteChangement, compte)
  }
  const majNonLus = (n: number | null): void => {
    if (n === nonLus) return
    nonLus = n
    envoyer(C.nonLusChangement, n)
  }
  const telechargement = (t: TelechargementPdf): void => envoyer(C.pdfTelechargement, t)

  // PDF temporaires effacés au lancement, à la fermeture de l'appli et à la déconnexion.
  viderDossierPdf()
  // Lecteur commun (J3b) : ouvrirPdfOctets / ouvrirFichierDrive envoient le PDF et sa progression à cette fenêtre.
  brancherLecteurCommun(envoyer)
  // Déconnexion du compte Google (Connecteurs, J3b-1) : les PDF temporaires du compte sont effacés aussi.
  // Même chose si un autre compte se connecte. Les ouvertures encore en cours sont abandonnées.
  let compteSuivi = suivreCompte(undefined, etatGoogle()).compte
  surChangementGoogle((etat) => {
    const suivi = suivreCompte(compteSuivi, etat)
    compteSuivi = suivi.compte
    if (!suivi.change) return
    annulerOuvertures()
    viderDossierPdf()
  })
  app.once('will-quit', viderDossierPdf)
  const ses = actif ? sessionGoogle() : null

  const vues =
    ses &&
    new GestionnaireVues(principale, ses, {
      surEtat: (etat: EtatVue) => envoyer(C.etatChangement, etat),
      surTitre: (vue, titre) => {
        if (vue !== 'gmail') return
        const infos = lireTitreGmail(titre)
        if (infos.nonLus !== null) majNonLus(infos.nonLus)
        if (infos.compte) majCompte({ connecte: true, compte: infos.compte })
      },
      surLienPdf: (lien, origine, urlOrigine) => {
        telechargement({ origine, etape: 'debut' })
        telechargerPdf(ses, lien, origine, urlOrigine)
          .then((pdf) => {
            if (pdf) {
              log.info(`PDF ouvert dans le lecteur (${origine}, ${Math.round(pdf.taille / 1024)} Ko)`)
              envoyer(C.pdfOuvert, pdf)
            } else {
              // Pas un PDF (Docs, image, page d'avertissement de Drive…) : on montre le lien normalement.
              vues?.chargerSansIntercepter(origine, lien, urlOrigine)
            }
            telechargement({ origine, etape: 'fin' })
          })
          .catch((e: unknown) => {
            const tropGros = e instanceof PdfTropGros
            log.warn(`PDF : ${tropGros ? `plus de ${MO_MAX} Mo, laissé à Google` : `téléchargement impossible (${String(e)})`}`)
            telechargement({
              origine,
              etape: 'erreur',
              message: tropGros ? MESSAGE_TROP_GROS : 'Impossible d’ouvrir ce PDF dans Cartable : il s’affiche dans Google.'
            })
            vues?.chargerSansIntercepter(origine, lien, urlOrigine)
          })
      }
    })

  if (ses && vues) {
    // Bouton « Télécharger » d'une page Google : un PDF va dans le lecteur, le reste suit le comportement normal.
    ses.on('will-download', (_e, item, wc) => {
      if (!estTelechargementPdf(item)) return
      const origine: VueGoogle = vues.vueDe(wc) ?? 'classroom'
      telechargement({ origine, etape: 'debut' })
      intercepterTelechargement(item, origine, (fin) => {
        if (fin.pdf) {
          envoyer(C.pdfOuvert, fin.pdf)
          telechargement({ origine, etape: 'fin' })
        } else {
          const message = fin.raison === 'trop-gros' ? MESSAGE_TROP_GROS : 'Téléchargement du PDF interrompu.'
          telechargement({ origine, etape: 'erreur', message })
        }
      })
    })

    // État de connexion : présence d'un cookie de session Google (recalculé quand les cookies changent).
    let minuterieCookies: NodeJS.Timeout | undefined
    const verifierCookies = (): void => {
      ses.cookies
        .get({ domain: 'google.com' })
        .then((cookies) => {
          const connecte = cookies.some((c) => COOKIES_SESSION.has(c.name))
          majCompte(connecte ? { connecte } : { connecte, compte: null })
        })
        .catch(() => undefined)
    }
    ses.cookies.on('changed', (_e, cookie) => {
      if (!COOKIES_SESSION.has(cookie.name)) return
      clearTimeout(minuterieCookies)
      minuterieCookies = setTimeout(verifierCookies, 400)
    })
    verifierCookies()

    // Gmail chargé en arrière-plan peu après le démarrage, pour la pastille des non-lus.
    principale.webContents.once('did-finish-load', () => {
      setTimeout(() => {
        if (!principale.isDestroyed()) vues.obtenir('gmail')
      }, DELAI_GMAIL_MS)
    })
  }
  principale.on('leave-full-screen', () => envoyer(C.pleinEcranChangement, false))

  // ------------------------------------------------------------------------------------------------ IPC
  ipcMain.on(C.disposer, (e, vue: unknown, rect: unknown) => {
    if (!dePrincipale(e) || !estVueWeb(vue) || !vues) return
    vues.disposer(vue, rect === null ? null : rectangleValide(rect))
  })
  ipcMain.handle(C.etats, (e) => {
    if (!dePrincipale(e)) return null
    const etats = {} as Record<VueWeb, EtatVue>
    for (const v of VUES_WEB) {
      etats[v] = vues ? vues.etat(v) : { vue: v, phase: 'inactive', url: '', titre: '', enCours: false, peutReculer: false, peutAvancer: false }
    }
    return etats
  })
  ipcMain.on(C.naviguer, (e, vue: unknown, action: unknown) => {
    if (!dePrincipale(e) || !estVueWeb(vue) || !ACTIONS.includes(action as ActionNavigation)) return
    vues?.naviguer(vue, action as ActionNavigation)
  })
  ipcMain.on(C.reessayer, (e, vue: unknown) => {
    if (dePrincipale(e) && estVueWeb(vue)) vues?.reessayer(vue)
  })
  ipcMain.handle(C.capturer, (e, vue: unknown) => (dePrincipale(e) && estVueWeb(vue) && vues ? vues.capturer(vue) : null))
  ipcMain.on(C.ouvrirDansNavigateur, (e, vue: unknown) => {
    if (!dePrincipale(e) || !estVueWeb(vue)) return
    const url = vues?.urlCourante(vue)
    if (url && ouvrableDehors(url)) void shell.openExternal(url)
  })
  ipcMain.on(C.connexionNavigateur, (e) => {
    if (dePrincipale(e)) void shell.openExternal(URL_CONNEXION_GOOGLE)
  })

  ipcMain.handle(C.nonLus, (e) => (dePrincipale(e) ? nonLus : null))
  ipcMain.handle(C.compte, (e) => (dePrincipale(e) ? compte : null))
  ipcMain.handle(C.deconnecter, async (e) => {
    if (!dePrincipale(e) || !ses) return false
    try {
      await ses.clearStorageData()
      await ses.clearCache()
      await ses.clearAuthCache()
      log.info('Google : session persist:google vidée (déconnexion)')
    } catch (err) {
      log.error('Google : déconnexion incomplète', err)
      return false
    }
    viderDossierPdf()
    majNonLus(null)
    majCompte({ connecte: false, compte: null })
    vues?.toutRecharger()
    return true
  })

  ipcMain.handle(C.pdfLire, (e, id: unknown) => (dePrincipale(e) ? lirePdf(id) : null))
  ipcMain.on(C.pdfOuvrirSource, (e, id: unknown) => {
    if (dePrincipale(e)) ouvrirSource(id)
  })
  ipcMain.handle(C.surlignagesLire, (e, cle: unknown) => (dePrincipale(e) && cleValide(cle) ? lireSurlignages(cle) : []))
  ipcMain.handle(C.surlignagesEcrire, (e, cle: unknown, liste: unknown) =>
    dePrincipale(e) && cleValide(cle) ? ecrireSurlignages(cle, liste) : false
  )
  ipcMain.on(C.pleinEcran, (e, actif: unknown) => {
    if (dePrincipale(e) && !fenetresCachees()) principale.setFullScreen(actif === true)
  })
}
