/** Constantes partagées. */
export const NOM_APP = 'Cartable'
export const APP_ID = 'app.cartable'

/** Couleurs du thème (doublées dans src/renderer/src/theme/variables.css). */
export const COULEURS = {
  fond: '#0f1115',
  carte: '#16181c',
  bordure: '#262a31',
  texte: '#e6e8eb',
  texteSecondaire: '#8b93a1',
  accent: '#5874a8'
} as const

export const PAGES_VALIDES = ['accueil', 'cours', 'gmail', 'agenda', 'drive', 'parametres'] as const
