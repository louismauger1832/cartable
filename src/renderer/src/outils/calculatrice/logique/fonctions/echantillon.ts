import type { Fx } from './compilation'

/**
 * Échantillonnage du graphe, appelé à chaque redessin (240 Hz) : une seule allocation (le tableau rendu), aucune
 * fermeture créée par appel. y = NaN aux points hors domaine, aux valeurs infinies et au voisinage d'une asymptote
 * verticale (détectée par bisection quand deux points voisins sont suspects : changement de signe ou milieu hors
 * de l'encadrement).
 */

/** Vrai si |f| explose entre x0 et x1 (asymptote ou trou), faux si la courbe est continue entre les deux. */
export function coupureEntre(f: Fx, x0: number, y0: number, x1: number, y1: number): boolean {
  const base = Math.max(Math.abs(y0), Math.abs(y1))
  let l = x0
  let yl = y0
  let r = x1
  let yr = y1
  for (let i = 0; i < 12; i++) {
    const m = 0.5 * (l + r)
    if (m === l || m === r) return false
    const ym = f(m)
    if (!Number.isFinite(ym)) return true
    if (yl * yr < 0) {
      if (yl * ym < 0) {
        r = m
        yr = ym
      } else {
        l = m
        yl = ym
      }
    } else if (Math.abs(yl) > Math.abs(yr)) {
      r = m
      yr = ym
    } else {
      l = m
      yl = ym
    }
    if (Math.max(Math.abs(yl), Math.abs(yr)) > 50 * base + 1e-12) return true
  }
  return false
}

export function echantillonnerFx(f: Fx, xMin: number, xMax: number, n: number): Float64Array {
  const nb = Math.max(2, Math.floor(n))
  const sortie = new Float64Array(2 * nb)
  if (!(Number.isFinite(xMin) && Number.isFinite(xMax)) || xMax <= xMin) {
    sortie.fill(NaN)
    return sortie
  }
  const pas = (xMax - xMin) / (nb - 1)
  for (let i = 0; i < nb; i++) {
    const x = i === nb - 1 ? xMax : xMin + i * pas
    const y = f(x)
    sortie[2 * i] = x
    sortie[2 * i + 1] = Number.isFinite(y) ? y : NaN
  }
  // Asymptotes : entre deux points finis voisins suspects, on coupe (NaN sur le point le moins éloigné de l'axe…
  // c'est-à-dire de plus petite valeur absolue, pour garder la montée de la courbe vers l'asymptote).
  let x0 = sortie[0]
  let y0 = sortie[1]
  for (let i = 1; i < nb; i++) {
    const x1 = sortie[2 * i]
    const y1 = sortie[2 * i + 1]
    if (y0 === y0 && y1 === y1) {
      const ym = f(0.5 * (x0 + x1))
      const bas = y0 < y1 ? y0 : y1
      const haut = y0 < y1 ? y1 : y0
      const marge = haut - bas
      const suspect = y0 * y1 < 0 || !(ym >= bas - marge && ym <= haut + marge)
      if (suspect && coupureEntre(f, x0, y0, x1, y1)) {
        if (Math.abs(y0) < Math.abs(y1)) sortie[2 * i - 1] = NaN
        else sortie[2 * i + 1] = NaN
      }
    }
    x0 = x1
    y0 = sortie[2 * i + 1]
  }
  return sortie
}
