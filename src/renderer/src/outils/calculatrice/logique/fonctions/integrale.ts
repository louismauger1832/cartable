import type { Expression, Integrale } from './contrat'
import type { Fx } from './compilation'
import { domaine } from './domaine'
import type { Noeud } from './noeuds'

/**
 * Intégrale de a à b par Gauss-Kronrod 7-15 adaptatif (on coupe en deux l'intervalle de plus grande erreur),
 * erreur estimée = somme des |K15 − G7|. Refus (avec question Wolfram) si f n'est pas définie sur tout [a ; b]
 * ou si la précision n'est pas atteinte (intégrale impropre, oscillations violentes).
 */

const XGK = [
  0.991455371120812639206854697526329, 0.949107912342758524526189684047851, 0.864864423359769072789712788640926,
  0.741531185599394439863864773280788, 0.586087235467691130294144845693013, 0.405845151377397166906606412076961,
  0.207784955007898467600689403773245, 0
]
const WGK = [
  0.02293532201052922496373200805897, 0.063092092629978553290700663189204, 0.104790010322250183839876322541518,
  0.140653259715525918745189590510238, 0.16900472663926790282658342659855, 0.190350578064785409913256402421014,
  0.204432940075298892414161999234649, 0.209482141084727828012999174891714
]
/** Poids de Gauss 7 points (nœuds XGK[1], XGK[3], XGK[5], XGK[7]). */
const WG = [0.129484966168869693270611432679082, 0.27970539148927666790146777142378, 0.381830050505118944950369775488975, 0.417959183673469387755102040816327]

interface Morceau {
  a: number
  b: number
  k: number
  err: number
}

/** K15 et |K15 − G7| sur [a ; b] ; NaN si f n'est pas finie en un nœud. */
function gk15(f: Fx, a: number, b: number): Morceau {
  const c = 0.5 * (a + b)
  const h = 0.5 * (b - a)
  const fc = f(c)
  let k = WGK[7] * fc
  let g = WG[3] * fc
  let fini = Number.isFinite(fc)
  for (let i = 0; i < 7; i++) {
    const dx = h * XGK[i]
    const f1 = f(c - dx)
    const f2 = f(c + dx)
    if (!Number.isFinite(f1) || !Number.isFinite(f2)) fini = false
    k += WGK[i] * (f1 + f2)
    if (i % 2 === 1) g += WG[(i - 1) / 2] * (f1 + f2)
  }
  if (!fini) return { a, b, k: NaN, err: NaN }
  return { a, b, k: k * h, err: Math.abs((k - g) * h) }
}

/** Intégration adaptative brute (sans contrôle de domaine). */
export function gaussKronrod(f: Fx, a: number, b: number, tolRel = 1e-10, maxMorceaux = 2000): { valeur: number; erreur: number; ok: boolean } {
  if (a === b) return { valeur: 0, erreur: 0, ok: true }
  const s = a < b ? 1 : -1
  const lo = Math.min(a, b)
  const hi = Math.max(a, b)
  const morceaux: Morceau[] = [gk15(f, lo, hi)]
  if (Number.isNaN(morceaux[0].k)) return { valeur: NaN, erreur: NaN, ok: false }
  for (let it = 0; it < maxMorceaux; it++) {
    let total = 0
    let err = 0
    let pire = 0
    for (let i = 0; i < morceaux.length; i++) {
      total += morceaux[i].k
      err += morceaux[i].err
      if (morceaux[i].err > morceaux[pire].err) pire = i
    }
    if (err <= Math.max(1e-13, tolRel * Math.abs(total))) return { valeur: s * total, erreur: err, ok: true }
    const m = morceaux[pire]
    const milieu = 0.5 * (m.a + m.b)
    if (milieu === m.a || milieu === m.b) return { valeur: s * total, erreur: err, ok: false }
    const g = gk15(f, m.a, milieu)
    const d = gk15(f, milieu, m.b)
    if (Number.isNaN(g.k) || Number.isNaN(d.k)) return { valeur: NaN, erreur: NaN, ok: false }
    morceaux[pire] = g
    morceaux.push(d)
  }
  let total = 0
  let err = 0
  for (const m of morceaux) {
    total += m.k
    err += m.err
  }
  return { valeur: s * total, erreur: err, ok: err <= 1e-6 * Math.max(1, Math.abs(total)) }
}

const fmt = (v: number): string => String(Number(v.toPrecision(12)))

export function integrerArbre(f: Expression, arbre: Noeud | null, a: number, b: number): Integrale {
  const question = `integrate ${f.texte} from x = ${fmt(a)} to ${fmt(b)}`
  if (!Number.isFinite(a) || !Number.isFinite(b))
    return { ok: false, raison: 'Les bornes doivent être des nombres.', questionWolfram: question }
  if (a === b) return { ok: true, valeur: 0, erreur: 0 }
  const lo = Math.min(a, b)
  const hi = Math.max(a, b)
  const F = f.evaluer
  if (!Number.isFinite(F(lo)) || !Number.isFinite(F(hi)))
    return { ok: false, raison: 'f n\'est pas définie à une borne de l\'intervalle.', questionWolfram: question }
  if (arbre) {
    try {
      const d = domaine(arbre, F, [lo, hi])
      const couvre = d.intervalles.some((i) => i.de === lo && i.deInclus && i.a === hi && i.aInclus)
      if (!couvre)
        return { ok: false, raison: 'f n\'est pas définie sur tout l\'intervalle [a ; b].', questionWolfram: question }
    } catch {
      // contrôle par les nœuds d'intégration seulement
    }
  }
  const r = gaussKronrod(F, lo, hi)
  if (Number.isNaN(r.valeur))
    return { ok: false, raison: 'f n\'est pas définie sur tout l\'intervalle [a ; b].', questionWolfram: question }
  if (!r.ok)
    return { ok: false, raison: 'Précision insuffisante (intégrale impropre ou trop oscillante).', questionWolfram: question }
  const valeur = a < b ? r.valeur : -r.valeur
  return { ok: true, valeur, erreur: r.erreur }
}
