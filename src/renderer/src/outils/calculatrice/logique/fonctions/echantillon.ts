import type { Fx } from './compilation'

/**
 * Échantillonnage du graphe, appelé à chaque redessin (240 Hz) : une seule allocation par appel (le tableau rendu ;
 * les tampons de travail sont gardés d'un appel à l'autre), aucune fermeture créée par appel.
 * - y = NaN aux points hors domaine, aux valeurs infinies et au voisinage d'une asymptote verticale (détectée par
 *   bisection quand deux points voisins sont suspects : changement de signe ou milieu hors de l'encadrement).
 * - Bords du domaine (v4) : entre deux échantillons dont l'un est défini et l'autre non, 30 bissections trouvent le
 *   dernier point défini et l'ajoutent, pour que la courbe aille jusqu'au bord (ln x plonge vers −∞ près de 0, √x
 *   part de 0). Le tableau rendu compte donc n + (nombre de bords visibles) paires [x, y], toujours en x croissant :
 *   sa longueur est 2·(n + k), k ≥ 0.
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

/** Tampons de travail réutilisés (agrandis si besoin, jamais rendus). */
let tamponX = new Float64Array(0)
let tamponY = new Float64Array(0)
let tamponDef = new Uint8Array(0)

/** Dernier point défini entre `defini` (f finie) et `nonDefini` (f non finie), par 30 bissections. */
function bord(f: Fx, defini: number, nonDefini: number): number {
  let l = defini
  let r = nonDefini
  for (let i = 0; i < 30; i++) {
    const m = 0.5 * (l + r)
    if (m === l || m === r) break
    if (Number.isFinite(f(m))) l = m
    else r = m
  }
  return l
}

export function echantillonnerFx(f: Fx, xMin: number, xMax: number, n: number): Float64Array {
  const nb = Math.max(2, Math.floor(n))
  if (!(Number.isFinite(xMin) && Number.isFinite(xMax)) || xMax <= xMin) {
    const vide = new Float64Array(2 * nb)
    vide.fill(NaN)
    return vide
  }
  if (tamponX.length < nb) {
    tamponX = new Float64Array(nb)
    tamponY = new Float64Array(nb)
    tamponDef = new Uint8Array(nb)
  }
  const xs = tamponX
  const ys = tamponY
  const def = tamponDef
  const pas = (xMax - xMin) / (nb - 1)
  let bords = 0
  for (let i = 0; i < nb; i++) {
    const x = i === nb - 1 ? xMax : xMin + i * pas
    const y = f(x)
    const d = Number.isFinite(y)
    xs[i] = x
    ys[i] = d ? y : NaN
    def[i] = d ? 1 : 0
    if (i > 0 && def[i] !== def[i - 1]) bords++
  }
  // Asymptotes : entre deux points finis voisins suspects, on coupe (NaN sur le point de plus petite valeur absolue,
  // pour garder la montée de la courbe vers l'asymptote).
  let x0 = xs[0]
  let y0 = ys[0]
  for (let i = 1; i < nb; i++) {
    const x1 = xs[i]
    const y1 = ys[i]
    if (y0 === y0 && y1 === y1) {
      const ym = f(0.5 * (x0 + x1))
      const bas = y0 < y1 ? y0 : y1
      const haut = y0 < y1 ? y1 : y0
      const marge = haut - bas
      const suspect = y0 * y1 < 0 || !(ym >= bas - marge && ym <= haut + marge)
      if (suspect && coupureEntre(f, x0, y0, x1, y1)) {
        if (Math.abs(y0) < Math.abs(y1)) ys[i - 1] = NaN
        else ys[i] = NaN
      }
    }
    x0 = x1
    y0 = ys[i]
  }
  // Sortie : échantillons + un point au bord du domaine à chaque passage défini ↔ non défini.
  const sortie = new Float64Array(2 * (nb + bords))
  let k = 0
  for (let i = 0; i < nb; i++) {
    if (i > 0 && def[i] !== def[i - 1]) {
      const xb = def[i - 1] ? bord(f, xs[i - 1], xs[i]) : bord(f, xs[i], xs[i - 1])
      const yb = f(xb)
      sortie[k++] = xb
      sortie[k++] = Number.isFinite(yb) ? yb : NaN
    }
    sortie[k++] = xs[i]
    sortie[k++] = ys[i]
  }
  return sortie
}