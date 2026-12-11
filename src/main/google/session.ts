import { session, type Session } from 'electron'
import { agentUtilisateurChrome, secChUaChrome } from './liens'

/** Session persistante partagée par Classroom et Gmail : une seule connexion Google, gardée entre deux lancements. */
export const PARTITION_GOOGLE = 'persist:google'

/** Seule permission accordée : écrire dans le presse-papiers (boutons « Copier le lien » de Google). */
const PERMISSIONS_ACCORDEES = new Set<string>(['clipboard-sanitized-write'])

let configuree: Session | null = null

export function sessionGoogle(): Session {
  const ses = session.fromPartition(PARTITION_GOOGLE)
  if (configuree !== ses) {
    configurer(ses)
    configuree = ses
  }
  return ses
}

function configurer(ses: Session): void {
  const chrome = process.versions.chrome
  // Agent utilisateur de Chrome stable (sans « Electron » ni « Cartable ») : condition pour que Google accepte la connexion.
  ses.setUserAgent(agentUtilisateurChrome(chrome), 'fr-FR,fr,en-US,en')
  ses.setSpellCheckerLanguages(['fr'])

  // Sur la page de connexion SEULEMENT (coût négligeable) : Sec-CH-UA cohérent avec l'agent utilisateur.
  ses.webRequest.onBeforeSendHeaders({ urls: ['https://accounts.google.com/*'] }, (details, rappel) => {
    const entetes = details.requestHeaders
    for (const cle of Object.keys(entetes)) {
      if (cle.toLowerCase() === 'sec-ch-ua' && !/Google Chrome/.test(entetes[cle])) entetes[cle] = secChUaChrome(chrome)
    }
    rappel({ requestHeaders: entetes })
  })

  // Permissions refusées par défaut (notifications, caméra, micro, position, plein écran, MIDI, USB…).
  ses.setPermissionRequestHandler((_wc, permission, rappel) => rappel(PERMISSIONS_ACCORDEES.has(permission)))
  ses.setPermissionCheckHandler((_wc, permission) => PERMISSIONS_ACCORDEES.has(permission))
  ses.setDevicePermissionHandler(() => false)
  ses.setDisplayMediaRequestHandler((_req, rappel) => rappel({}))
}
