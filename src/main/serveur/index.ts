import { app, ipcMain, Notification, powerMonitor, type BrowserWindow } from 'electron'
import { hostname, networkInterfaces } from 'node:os'
import { CANAUX_SERVEUR, majuscule, type ConfigServeur, type ResultatConfig, type ResultatTest } from '../../shared/serveur'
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

function interroger(adresse: string, jeton: string): ReturnType<typeof interrogerServeur> {
  return interrogerServeur({ adresse, jeton, appareil: hostname(), version: app.getVersion() })
}

function resultat(message?: string): ResultatConfig {
  const config: ConfigServeur = stockage.configPublique()
  return message ? { ok: false, message, config } : { ok: true, config }
}

async function tester(adresseSaisie: unknown): Promise<ResultatTest> {
  let adresse = stockage.lireAdresse()
  if (typeof adresseSaisie === 'string' && adresseSaisie.trim()) {
    const v = validerAdresse(adresseSaisie)
    if (!v.ok) return { ok: false, titre: 'Adresse invalide', detail: v.message }
    adresse = v.adresse
  }
  if (!adresse) return { ok: false, titre: 'Aucune adresse', detail: 'Saisis l’adresse du serveur (http://…:port).' }
  const jeton = stockage.lireJeton()
  if (!jeton) return { ok: false, titre: 'Aucun jeton', detail: 'Enregistre d’abord le jeton Cartable.' }
  if (!surTailnet(networkInterfaces())) {
    return { ok: false, titre: 'Ce PC n’est pas sur Tailscale', detail: 'Connecte-toi au tailnet puis réessaie.' }
  }
  const r = await interroger(adresse, jeton)
  switch (r.type) {
    case 'succes': {
      const n = r.donnees.problemes.length
      return {
        ok: true,
        titre: r.donnees.etat === 'ok' ? 'Connexion réussie : tout va bien' : `Connexion réussie : ${n > 1 ? `${n} problèmes` : 'un problème'} signalé${n > 1 ? 's' : ''}`,
        detail: `${r.donnees.sites?.length ?? 0} sites, ${r.donnees.services?.length ?? 0} services suivis.`,
        ms: r.ms
      }
    }
    case 'refus':
      return { ok: false, titre: 'Jeton refusé', detail: `Le serveur répond ${r.code} : vérifie le jeton Cartable.`, ms: r.ms }
    case 'echec':
      return {
        ok: false,
        titre: r.sansReponse ? 'Le serveur ne répond pas' : 'Le serveur répond, mais pas comme prévu',
        detail: majuscule(r.message) + '.',
        ms: r.ms
      }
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
    publier: (i) => versRendu(CANAUX_SERVEUR.changement, i),
    notifier
  })
  const m = moniteur

  ipcMain.handle(CANAUX_SERVEUR.instantane, (e) => (expediteurValide(e) ? m.instantane() : null))
  ipcMain.handle(CANAUX_SERVEUR.actualiser, (e) => (expediteurValide(e) ? m.verifier() : null))
  ipcMain.handle(CANAUX_SERVEUR.config, (e) => (expediteurValide(e) ? stockage.configPublique() : null))

  ipcMain.handle(CANAUX_SERVEUR.enregistrerAdresse, (e, saisie: unknown): ResultatConfig | null => {
    if (!expediteurValide(e)) return null
    if (typeof saisie !== 'string') return resultat('Adresse invalide.')
    if (!saisie.trim()) {
      stockage.enregistrerAdresse('')
    } else {
      const v = validerAdresse(saisie)
      if (!v.ok) return resultat(v.message)
      stockage.enregistrerAdresse(v.adresse)
    }
    void m.reconfigurer()
    return resultat()
  })

  ipcMain.handle(CANAUX_SERVEUR.enregistrerJeton, (e, saisie: unknown): ResultatConfig | null => {
    if (!expediteurValide(e)) return null
    if (typeof saisie !== 'string') return resultat('Jeton invalide.')
    const v = validerJeton(saisie)
    if (!v.ok) return resultat(v.message)
    try {
      stockage.enregistrerJeton(v.jeton)
    } catch {
      return resultat('Chiffrement indisponible sur ce PC : jeton non enregistré.')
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
    if (typeof secondes !== 'number' || !Number.isFinite(secondes)) return resultat('Fréquence invalide.')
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
