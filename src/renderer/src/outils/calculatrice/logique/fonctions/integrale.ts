import type { Expression, Integrale } from './contrat'
import type { Fx } from './compilation'
import { domaine } from './domaine'
import type { Noeud } from './noeuds'

/**
 * Intégrale de a à b par Gauss-Kronrod 7-15 adaptatif (on coupe en deux l'intervalle de plus grande erreur),
 * erreur estimée = somme des |K15 − G7|. Refus (avec question Wolfram) si f n'est pas définie sur tout [a ; b]
 * ou si la précision n'est pas atteinte (oscillations violentes, singularité intérieure).
 * J5c : borne a = −∞ et/ou b = +∞ (intégrale impropre). Chaque côté infini est ramené à ∫₀^∞ h(u) du (h = f(a + u),
 * f(b − u), ou f(u) + f(−u) sur ℝ), dont la queue est d'abord jugée (voir `queue`), puis calculée par u = t / (1 − t).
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

/**
 * Nombre de morceaux de départ utilisé par `integrer` (v2, verdict J5c M1) : [a ; b] est d'abord coupé en DEPART
 * morceaux égaux (15 000 points denses), pour qu'une fonction concentrée loin du milieu (N(50 ; 1) sur ℝ, e^(−x) sur
 * [0 ; 10⁶]) ne passe pas entre les nœuds d'un seul Gauss-Kronrod (K15 = G7 ≈ 0 annoncé sûr).
 * v3 : les deux morceaux extrêmes sont en plus coupés géométriquement vers chaque borne (L/2, L/4… jusqu'à L·2⁻²⁰ ≈
 * 1e-6·L), pour une fonction concentrée contre une borne d'un très grand intervalle (e^(−x) de 0 à 10⁹).
 * LIMITE (acceptée, verdict v2) : une bosse plus étroite que ~1/15 000 de l'intervalle étudié et loin des bornes
 * (N(10⁴ ; 1) sur ℝ, après changement de variable) peut encore passer entre tous les nœuds : f y vaut 0 en flottant
 * partout où l'on regarde, rien ne la signale sans calcul symbolique.
 */
export const DEPART = 1000

/** Points de coupe de départ : n morceaux égaux, plus la coupe géométrique vers les deux bornes si n > 1. */
function coupesDepart(lo: number, hi: number, n: number): number[] {
  const L = hi - lo
  const pts: number[] = [lo, hi]
  for (let i = 1; i < n; i++) pts.push(lo + (L * i) / n)
  if (n > 1)
    for (let k = 1; k <= 20; k++) {
      const d = L * 2 ** -k
      pts.push(lo + d, hi - d)
    }
  pts.sort((x, y) => x - y)
  return pts.filter((x, i) => x >= lo && x <= hi && (i === 0 || x > pts[i - 1]))
}

/** Intégration adaptative brute (sans contrôle de domaine), à partir de `depart` morceaux égaux (+ coupe géométrique). */
export function gaussKronrod(
  f: Fx,
  a: number,
  b: number,
  tolRel = 1e-10,
  maxMorceaux = 2000,
  depart = 1
): { valeur: number; erreur: number; ok: boolean } {
  if (a === b) return { valeur: 0, erreur: 0, ok: true }
  const s = a < b ? 1 : -1
  const lo = Math.min(a, b)
  const hi = Math.max(a, b)
  const coupes = coupesDepart(lo, hi, Math.max(1, Math.floor(depart)))
  const morceaux: Morceau[] = []
  for (let i = 0; i + 1 < coupes.length; i++) {
    const m = gk15(f, coupes[i], coupes[i + 1])
    if (Number.isNaN(m.k)) return { valeur: NaN, erreur: NaN, ok: false }
    morceaux.push(m)
  }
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

const fmt = (v: number): string =>
  v === Infinity ? 'infinity' : v === -Infinity ? '-infinity' : String(Number(v.toPrecision(12)))

/** Raison rendue quand la divergence est établie (J5c). */
export const RAISON_DIVERGE = 'L\'intégrale diverge.'

type Verdict = 'converge' | 'diverge' | 'doute' | 'indefinie'

/**
 * Comportement de h(u) quand u → +∞ (h = f(a + u) ou f(b − u)) : on prend, décennie par décennie à partir de l'échelle s,
 * le maximum de |h| (M_k sur [s·10^k ; s·10^(k+1)]) et l'exposant apparent p = log10(M_k / M_(k+1)) sur les dernières
 * décennies (10^5 à 10^9 fois s). Signe constant : p > 1,1 partout → converge (comparaison à 1/u^p) ; p ≤ 1,01 partout →
 * diverge (comparaison à 1/u, ou f ne tend pas vers 0). Signe qui change (oscillations) : seule une décroissance en
 * 1/u^p avec p > 1,1 conclut (convergence absolue) ; sinon doute. |h| infini (dépassement) → diverge ; NaN → indéfinie.
 */
function queue(h: Fx, s: number): Verdict {
  const DEC = 9
  const N = 40
  const M: number[] = []
  let positifs = 0
  let negatifs = 0
  for (let k = 0; k < DEC; k++) {
    let m = 0
    for (let i = 0; i <= N; i++) {
      const u = s * 10 ** (k + i / N)
      const v = h(u)
      if (Number.isNaN(v)) return 'indefinie'
      if (!Number.isFinite(v)) return 'diverge'
      const av = Math.abs(v)
      if (av > m) m = av
      if (k >= 5) {
        if (v > 0) positifs++
        else if (v < 0) negatifs++
      }
    }
    M.push(m)
  }
  const p: number[] = []
  for (let k = 5; k + 1 < DEC; k++) {
    if (M[k + 1] === 0) p.push(Infinity)
    else if (M[k] === 0) return 'doute'
    else p.push(Math.log10(M[k] / M[k + 1]))
  }
  const min = Math.min(...p)
  const max = Math.max(...p)
  if (min > 1.1) return 'converge'
  const oscille = positifs > 0 && negatifs > 0
  if (!oscille && max <= 1.01) return 'diverge'
  return 'doute'
}

/**
 * ∫_s^∞ h(u) du par u = s·e^v puis v = t / (1 − t), t ∈ [0 ; 1[ (v2, verdict J5c M2) : une queue en 1/u^p devient
 * e^(−(p−1)v), sans singularité en t = 1 (1/x^1,5, x^(−4/3), 1/x^1,2 calculées). t = 1 ou u infini → 0.
 */
function versUnite(h: Fx, s: number): Fx {
  const controle = ZONE_QUEUE * s
  return (t) => {
    const w = 1 - t
    if (w <= 0) return 0
    const u = s * Math.exp(t / w)
    if (!Number.isFinite(u)) return 0
    const y = (h(u) * u) / (w * w)
    // v3 (M3) : au-delà de la zone jugée par `queue` (décroissance établie), une valeur non finie vient d'un
    // dépassement de capacité (x² e^(−x) : ∞·0, x²/(1+x⁴) : ∞/∞) ; la contribution vraie y est négligeable → 0.
    if (!Number.isFinite(y) && u > controle) return 0
    return y
  }
}

/** Fin de la zone échantillonnée par `queue` : s·10⁹. */
const ZONE_QUEUE = 1e9

/**
 * v3 (M4) : majorant de la masse perdue là où l'intégrande cesse d'être calculable (u = s·e^v vers ~1e308, ou plus tôt
 * si l'évaluation de h dépasse la capacité et rend 0 ou NaN, ex. x·ln²x). On cherche, en descendant depuis v ≈ 700 par
 * pas de 5, le dernier v où g(v) = u·h(u) est fini et non nul, et on rend |g|·v (≈ ∫_v^∞ g pour une queue en 1/v²,
 * majorant pour une queue plus rapide). Si g est nul partout au-delà de la zone de `queue` (u > 10⁹·s), la décroissance
 * est réelle (sous-dépassement) : 0. Si ce reste n'est pas négligeable devant 1e-7·|valeur| (ex. 1/(x ln²x)), le
 * résultat n'est pas sûr.
 */
function resteCoupe(h: Fx, s: number): number {
  const V = Math.min(700, 709 - Math.log(s) - 1)
  const vMin = Math.log(ZONE_QUEUE)
  if (!(V > vMin)) return Infinity
  for (let v = V; v > vMin; v -= 5) {
    const u = s * Math.exp(v)
    const g = u * h(u)
    if (Number.isFinite(g) && g !== 0) return Math.abs(g) * v
  }
  return 0
}

/** Intégrale impropre : a = −∞ et/ou b = +∞ (lo < hi). */
function integrerImpropre(F: Fx, arbre: Noeud | null, lo: number, hi: number, question: string): Integrale {
  const doute = (raison: string): Integrale => ({ ok: false, raison, questionWolfram: question })
  const indefinie: Integrale = doute('f n\'est pas définie sur tout l\'intervalle d\'intégration.')
  if (Number.isFinite(lo) && !Number.isFinite(F(lo))) return doute('f n\'est pas définie à une borne de l\'intervalle.')
  if (Number.isFinite(hi) && !Number.isFinite(F(hi))) return doute('f n\'est pas définie à une borne de l\'intervalle.')
  if (arbre) {
    try {
      const d = domaine(arbre, F)
      const [wlo, whi] = d.fenetre ?? [-Infinity, Infinity]
      // Fonctions trigonométriques : Df n'est établi que sur la fenêtre ; le reste est contrôlé par l'échantillonnage.
      const de = Math.max(lo, wlo)
      const a = Math.min(hi, whi)
      const couvre = d.intervalles.some(
        (i) => (i.de < de || (i.de === de && (i.deInclus || de === -Infinity))) && (i.a > a || (i.a === a && (i.aInclus || a === Infinity)))
      )
      if (!couvre) return indefinie
    } catch {
      // contrôle par l'échantillonnage seulement
    }
  }
  // Côtés infinis ramenés à des intégrales sur [0 ; +∞[
  const cotes: { h: Fx; s: number }[] = []
  if (hi === Infinity) {
    const base = Number.isFinite(lo) ? lo : 0
    cotes.push({ h: (u) => F(base + u), s: Math.max(1, Math.abs(base)) })
  }
  if (lo === -Infinity) {
    const base = Number.isFinite(hi) ? hi : 0
    cotes.push({ h: (u) => F(base - u), s: Math.max(1, Math.abs(base)) })
  }
  const verdicts = cotes.map((c) => queue(c.h, c.s))
  if (verdicts.includes('diverge')) return doute(RAISON_DIVERGE)
  if (verdicts.includes('indefinie')) return doute('Calcul local impossible loin de 0 (valeurs non définies ou trop grandes).')
  if (verdicts.includes('doute'))
    return doute('Convergence incertaine : le calcul local ne sait pas conclure (oscillations ou décroissance trop lente).')
  // Deux côtés : base 0 et s = 1 pour les deux, donc une seule fonction u ↦ f(u) + f(−u).
  const h: Fx = cotes.length === 2 ? (u) => cotes[0].h(u) + cotes[1].h(u) : cotes[0].h
  const s = cotes[0].s
  const insuffisante = doute('Précision insuffisante sur l\'intégrale impropre.')
  // ∫₀^s h (morceau fini) + ∫_s^∞ h (changement de variable). Un NaN ici n'est jamais « non définie » : le domaine a
  // déjà été contrôlé, c'est le calcul qui n'a pas abouti.
  const r1 = gaussKronrod(h, 0, s, 1e-10, 2000, DEPART)
  const r2 = gaussKronrod(versUnite(h, s), 0, 1, 1e-10, 2000, DEPART)
  const valeur = r1.valeur + r2.valeur
  const erreur = r1.erreur + r2.erreur
  if (!Number.isFinite(valeur) || !Number.isFinite(erreur)) return insuffisante
  if (!(r1.ok && r2.ok) && !(erreur <= 1e-7 * Math.max(1, Math.abs(valeur)))) return insuffisante
  if (!(resteCoupe(h, s) <= 1e-7 * Math.max(1e-300, Math.abs(valeur)))) return insuffisante
  return { ok: true, valeur, erreur }
}

export function integrerArbre(f: Expression, arbre: Noeud | null, a: number, b: number): Integrale {
  const question = `integrate ${f.texte} from x = ${fmt(a)} to ${fmt(b)}`
  if (Number.isNaN(a) || Number.isNaN(b) || typeof a !== 'number' || typeof b !== 'number')
    return { ok: false, raison: 'Les bornes doivent être des nombres.', questionWolfram: question }
  if (a === b) {
    if (!Number.isFinite(a)) return { ok: false, raison: 'Les deux bornes sont le même infini.', questionWolfram: question }
    return { ok: true, valeur: 0, erreur: 0 }
  }
  if (!Number.isFinite(a) || !Number.isFinite(b)) {
    try {
      const r = integrerImpropre(f.evaluer, arbre, Math.min(a, b), Math.max(a, b), question)
      return r.ok && a > b ? { ...r, valeur: -r.valeur } : r
    } catch {
      return { ok: false, raison: 'Le calcul local a échoué sur cette intégrale.', questionWolfram: question }
    }
  }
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
  const r = gaussKronrod(F, lo, hi, 1e-10, 2000, DEPART)
  if (Number.isNaN(r.valeur))
    return { ok: false, raison: 'f n\'est pas définie sur tout l\'intervalle [a ; b].', questionWolfram: question }
  if (!r.ok)
    return { ok: false, raison: 'Précision insuffisante (intégrale impropre ou trop oscillante).', questionWolfram: question }
  const valeur = a < b ? r.valeur : -r.valeur
  return { ok: true, valeur, erreur: r.erreur }
}
