import { app, ipcMain, Notification, powerMonitor, type BrowserWindow } from 'electron'
import { hostname, networkInterfaces } from 'node:os'
import {
  CANAUX_SERVEUR,
  codeEncart,
  libelleEncart,
  majuscule,
  type ConfigServeur,
  type InstantaneServeur,
  type ResultatConfig,
  type ResultatTest
} from '../../shared/serveur'
import { signalerCode } from '../codes'
import { expediteurValide } from '../ipc'
import { cheminIcone } from '../chemins'
import { fenetresCachees } from '../mode'
import log from '../journal'
import { interrogerServeur } from './client'
import { creerMoniteur, type Moniteur } from './moniteur'
import { surTailnet, validerAdresse, validerJeton } from './reseau'
import * as stockage from './stockage'
import type { Notif } from './etat'

/**
 * Encart serveur (jalon J2), côté processus principal : surveillance de `<adresse>/v2/cartable`, réglages
 * (adresse, jeton chiffré, fréquence), notifications Windows et canaux IPC (chaque message validé par
 * expediteurValide). Le jeton ne quitte jamais ce processus.
 */

let moniteur: Moniteur | null = null

/** Pour la synchronisation entre PC : adresse et jeton du serveur (null si rien n'est réglé). */
export function sourceServeur(): { lire(): unknown; appliquer(v: unknown): void } {
  return {
    lire: () => {
      const adresse = stockage.lireAdresse()
      const jeton = stockage.lireJeton()
      return adresse || jeton ? { adresse, jeton } : null
    },
    appliquer: (v) => {
      const o = (v ?? {}) as { adresse?: unknown; jeton?: unknown }
      const adresse = typeof o.adresse === 'string' ? validerAdresse(o.adresse) : null
      stockage.enregistrerAdresse(adresse && adresse.ok ? adresse.adresse : '')
      const jeton = typeof o.jeton === 'string' ? validerJeton(o.jeton) : null
      if (jeton && jeton.ok) {
        try {
          stockage.enregistrerJeton(jeton.jeton)
        } catch {
          /* chiffrement indisponible : le jeton reste à saisir sur ce PC */
        }
      } else stockage.effacerJeton()
      log.info('Serveur : réglages reçus de l’autre PC (synchronisation)')
      void moniteur?.reconfigurer()
    }
  }
}
let principale: BrowserWindow | null = null
/** Références gardées : une notification ramassée par le GC perd son gestionnaire de clic. */
const notifications = new Set<Notification>()

function versRendu(canal: string, valeur?: unknown): void {
  if (principale && !principale.isDestroyed()) principale.webContents.send(canal, valeur)
}

function montrerPanneau(): void {
  const f = principale
  if (!f || f.isDestroyed()) return
  if (!fenetresCachees()) {
    if (f.isMinimized()) f.restore()
    f.show()
    f.focus()
  }
  versRendu(CANAUX_SERVEUR.ouvrirPanneau)
}

function notifier(n: Notif): void {
  log.info(`Serveur : ${n.titre} (${n.corps})`)
  // Modes capture / headless : rien ne doit apparaître à l'écran, la notification reste dans le journal.
  if (fenetresCachees() || !Notification.isSupported()) return
  const notification = new Notification({ title: n.titre, body: n.corps, icon: cheminIcone(), silent: false })
  notification.on('click', () => {
    notifications.delete(notification)
    montrerPanneau()
  })
  // Pas de suppression à « close » : sous Windows, une notification passée au centre de notifications reste cliquable.
  notifications.add(notification)
  if (notifications.size > 5) notifications.delete(notifications.values().next().value as Notification)
  notification.show()
}

async function interroger(adresse: string, jeton: string): ReturnType<typeof interrogerServeur> {
  const r = await interrogerServeur({ adresse, jeton, appareil: hostname(), version: app.getVersion() })
  // Réponse acceptée malgré des parties illisibles : avertissement au journal, une fois par changement (J5c).
  if (r.type === 'succes') {
    if (r.ignores.length) {
      signalerCode('CAR-124', `Serveur : parties de la réponse ignorées : ${r.ignores.join(' ; ')}`, { cle: 'serveur-ignores', delaiMs: 60 * 60 * 1000 })
    }
    if (r.corrections.length) {
      signalerCode('CAR-125', `Serveur : sondes remplacées par « — » : ${r.corrections.join(', ')}`, { cle: 'serveur-corrections', delaiMs: 60 * 60 * 1000 })
    }
  }
  return r
}

/** Chaque changement d'état ou de cause de l'encart est écrit au journal avec son code (une fois par changement). */
function journaliserEtat(i: InstantaneServeur): void {
  if (i.enCours) return
  const l = libelleEncart(i)
  const cause = i.erreur && i.etat !== 'ok' && i.etat !== 'alerte' ? ` (${i.erreur})` : ''
  signalerCode(codeEncart(i), `Serveur : ${l.detail.toLowerCase()}${cause}`, { cle: 'serveur-etat', delaiMs: Number.POSITIVE_INFINITY })
}

function resultat(message?: string, code?: string): ResultatConfig {
  const config: ConfigServeur = stockage.configPublique()
  if (!message) return { ok: true, config }
  if (code) signalerCode(code, `Serveur (Paramètres) : ${message}`)
  return code ? { ok: false, message, code, config } : { ok: false, message, config }
}

/** Résultat du bouton « Tester », avec son code, écrit au journal. */
function resultatTest(r: ResultatTest & { code: string }): ResultatTest {
  signalerCode(r.code, `Serveur : test de connexion : ${r.titre}${r.detail ? ` (${r.detail})` : ''}`, { delaiMs: 0 })
  return r
}

async function tester(adresseSaisie: unknown): Promise<ResultatTest> {
  let adresse = stockage.lireAdresse()
  if (typeof adresseSaisie === 'string' && adresseSaisie.trim()) {
    const v = validerAdresse(adresseSaisie)
    if (!v.ok) return resultatTest({ ok: false, titre: 'Adresse invalide', detail: v.message, code: 'CAR-140' })
    adresse = v.adresse
  }
  if (!adresse) return resultatTest({ ok: false, titre: 'Aucune adresse', detail: 'Saisis l’adresse du serveur (http://…:port).', code: 'CAR-144' })
  const jeton = stockage.lireJeton()
  if (!jeton) return resultatTest({ ok: false, titre: 'Aucun jeton', detail: 'Enregistre d’abord le jeton Cartable.', code: 'CAR-145' })
  if (!surTailnet(networkInterfaces())) {
    return resultatTest({ ok: false, titre: 'Ce PC n’est pas sur Tailscale', detail: 'Connecte-toi au tailnet puis réessaie.', code: 'CAR-131' })
  }
  const r = await interroger(adresse, jeton)
  switch (r.type) {
    case 'succes': {
      const n = r.donnees.problemes.length
      return resultatTest({
        ok: true,
        code: r.donnees.etat === 'ok' ? 'CAR-100' : (r.donnees.code_erreur ?? 'CAR-101'),
        titre: r.donnees.etat === 'ok' ? 'Connexion réussie : tout va bien' : `Connexion réussie : ${n > 1 ? `${n} problèmes` : 'un problème'} signalé${n > 1 ? 's' : ''}`,
        detail: `${r.donnees.sites?.length ?? 0} sites, ${r.donnees.services?.length ?? 0} services suivis.`,
        ms: r.ms
      })
    }
    case 'refus':
      return resultatTest({ ok: false, titre: 'Jeton refusé', detail: `Le serveur répond ${r.code} : vérifie le jeton Cartable.`, ms: r.ms, code: 'CAR-130' })
    case 'echec':
      return resultatTest({
        ok: false,
        code: r.codeErreur,
        titre: r.sansReponse ? 'Le serveur ne répond pas' : 'Le serveur répond, mais pas comme prévu',
        detail: majuscule(r.message) + '.',
        ms: r.ms
      })
  }
}

/** Démarre la surveillance du serveur et ses canaux IPC (jalon J2). Appelé une fois la fenêtre principale créée. */
export function demarrerServeur(fenetre: BrowserWindow): void {
  principale = fenetre
  if (moniteur) return

  moniteur = creerMoniteur({
    lireConfig: () => ({ adresse: stockage.lireAdresse(), jeton: stockage.lireJeton(), frequenceS: stockage.lireFrequence() }),
    surTailnet: () => surTailnet(networkInterfaces()),
    interroger,
    publier: (i) => {
      journaliserEtat(i)
      versRendu(CANAUX_SERVEUR.changement, i)
    },
    notifier
  })
  const m = moniteur

  ipcMain.handle(CANAUX_SERVEUR.instantane, (e) => (expediteurValide(e) ? m.instantane() : null))
  ipcMain.handle(CANAUX_SERVEUR.actualiser, (e) => (expediteurValide(e) ? m.verifier() : null))
  ipcMain.handle(CANAUX_SERVEUR.config, (e) => (expediteurValide(e) ? stockage.configPublique() : null))

  ipcMain.handle(CANAUX_SERVEUR.enregistrerAdresse, (e, saisie: unknown): ResultatConfig | null => {
    if (!expediteurValide(e)) return null
    if (typeof saisie !== 'string') return resultat('Adresse invalide.', 'CAR-140')
    if (!saisie.trim()) {
      stockage.enregistrerAdresse('')
    } else {
      const v = validerAdresse(saisie)
      if (!v.ok) return resultat(v.message, 'CAR-140')
      stockage.enregistrerAdresse(v.adresse)
    }
    void m.reconfigurer()
    return resultat()
  })

  ipcMain.handle(CANAUX_SERVEUR.enregistrerJeton, (e, saisie: unknown): ResultatConfig | null => {
    if (!expediteurValide(e)) return null
    if (typeof saisie !== 'string') return resultat('Jeton invalide.', 'CAR-141')
    const v = validerJeton(saisie)
    if (!v.ok) return resultat(v.message, 'CAR-141')
    try {
      stockage.enregistrerJeton(v.jeton)
    } catch {
      return resultat('Chiffrement indisponible sur ce PC : jeton non enregistré.', 'CAR-142')
    }
    log.info('Serveur : jeton enregistré (chiffré)')
    void m.reconfigurer()
    return resultat()
  })

  ipcMain.handle(CANAUX_SERVEUR.effacerJeton, (e): ResultatConfig | null => {
    if (!expediteurValide(e)) return null
    stockage.effacerJeton()
    log.info('Serveur : jeton effacé')
    void m.reconfigurer()
    return resultat()
  })

  ipcMain.handle(CANAUX_SERVEUR.enregistrerFrequence, (e, secondes: unknown): ResultatConfig | null => {
    if (!expediteurValide(e)) return null
    if (typeof secondes !== 'number' || !Number.isFinite(secondes)) return resultat('Fréquence invalide.', 'CAR-143')
    stockage.enregistrerFrequence(secondes)
    m.replanifier() // prochaine vérification à la nouvelle fréquence, sans requête en plus
    return resultat()
  })

  ipcMain.handle(CANAUX_SERVEUR.tester, (e, adresse: unknown) => (expediteurValide(e) ? tester(adresse) : null))

  // Au réveil du PC, inutile d'attendre la prochaine échéance.
  powerMonitor.on('resume', () => setTimeout(() => void m.verifier(), 3000))

  m.demarrer(1500)
  app.on('before-quit', () => {
    m.arreter()
    notifications.clear()
  })
}
