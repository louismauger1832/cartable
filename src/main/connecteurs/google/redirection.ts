import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { ErreurGoogle, analyserErreurOAuth } from './erreurs'
import { stateValide } from './oauth'

/**
 * Serveur de redirection local de la connexion Google (testé sur 127.0.0.1) : écoute sur un port libre choisi par
 * le système, n'accepte que `GET /oauth2callback` avec le bon state, renvoie une page sobre au navigateur, puis se
 * ferme. Délai maximal : 5 minutes. Aucun paramètre reçu n'est journalisé (le code est à usage unique, mais reste
 * confidentiel).
 */

export const CHEMIN_RETOUR = '/oauth2callback'
export const DELAI_CONNEXION_MS = 5 * 60 * 1000
/** Si l'échange du code traîne, le navigateur reçoit quand même une page au bout de ce délai. */
const DELAI_PAGE_MS = 30_000

export interface RetourNavigateur {
  code: string
  /** Envoie la page finale au navigateur (après l'échange du code) et ferme le serveur. */
  terminer(succes: boolean, message?: string): void
}

export interface AttenteRedirection {
  redirectUri: string
  /** Se résout au retour valide du navigateur ; rejette (ErreurGoogle) sur erreur Google, délai ou annulation. */
  resultat: Promise<RetourNavigateur>
  annuler(): void
}

function echapper(texte: string): string {
  return texte.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c)
}

export function pageRetour(succes: boolean, titre: string, detail?: string): string {
  const couleur = succes ? '#8199c6' : '#d29922'
  return `<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8"><title>Cartable</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
html,body{margin:0;height:100%;background:#0f1115;color:#e6e8eb;font-family:Outfit,'Segoe UI',system-ui,sans-serif}
main{min-height:100%;display:grid;place-items:center}
section{max-width:460px;padding:28px 32px;border-radius:16px;background:#16181c;border:1px solid #262a31;text-align:center}
.pastille{width:12px;height:12px;border-radius:50%;background:${couleur};margin:0 auto 16px}
h1{font-size:18px;font-weight:600;margin:0 0 8px}p{font-size:14px;color:#8b93a1;margin:0;line-height:1.5}
</style></head>
<body><main><section><div class="pastille"></div><h1>${echapper(titre)}</h1>${detail ? `<p>${echapper(detail)}</p>` : ''}</section></main></body></html>`
}

const ENTETES = {
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'"
}

function repondre(res: ServerResponse, statut: number, page: string): void {
  if (res.writableEnded) return
  res.writeHead(statut, ENTETES)
  res.end(page)
}

export function ouvrirRedirection(options: { state: string; delaiMs?: number }): Promise<AttenteRedirection> {
  const delaiMs = options.delaiMs ?? DELAI_CONNEXION_MS
  return new Promise((resoudreOuverture, rejeterOuverture) => {
    let fini = false
    let port = 0
    let minuteur: NodeJS.Timeout | undefined
    let resoudre!: (r: RetourNavigateur) => void
    let rejeter!: (e: ErreurGoogle) => void
    const resultat = new Promise<RetourNavigateur>((ok, ko) => {
      resoudre = ok
      rejeter = ko
    })
    // Le rejet est toujours lu par l'appelant ; ceci évite seulement un avertissement « rejet non géré » entre-temps.
    resultat.catch(() => undefined)

    const serveur = createServer((req: IncomingMessage, res: ServerResponse) => {
      // Protection contre le « DNS rebinding » : seul l'hôte exact 127.0.0.1:<port> est accepté.
      if (req.headers.host !== `127.0.0.1:${port}`) return repondre(res, 400, pageRetour(false, 'Demande refusée'))
      const url = new URL(req.url ?? '/', `http://127.0.0.1:${port}`)
      if (req.method !== 'GET' || url.pathname !== CHEMIN_RETOUR) return repondre(res, 404, pageRetour(false, 'Page introuvable'))
      if (fini) return repondre(res, 410, pageRetour(false, 'Cette connexion est déjà terminée', 'Retourne dans Cartable.'))

      const q = url.searchParams
      if (!stateValide(options.state, q.get('state'))) {
        // Mauvais state : refusé, mais l'attente continue (une page tierce ne peut pas faire échouer la connexion).
        return repondre(res, 400, pageRetour(false, 'Demande refusée', 'Cette réponse ne correspond pas à la connexion lancée par Cartable.'))
      }
      const erreur = q.get('error')
      if (erreur) {
        const e = analyserErreurOAuth(
          { error: erreur, error_description: q.get('error_description') ?? undefined, error_subtype: q.get('error_subtype') ?? undefined },
          'consentement'
        )
        repondre(res, 200, pageRetour(false, e.titre, 'Retourne dans Cartable pour la suite.'))
        terminer()
        rejeter(e)
        return
      }
      const code = q.get('code')
      if (!code || code.length > 2048) return repondre(res, 400, pageRetour(false, 'Réponse de Google incomplète', 'Recommence depuis Cartable.'))

      fini = true
      clearTimeout(minuteur)
      let pageEnvoyee = false
      const envoyerPage = (succes: boolean, message?: string): void => {
        if (pageEnvoyee) return
        pageEnvoyee = true
        clearTimeout(secours)
        repondre(
          res,
          200,
          succes
            ? pageRetour(true, 'Cartable est connecté, tu peux fermer cet onglet')
            : pageRetour(false, message ?? 'La connexion a échoué', 'Retourne dans Cartable pour la suite.')
        )
        terminer()
      }
      const secours = setTimeout(() => envoyerPage(false, 'Retourne dans Cartable pour voir le résultat'), DELAI_PAGE_MS)
      resoudre({ code, terminer: envoyerPage })
    })

    function terminer(): void {
      fini = true
      clearTimeout(minuteur)
      serveur.close()
      // Ferme aussi les connexions « keep-alive » du navigateur, sinon le port reste ouvert.
      setImmediate(() => serveur.closeAllConnections())
    }

    serveur.on('error', (e) => {
      if (!port) rejeterOuverture(new ErreurGoogle('inconnue', { raison: e.message, detail: 'Impossible d’ouvrir le port local de connexion.' }))
    })
    serveur.listen(0, '127.0.0.1', () => {
      port = (serveur.address() as AddressInfo).port
      minuteur = setTimeout(() => {
        if (fini) return
        terminer()
        rejeter(new ErreurGoogle('delai'))
      }, delaiMs)
      resoudreOuverture({
        redirectUri: `http://127.0.0.1:${port}${CHEMIN_RETOUR}`,
        resultat,
        annuler: () => {
          if (fini) return
          terminer()
          rejeter(new ErreurGoogle('annule'))
        }
      })
    })
  })
}
