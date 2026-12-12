import type { MessageLu } from '../../../../shared/gmail'

/** Document affiché dans le cadre d'un mail et suivi de sa hauteur (logique pure, testée). Voir CorpsMail.tsx. */

type Fond = MessageLu['fond']

const POLICE = "'Segoe UI', system-ui, -apple-system, sans-serif"

/** Apparence par défaut, que le mail peut changer. `racine` : `body` dans le cadre, le conteneur dans l'ombre. */
function styleMail(fond: Fond, racine: string): string {
  const couleurs =
    fond === 'clair'
      ? { texte: '#202124', fond: '#fff', lien: '#1a5fb4', citation: '#5f6368', trait: '#dadce0' }
      : { texte: '#e6e8eb', fond: '#16181c', lien: '#8199c6', citation: '#8b93a1', trait: '#323844' }
  return (
    `${racine}{font:14px/1.55 ${POLICE};color:${couleurs.texte};background:${couleurs.fond};overflow-wrap:anywhere}` +
    `a{color:${couleurs.lien}}blockquote{margin:0 0 0 .6em;padding-left:.8em;border-left:2px solid ${couleurs.trait};color:${couleurs.citation}}` +
    'img{max-width:100%}img[src]{height:auto}pre{white-space:pre-wrap}table{max-width:100%}' +
    'img[data-cartable-bloquee]{display:inline-block;min-width:14px;min-height:14px;border-radius:3px;' +
    'background:repeating-linear-gradient(45deg,rgba(128,128,128,.14) 0 6px,rgba(128,128,128,.24) 6px 12px)}'
  )
}

/**
 * Mise en page qui appartient à Cartable : écrite EN LIGNE et en `!important`, elle l'emporte sur toutes les règles
 * du mail, même `!important`. Sans elle, `html,body{height:100%}` (courant dans les newsletters) lierait la hauteur
 * du contenu à celle du cadre : mail coupé, ou cadre qui grandit sans fin.
 */
function verrou(regles: Record<string, string>): string {
  return Object.entries(regles)
    .map(([p, v]) => `${p}:${v}!important`)
    .join(';')
}
const BOITE = {
  position: 'static',
  float: 'none',
  width: 'auto',
  'min-width': '0',
  'max-width': 'none',
  height: 'auto',
  'min-height': '0',
  'max-height': 'none',
  margin: '0',
  border: '0',
  transform: 'none',
  zoom: '1',
  contain: 'none',
  'writing-mode': 'horizontal-tb',
  transition: 'none'
}
const VERROU_HTML = verrou({ ...BOITE, display: 'block', padding: '0', overflow: 'hidden' })
const VERROU_BODY = verrou({ ...BOITE, display: 'block', padding: '0', overflow: 'visible' })
const verrouCorps = (fond: Fond): string =>
  verrou({
    ...BOITE,
    position: 'relative',
    display: 'flow-root',
    'box-sizing': 'border-box',
    padding: fond === 'clair' ? '18px 22px' : '4px 2px 8px',
    // Un tableau plus large que la lecture défile ici, barre comprise dans la hauteur mesurée.
    overflow: 'auto'
  })

/**
 * Conteneur du mail, celui qu'on mesure. Un élément à ce nom plutôt qu'un div : un `</div>` en trop dans le mail
 * (fréquent) refermerait un div, et la suite du mail sortirait du conteneur.
 */
export const CONTENEUR = 'cartable-corps'
export const MARQUEUR = 'meta[name="cartable-mail"]'

function conteneur(html: string, fond: Fond): string {
  return `<${CONTENEUR} style="${verrouCorps(fond)}">${html}</${CONTENEUR}>`
}

export function documentMail(html: string, fond: Fond): string {
  return (
    `<!doctype html><html style="${VERROU_HTML}"><head><meta charset="utf-8"><meta name="cartable-mail" content="1">` +
    `<meta name="referrer" content="no-referrer"><style>html{color-scheme:${fond === 'clair' ? 'light' : 'dark'}}${styleMail(fond, 'body')}</style></head>` +
    `<body style="${VERROU_BODY}">${conteneur(html, fond)}</body></html>`
  )
}

/**
 * Contenu de la racine d'ombre (repli). La protection de l'appli n'est PAS ici : elle est sur `.gm-corps`, hors de la
 * racine d'ombre, où aucune règle du mail ne peut l'atteindre.
 */
export function contenuOmbre(html: string, fond: Fond): string {
  return `<style>${styleMail(fond, CONTENEUR)}</style>${conteneur(html, fond)}`
}

/** Au-delà, le cadre ne grandit plus : le mail défile dans son cadre. */
export const HAUTEUR_MAX = 20_000
/** Changements de hauteur acceptés à largeur égale (images, blocs dépliés) avant de figer le cadre. */
export const MAX_CHANGEMENTS = 40

export interface Hauteur {
  hauteur: number
  defiler: boolean
}

/**
 * Suit la hauteur du contenu. Dernière sécurité : si elle change encore et encore sans que la largeur ait bougé, le
 * contenu dépend du cadre ; on fige et on laisse défiler, plutôt que de refaire la mise en page à chaque image.
 */
export class SuiviHauteur {
  private largeur = -1
  private derniere = -1
  private changements = 0

  /** Hauteur à appliquer au cadre, ou null s'il n'y a rien à changer. */
  mesurer(contenu: number, largeur: number): Hauteur | null {
    const hauteur = Math.min(Math.ceil(contenu), HAUTEUR_MAX)
    if (largeur !== this.largeur) {
      this.largeur = largeur
      this.changements = 0
    } else if (hauteur === this.derniere || this.changements > MAX_CHANGEMENTS) return null
    this.changements++
    if (this.changements > MAX_CHANGEMENTS) return { hauteur: this.derniere, defiler: true }
    this.derniere = hauteur
    return { hauteur, defiler: contenu > HAUTEUR_MAX }
  }
}
