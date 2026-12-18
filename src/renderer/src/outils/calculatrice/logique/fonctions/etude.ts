import type { Echec, Etude, Expression, NoeudVariation, Point, Troncon, Valeur } from './contrat'
import type { Fx } from './compilation'
import { deriver } from './derivation'
import { conditions, dans, domaine, resoudre, versContrat, type IntervalleNum } from './domaine'
import { approxTex } from './ecriture'
import { expressionDe } from './expression'
import { limite, questionLimite, type ContexteLimite, type Cote, type Limite } from './limites'
import { contientTrigo, contientX, type Noeud } from './noeuds'
import { reconnaitre } from './numerique'
import { degre, fractionDe, normaliserFraction, type Fraction } from './polynome'
import { FENETRE_TRIGO, facteurs, zerosArbre, type Fenetre } from './racines'

/**
 * Étude complète d'une fonction : Df, f', racines, limites, tableau de variations. Tout ce qui n'est pas établi
 * avec certitude finit dans `echecs` avec une question anglaise pour Wolfram|Alpha.
 *
 * Conventions du tableau (à connaître côté interface) :
 * - fonction trigonométrique : tableau et racines restreints à la fenêtre [-2π ; 2π] ; ses bornes sont des nœuds
 *   ordinaires (interdit = false, côté extérieur 'aucune') ;
 * - Df en plusieurs morceaux séparés (ex. √(x²−1)) : le tronçon du trou porte `horsDf: true` (signe '0', sens
 *   'constante', sans signification) ; f constante sur un tronçon : signe '0', sens 'constante' ;
 * - borne finie exclue de Df (valeur interdite ou bord ouvert comme 0 pour ln) : interdit = true.
 */

const PI2 = '2\\pi'

const signe = (v: number): number => (v > 0 ? 1 : v < 0 ? -1 : 0)

function nettoyerValeur(v: number): Valeur {
  if (Number.isNaN(v)) return 'inconnue'
  if (v === Infinity) return '+inf'
  if (v === -Infinity) return '-inf'
  const r = Math.round(v)
  if (Math.abs(v - r) <= 1e-10 * Math.max(1, Math.abs(v))) return r === 0 ? 0 : r
  return v
}

const enNombre = (v: Valeur): number | null =>
  typeof v === 'number' ? v : v === '+inf' ? Infinity : v === '-inf' ? -Infinity : null

function echecsVides(f: Expression, raison: string): Etude {
  const t = f.texte
  const pts: [Point, string][] = [
    ['definition', `domain of ${t}`],
    ['derivee', `derivative of ${t}`],
    ['racines', `solve ${t} = 0`],
    ['variations', `monotonicity of ${t}`]
  ]
  return {
    definition: { intervalles: [], tex: '?', certain: false },
    derivee: null,
    racines: { valeurs: [], tex: [], complet: false },
    variations: { noeuds: [], troncons: [] },
    echecs: pts.map(([point, questionWolfram]) => ({ point, raison, questionWolfram }))
  }
}

/** Intersection de Df avec la fenêtre (bornes de fenêtre fermées). */
function couper(I: IntervalleNum[], [lo, hi]: [number, number]): IntervalleNum[] {
  const res: IntervalleNum[] = []
  const tlo = `-${PI2}`
  const thi = PI2
  for (const i of I) {
    if (i.a < lo || i.de > hi) continue
    const c = { ...i }
    if (c.de < lo) {
      c.de = lo
      c.deInclus = true
      c.deTex = tlo
    }
    if (c.a > hi) {
      c.a = hi
      c.aInclus = true
      c.aTex = thi
    }
    if (c.de === c.a && !(c.deInclus && c.aInclus)) continue
    res.push(c)
  }
  return res
}

interface Candidat {
  x: number
  tex: string
}

export function etudierArbre(f: Expression, arbre: Noeud | null): Etude {
  if (!arbre) return echecsVides(f, 'Expression non reconnue par le moteur local.')
  const texte = f.texte
  const echecs: Echec[] = []
  const echec = (point: Point, raison: string, questionWolfram: string): void => {
    if (!echecs.some((e) => e.point === point && e.questionWolfram === questionWolfram))
      echecs.push({ point, raison, questionWolfram })
  }
  const F = f.evaluer
  const trigo = contientTrigo(arbre)
  const fenetre: Fenetre = trigo ? FENETRE_TRIGO : null

  // 1. Ensemble de définition
  const dom = domaine(arbre, F)
  if (!dom.certain)
    echec('definition', `Ensemble de définition incertain : ${dom.doute ?? 'contrôle incomplet'}.`, `domain of ${texte}`)
  const definition = { intervalles: versContrat(dom.intervalles), tex: dom.tex, certain: dom.certain }

  // 2. Dérivée
  const dArbre = deriver(arbre)
  let derivee: Expression | null = null
  let FD: Fx
  if (dArbre) {
    try {
      derivee = expressionDe(dArbre)
    } catch {
      derivee = null
    }
  }
  if (derivee) FD = derivee.evaluer
  else {
    echec('derivee', 'Je n\'ai pas su calculer la dérivée exacte.', `derivative of ${texte}`)
    echec(
      'variations',
      'Sans dérivée exacte, les extremums n\'ont pas été cherchés : le tableau peut en manquer.',
      `monotonicity of ${texte}`
    )
    FD = (x: number): number => {
      const h = 1e-6 * Math.max(1, Math.abs(x))
      return (F(x + h) - F(x - h)) / (2 * h)
    }
  }

  // Intervalles de l'étude (tableau, racines)
  const I = fenetre ? couper(dom.intervalles, fenetre) : dom.intervalles
  const borneFenetre = (x: number): boolean => fenetre !== null && (x === fenetre[0] || x === fenetre[1])

  // 3. Racines
  const fr = fractionDe(arbre)
  // f constante (5, mais aussi x − x ou x/x) : valeur c, sinon null
  const c = !contientX(arbre) ? F(0) : fr ? valeurConstanteFraction(normaliserFraction(fr)) : null
  const racines = { valeurs: [] as number[], tex: [] as string[], complet: true }
  if (c !== null) {
    if (c === 0) {
      racines.complet = false
      echec('racines', 'f est la fonction nulle : tout réel de Df est racine.', `solve ${texte} = 0`)
    }
  } else if (facteurs(arbre) === null) {
    racines.complet = false
    echec('racines', 'f semble nulle partout.', `solve ${texte} = 0`)
  } else {
    const z = zerosArbre(arbre, fenetre)
    z.valeurs.forEach((v, i) => {
      if (!dans(I, v)) return
      const y = F(v)
      if (!Number.isFinite(y)) return
      racines.valeurs.push(v)
      racines.tex.push(z.tex[i])
    })
    if (trigo) {
      racines.complet = false
      echec(
        'racines',
        'Fonction trigonométrique : racines cherchées seulement sur [-2π ; 2π].',
        `solve ${texte} = 0`
      )
    } else if (z.doute || (z.numerique && !dom.certain)) {
      racines.complet = false
      echec('racines', 'Recherche numérique des racines : il peut en manquer.', `solve ${texte} = 0`)
    }
  }

  // 4. Variations
  const ctx: ContexteLimite = { f: F, fraction: fr ? normaliserFraction(fr) : null, trigo }
  const lim = (a: number, cote: Cote): Valeur => {
    const l: Limite = limite(ctx, a, cote)
    if (!l.sure)
      echec(
        'limites',
        `Je n'ai pas su établir la limite en ${a === Infinity ? '+∞' : a === -Infinity ? '−∞' : String(a).replace('.', ',')}${Number.isFinite(a) ? (cote === 'droite' ? ' à droite' : ' à gauche') : ''}.`,
        questionLimite(texte, a, cote)
      )
    return l.valeur
  }

  // points critiques intérieurs : zéros de f' et points où f' n'existe pas
  const crit: Candidat[] = []
  if (dArbre && contientX(dArbre)) {
    try {
      const zd = zerosArbre(dArbre, fenetre)
      zd.valeurs.forEach((v, i) => crit.push({ x: v, tex: zd.tex[i] }))
      if (zd.doute && !trigo)
        echec('variations', 'Les zéros de la dérivée ont été cherchés numériquement : il peut en manquer.', `monotonicity of ${texte}`)
      const dd = resoudre(conditions(dArbre), fenetre)
      for (const i of dd.intervalles)
        for (const [b, t] of [
          [i.de, i.deTex],
          [i.a, i.aTex]
        ] as [number, string][])
          if (Number.isFinite(b) && !dans(dd.intervalles, b) && !borneFenetre(b)) crit.push({ x: b, tex: t })
    } catch {
      echec('variations', 'Les points critiques n\'ont pas pu être cherchés.', `monotonicity of ${texte}`)
    }
  }

  const noeuds: NoeudVariation[] = []
  const troncons: Troncon[] = []
  const valeurF = (x: number): Valeur => nettoyerValeur(F(x))
  const xTexDe = (x: number, t?: string): string => {
    if (x === -Infinity) return '-\\infty'
    if (x === Infinity) return '+\\infty'
    if (t) return t
    return reconnaitre(x) ?? approxTex(x)
  }
  const abscisse = (x: number): NoeudVariation['x'] => (x === -Infinity ? '-inf' : x === Infinity ? '+inf' : x)

  for (let k = 0; k < I.length; k++) {
    const iv = I[k]
    const prec = I[k - 1]
    const partage = prec && prec.a === iv.de && !prec.aInclus && !iv.deInclus
    // nœud gauche
    if (partage) {
      const n = noeuds[noeuds.length - 1]
      n.droite = lim(iv.de, 'droite')
    } else {
      const x = iv.de
      if (x === -Infinity)
        noeuds.push({ x: '-inf', xTex: '-\\infty', interdit: false, gauche: 'aucune', droite: lim(-Infinity, 'droite'), valeur: 'aucune' })
      else if (iv.deInclus) {
        const v = valeurF(x)
        noeuds.push({ x, xTex: xTexDe(x, iv.deTex), interdit: false, gauche: 'aucune', droite: v, valeur: v })
      } else
        noeuds.push({ x, xTex: xTexDe(x, iv.deTex), interdit: true, gauche: 'aucune', droite: lim(x, 'droite'), valeur: 'aucune' })
      if (k > 0) {
        // morceau précédent séparé : tronçon de remplissage hors Df
        troncons.push({ signe: '0', sens: 'constante', horsDf: true })
      }
    }
    // nœuds intérieurs
    const interieurs = crit
      .filter((c) => c.x > iv.de && c.x < iv.a && Number.isFinite(F(c.x)))
      .sort((a, b) => a.x - b.x)
      .filter((c, i, t) => i === 0 || Math.abs(c.x - t[i - 1].x) > 1e-9 * Math.max(1, Math.abs(c.x)))
    let gaucheX = iv.de
    for (const c of interieurs) {
      troncons.push(troncon(FD, gaucheX, c.x, echec, texte))
      const v = valeurF(c.x)
      noeuds.push({ x: c.x, xTex: xTexDe(c.x, c.tex), interdit: false, gauche: v, droite: v, valeur: v })
      gaucheX = c.x
    }
    if (iv.de === iv.a) continue // point isolé
    troncons.push(troncon(FD, gaucheX, iv.a, echec, texte))
    // nœud droit
    const suiv = I[k + 1]
    const x = iv.a
    const partageD = suiv && suiv.de === x && !iv.aInclus && !suiv.deInclus
    if (x === Infinity)
      noeuds.push({ x: '+inf', xTex: '+\\infty', interdit: false, gauche: lim(Infinity, 'gauche'), droite: 'aucune', valeur: 'aucune' })
    else if (iv.aInclus) {
      const v = valeurF(x)
      noeuds.push({ x, xTex: xTexDe(x, iv.aTex), interdit: false, gauche: v, droite: 'aucune', valeur: v })
    } else
      noeuds.push({
        x,
        xTex: xTexDe(x, iv.aTex),
        interdit: true,
        gauche: lim(x, 'gauche'),
        droite: partageD ? 'inconnue' : 'aucune',
        valeur: 'aucune'
      })
  }
  // Abscisses ±Infinity → '-inf' / '+inf'
  for (const n of noeuds) {
    n.x = abscisse(typeof n.x === 'number' ? n.x : n.x === '-inf' ? -Infinity : Infinity)
  }
  if (troncons.length !== Math.max(0, noeuds.length - 1)) {
    // garde-fou : ne devrait pas arriver
    echec('variations', 'Tableau de variations incohérent.', `monotonicity of ${texte}`)
    while (troncons.length > Math.max(0, noeuds.length - 1)) troncons.pop()
    while (troncons.length < noeuds.length - 1) troncons.push({ signe: '+', sens: 'monte' })
  }
  // Cohérence sens / valeurs
  for (let i = 0; i < troncons.length; i++) {
    const A = noeuds[i]
    const B = noeuds[i + 1]
    if (troncons[i].horsDf || (A.droite === 'aucune' && B.gauche === 'aucune')) continue
    const va = enNombre(A.droite)
    const vb = enNombre(B.gauche)
    if (va === null || vb === null) continue
    if (va === vb && Number.isFinite(va)) continue
    const tol = 1e-9 * Math.max(1, Math.abs(vb))
    const sensT = troncons[i].sens
    const ok = sensT === 'monte' ? va <= vb + tol : sensT === 'descend' ? va >= vb - tol : Math.abs(va - vb) <= tol
    if (!ok) {
      echec('variations', 'Le sens de variation ne concorde pas avec les valeurs calculées.', `monotonicity of ${texte}`)
      break
    }
  }
  if (trigo)
    echec('variations', 'Fonction trigonométrique : tableau établi seulement sur [-2π ; 2π].', `monotonicity of ${texte}`)

  return { definition, derivee, racines, variations: { noeuds, troncons }, echecs }
}

/** Signe de f' entre a et b (points de test intérieurs, majorité). */
function troncon(
  FD: Fx,
  a: number,
  b: number,
  echec: (p: Point, r: string, q: string) => void,
  texte: string
): Troncon {
  let tests: number[]
  if (Number.isFinite(a) && Number.isFinite(b)) tests = [0.25, 0.5, 0.75].map((t) => a + (b - a) * t)
  else if (Number.isFinite(a)) tests = [1, 10, 1000].map((t) => a + t * Math.max(1, Math.abs(a)))
  else if (Number.isFinite(b)) tests = [1, 10, 1000].map((t) => b - t * Math.max(1, Math.abs(b)))
  else tests = [-10, 0.5, 10]
  let plus = 0
  let moins = 0
  for (const x of tests) {
    const s = signe(FD(x))
    if (s > 0) plus++
    else if (s < 0) moins++
  }
  if (plus && moins)
    echec('variations', 'Le signe de la dérivée change là où je n\'ai pas trouvé de zéro.', `monotonicity of ${texte}`)
  if (plus === 0 && moins === 0) return { signe: '0', sens: 'constante' }
  return moins > plus ? { signe: '-', sens: 'descend' } : { signe: '+', sens: 'monte' }
}

/** Valeur c si la fraction P/Q vaut la constante c (P = c·Q), sinon null. */
function valeurConstanteFraction(fr: Fraction): number | null {
  const P = fr.num
  const Q = fr.den
  if (degre(P) === -Infinity) return 0
  if (degre(P) !== degre(Q)) return null
  const k = P[P.length - 1] / Q[Q.length - 1]
  const echelle = Math.max(...P.map(Math.abs), 1e-300)
  for (let i = 0; i < Math.max(P.length, Q.length); i++)
    if (Math.abs((P[i] ?? 0) - k * (Q[i] ?? 0)) > 1e-12 * echelle) return null
  const r = Math.round(k)
  return Math.abs(k - r) <= 1e-12 * Math.max(1, Math.abs(k)) ? r : k
}