/**
 * Logique pure d'affichage de l'étude (J5a) : nombres à la française, valeurs et limites en LaTeX, placement des
 * valeurs dans le tableau de variations. Ne dépend que des types du contrat ; testée avec vitest.
 */
import type { Abscisse, NoeudVariation, Point, Troncon, Valeur } from '../logique/fonctions/contrat'
import { scientifique } from './vue'

/** Nombre lisible : 6 chiffres significatifs au plus, virgule décimale, signe moins typographique. */
export function formaterNombre(n: number, chiffres = 6): string {
  if (Number.isNaN(n)) return '?'
  if (!Number.isFinite(n)) return n > 0 ? '+∞' : '−∞'
  const arrondi = Math.round(n)
  if (Math.abs(n - arrondi) <= 1e-10 * Math.max(1, Math.abs(n)) && Math.abs(arrondi) < 1e15) return arrondi === 0 ? '0' : String(arrondi).replace('-', '−')
  const a = Math.abs(n)
  if (a >= 1e9 || a < 1e-5) return scientifique(n, Math.min(chiffres, 4))
  return String(Number(n.toPrecision(chiffres))).replace('.', ',').replace('-', '−')
}

/** Nombre en LaTeX (virgule décimale entre accolades pour KaTeX). */
export function texNombre(n: number): string {
  const t = formaterNombre(n)
  const sci = /^(.*?)10([⁻⁰¹²³⁴⁵⁶⁷⁸⁹]+)$/.exec(t)
  if (sci) {
    const exp = sci[2].replace(/[⁻⁰¹²³⁴⁵⁶⁷⁸⁹]/g, (c) => '-0123456789'['⁻⁰¹²³⁴⁵⁶⁷⁸⁹'.indexOf(c)])
    const m = sci[1].replace('×', '').replace('−', '-').replace(',', '{,}')
    return m === '' ? `10^{${exp}}` : m === '-' ? `-10^{${exp}}` : `${m} \\times 10^{${exp}}`
  }
  return t.replace('−', '-').replace('+∞', '+\\infty').replace('-∞', '-\\infty').replace(',', '{,}')
}

/** Valeur ou limite en texte (cellules du tableau). */
export function texteValeur(v: Valeur): string {
  if (typeof v === 'number') return formaterNombre(v)
  if (v === '+inf') return '+∞'
  if (v === '-inf') return '−∞'
  if (v === 'aucune') return 'pas de limite'
  return '?'
}

/** Valeur ou limite en LaTeX. */
export function texValeur(v: Valeur): string {
  if (typeof v === 'number') return texNombre(v)
  if (v === '+inf') return '+\\infty'
  if (v === '-inf') return '-\\infty'
  if (v === 'aucune') return '\\text{pas de limite}'
  return '\\text{?}'
}

export function texAbscisse(x: Abscisse): string {
  return x === '+inf' ? '+\\infty' : x === '-inf' ? '-\\infty' : texNombre(x)
}

// ---------- Tableau de variations ----------

export type Niveau = 'haut' | 'bas' | 'milieu'

export interface ValeurPlacee {
  texte: string
  niveau: Niveau
}

/**
 * Contenu de la ligne « variations » au nœud i : une valeur (nœud ordinaire) ou, à une valeur interdite, la limite
 * à gauche puis la limite à droite (`gauche` / `droite`, absentes du côté où il n'y a pas de tronçon).
 */
export interface CelluleNoeud {
  interdit: boolean
  unique?: ValeurPlacee
  gauche?: ValeurPlacee
  droite?: ValeurPlacee
}

/** Niveau d'arrivée d'un tronçon (à sa fin) et de départ (à son début). */
const arrivee = (t: Troncon): Niveau => (t.sens === 'monte' ? 'haut' : 'bas')
const depart = (t: Troncon): Niveau => (t.sens === 'monte' ? 'bas' : 'haut')

export function celluleNoeud(noeuds: NoeudVariation[], troncons: Troncon[], i: number): CelluleNoeud {
  const n = noeuds[i]
  const avant = i > 0 ? troncons[i - 1] : undefined
  const apres = i < noeuds.length - 1 ? troncons[i] : undefined
  if (n.interdit) {
    return {
      interdit: true,
      gauche: avant ? { texte: texteValeur(n.gauche), niveau: arrivee(avant) } : undefined,
      droite: apres ? { texte: texteValeur(n.droite), niveau: depart(apres) } : undefined
    }
  }
  // Valeur affichée : f(x) si x est dans Df ; sinon la limite du côté intérieur (bornes ouvertes, infinis).
  let valeur: Valeur = n.valeur
  if (typeof valeur !== 'number') {
    if (i === 0) valeur = n.droite
    else if (i === noeuds.length - 1) valeur = n.gauche
  }
  const nivAvant = avant ? arrivee(avant) : undefined
  const nivApres = apres ? depart(apres) : undefined
  const niveau: Niveau = nivAvant && nivApres ? (nivAvant === nivApres ? nivAvant : 'milieu') : (nivAvant ?? nivApres ?? 'milieu')
  return { interdit: false, unique: { texte: texteValeur(valeur), niveau } }
}

/**
 * Contenu de la ligne « signe de f' » au nœud : « 0 » si f' s'y annule, « ‖ » si x est interdit ou si f' n'y est pas
 * définie (|x| en 0), rien sinon (bornes infinies).
 */
export function signeAuNoeud(n: NoeudVariation, derivee?: (x: number) => number): '' | '0' | '‖' {
  if (n.interdit) return '‖'
  if (typeof n.x !== 'number' || !derivee) return ''
  let d: number
  try {
    d = derivee(n.x)
  } catch {
    return ''
  }
  if (Number.isNaN(d)) return typeof n.valeur === 'number' ? '‖' : ''
  return Math.abs(d) < 1e-7 ? '0' : ''
}

// ---------- Limites ----------

/** Une ligne de limite en LaTeX, ex. « \lim_{x \to 2^{-}} f(x) = -\infty ». */
export function limites(noeuds: NoeudVariation[], nom = 'f'): string[] {
  const lignes: string[] = []
  const lim = (vers: string, v: Valeur): string => `\\lim\\limits_{x \\to ${vers}} ${nom}(x) = ${texValeur(v)}`
  const cote = (n: NoeudVariation, signe: '-' | '+'): string => `{${n.xTex || texAbscisse(n.x)}}^{${signe}}`
  noeuds.forEach((n, i) => {
    const premier = i === 0
    const dernier = i === noeuds.length - 1
    if (n.x === '-inf') lignes.push(lim('-\\infty', n.droite))
    else if (n.x === '+inf') lignes.push(lim('+\\infty', n.gauche))
    else if (n.interdit) {
      if (!premier) lignes.push(lim(cote(n, '-'), n.gauche))
      if (!dernier) lignes.push(lim(cote(n, '+'), n.droite))
    } else if (typeof n.valeur !== 'number') {
      if (premier) lignes.push(lim(cote(n, '+'), n.droite))
      else if (dernier) lignes.push(lim(cote(n, '-'), n.gauche))
    }
  })
  return lignes
}

export const LIBELLES_POINTS: Record<Point, string> = {
  definition: 'Ensemble de définition',
  derivee: 'Dérivée',
  racines: 'Racines',
  limites: 'Limites',
  variations: 'Variations',
  integrale: 'Intégrale'
}

/** Message d'une exception levée par le moteur, en français et sans pile. */
export function messageErreur(e: unknown): string {
  const brut = e instanceof Error ? e.message : typeof e === 'string' ? e : ''
  if (/à écrire/i.test(brut)) return 'Le moteur de calcul n’est pas encore prêt.'
  return brut ? `Le calcul a échoué : ${brut}` : 'Le calcul a échoué.'
}
