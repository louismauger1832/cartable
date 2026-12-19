import type { Sens } from './contrat'
import type { Valeur } from '../fonctions/contrat'

/**
 * Estimations sur les termes calculés (`certain: false` côté étude) : sens de variation et limite.
 * Entrée : termes bruts de n0 à n0 + R.length − 1 (±Infinity = débordement, NaN = terme inexistant).
 */

export interface Plage {
  /** Indice du premier terme de la plage (termes finis consécutifs). */
  debut: number
  /** Indice après le dernier terme de la plage. */
  fin: number
  /** Ce qui arrête la plage : rien (fin des termes), débordement ou terme inexistant. */
  arret: 'fin' | 'debordement' | 'inexistant'
  /** Signe du terme qui déborde (débordement). */
  signeArret: number
}

/** Plus longue suite de termes finis consécutifs commençant au premier terme fini. */
export function plage(R: ArrayLike<number>): Plage {
  let debut = 0
  while (debut < R.length && !Number.isFinite(R[debut])) debut++
  let fin = debut
  while (fin < R.length && Number.isFinite(R[fin])) fin++
  if (fin >= R.length) return { debut, fin, arret: 'fin', signeArret: 0 }
  const v = R[fin]
  if (v === Infinity || v === -Infinity) return { debut, fin, arret: 'debordement', signeArret: Math.sign(v) }
  return { debut, fin, arret: 'inexistant', signeArret: 0 }
}

const signe = (v: number): number => (v > 0 ? 1 : v < 0 ? -1 : 0)

/** Différences « nulles » à la précision du calcul près. */
function signeDiff(a: number, b: number): number {
  const d = b - a
  return Math.abs(d) <= 1e-12 * Math.max(1, Math.abs(a), Math.abs(b)) ? 0 : signe(d)
}

/**
 * Sens estimé : signe des différences successives sur la plage. Monotone à partir du rang qui suit le dernier
 * changement de signe, si ce rang est dans la première moitié de la plage ; sinon non monotone.
 */
export function estimerSens(R: ArrayLike<number>, n0: number): { valeur: Sens; aPartirDe: number } {
  const p = plage(R)
  if (p.arret === 'inexistant' || p.fin - p.debut < 3) return { valeur: 'inconnu', aPartirDe: n0 }
  let dernier = 0
  let changement = -1
  // dernière différence non nulle : au-delà, la suite a convergé à la précision du calcul et ne dit plus rien
  let actif = p.debut
  for (let i = p.debut; i + 1 < p.fin; i++) {
    const s = signeDiff(R[i], R[i + 1])
    if (s === 0) continue
    if (dernier !== 0 && s !== dernier) changement = i
    dernier = s
    actif = i
  }
  if (dernier === 0) return { valeur: 'constante', aPartirDe: n0 + p.debut }
  if (changement >= 0 && changement - p.debut >= (actif - p.debut + 1) / 2)
    return { valeur: 'non monotone', aPartirDe: n0 + p.debut }
  const depart = changement >= 0 ? changement : p.debut
  return { valeur: dernier > 0 ? 'croissante' : 'decroissante', aPartirDe: n0 + depart }
}

/** Extrapolation d'Aitken sur trois termes (convergence géométrique), NaN si elle ne s'applique pas. */
function aitken(a: number, b: number, c: number): number {
  const d1 = b - a
  const d2 = c - b
  if (d1 === 0) return c
  const r = d2 / d1
  if (!(Math.abs(r) < 0.95) || !Number.isFinite(r)) return NaN
  return c + (d2 * r) / (1 - r)
}

/**
 * Limite estimée : convergence (différences minuscules ou extrapolation d'Aitken stable), divergence vers ±∞
 * (débordement, ou |uₙ| croissant à accroissements non décroissants), oscillation entretenue (différences de signes
 * alternés qui ne diminuent pas : pas de limite), sinon inconnue.
 */
export function estimerLimite(R: ArrayLike<number>): Valeur {
  const p = plage(R)
  if (p.arret === 'inexistant') return 'inconnue'
  const t = Array.prototype.slice.call(R, p.debut, p.fin) as number[]
  if (p.arret === 'debordement') {
    // la suite dépasse la capacité de calcul : divergence si les derniers termes vont dans ce sens
    const q = t.slice(-4)
    if (q.length >= 2 && q.every((v, i) => i === 0 || Math.abs(v) >= Math.abs(q[i - 1])))
      return p.signeArret > 0 ? '+inf' : '-inf'
    return 'inconnue'
  }
  const L = t.length
  if (L < 6) return 'inconnue'
  const v = t[L - 1]
  const echelle = Math.max(1, Math.abs(v))
  // convergence franche
  let minuscules = true
  for (let i = L - 5; i < L; i++) if (Math.abs(t[i] - t[i - 1]) > 1e-10 * echelle) minuscules = false
  if (minuscules) return v
  // convergence géométrique : deux extrapolations d'Aitken concordantes
  const A1 = aitken(t[L - 3], t[L - 2], t[L - 1])
  const A2 = aitken(t[L - 4], t[L - 3], t[L - 2])
  const A3 = aitken(t[L - 5], t[L - 4], t[L - 3])
  if (
    Number.isFinite(A1) &&
    Number.isFinite(A2) &&
    Number.isFinite(A3) &&
    Math.abs(A1 - A2) <= 1e-7 * Math.max(1, Math.abs(A1)) &&
    Math.abs(A2 - A3) <= 1e-6 * Math.max(1, Math.abs(A1))
  )
    return A1
  // divergence : sur la dernière moitié, même signe et |uₙ| strictement croissant ; accroissement du dernier quart
  // au moins 0,9 fois celui du quart précédent (n, n², 2ⁿ oui ; 2 − 1/n, ln n, √n non : prudence), ou |uₙ| énorme
  const w = Math.floor(L / 4)
  if (w >= 3) {
    const queue = t.slice(-2 * w - 1).map(Math.abs)
    const s = signe(v)
    const memeSigne = s !== 0 && t.slice(-2 * w - 1).every((x) => signe(x) === s)
    let croissant = true
    for (let i = 1; i < queue.length; i++) if (!(queue[i] > queue[i - 1])) croissant = false
    if (memeSigne && croissant) {
      const d1 = queue[w] - queue[0]
      const d2 = queue[2 * w] - queue[w]
      if (d2 >= 0.9 * d1 || queue[2 * w] > 1e15) return s > 0 ? '+inf' : '-inf'
    }
  }
  // oscillation entretenue : 20 dernières différences de signes alternés, amplitude qui ne diminue pas
  if (L >= 60) {
    const d = (i: number): number => t[i] - t[i - 1]
    let alterne = true
    for (let i = L - 20; i < L; i++) if (!(d(i) * d(i - 1) < 0)) alterne = false
    if (alterne) {
      let recent = 0
      let ancien = 0
      for (let i = L - 10; i < L; i++) recent += Math.abs(d(i))
      for (let i = L - 60; i < L - 50; i++) ancien += Math.abs(d(i))
      if (recent >= 0.9 * ancien && recent > 1e-9 * 10 * echelle) return 'aucune'
    }
  }
  return 'inconnue'
}
