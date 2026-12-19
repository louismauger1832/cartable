import type { Comparaison, Echec, Expression, Intersection, Relation } from './contrat'
import type { Fx } from './compilation'
import { dans, domaine, domaineTex, versContrat, type IntervalleNum } from './domaine'
import { arbreDe } from './expression'
import { contientTrigo, moins, paren, type Noeud } from './noeuds'
import { fractionDe, normaliserFraction } from './polynome'
import { FENETRE_TRIGO, grilleBalayage, zerosArbre, type Fenetre } from './racines'

/**
 * Équations et inéquations entre fonctions (ajout J5a). Tout se ramène à la différence D = f − g :
 * - domaine commun = Df ∩ Dg (conditions d'existence de l'arbre f − g, mêmes règles que l'étude) ;
 * - égalités = zéros de D (mêmes méthodes que les racines : exact si possible, sinon Brent, `\approx` en tête) ;
 * - inéquation = signe de D entre ses zéros et les bords / valeurs interdites du domaine commun.
 * Plus de deux membres (J5c : autant qu'on veut) : seulement '=', points communs = zéros de f₀ − fⱼ (premier membre
 * non identique à f₀) où tous les autres membres valent aussi f₀(x) (tolérance relative).
 * Ne lève jamais d'exception : tout imprévu devient `certain: false` + un échec 'equation' avec question Wolfram.
 */

const SYMBOLE: Record<Relation, string> = { '=': '=', '<': '<', '<=': '<=', '>': '>', '>=': '>=' }

const proche = (a: number, b: number): boolean => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b))

function nettoyer(v: number): number {
  const r = Math.round(v)
  return Math.abs(v - r) <= 1e-10 * Math.max(1, Math.abs(v)) ? (r === 0 ? 0 : r) : v
}

/** D = a − b, NaN si l'un des deux n'est pas défini. */
const difference =
  (a: Fx, b: Fx): Fx =>
  (x) =>
    a(x) - b(x)

/** Intersection de Df avec la fenêtre trigonométrique (bornes de fenêtre fermées). */
function couper(I: IntervalleNum[], [lo, hi]: [number, number]): IntervalleNum[] {
  const res: IntervalleNum[] = []
  for (const i of I) {
    if (i.a < lo || i.de > hi) continue
    const c = { ...i }
    if (c.de < lo) Object.assign(c, { de: lo, deInclus: true, deTex: '-2\\pi' })
    if (c.a > hi) Object.assign(c, { a: hi, aInclus: true, aTex: '2\\pi' })
    if (c.de === c.a && !(c.deInclus && c.aInclus)) continue
    res.push(c)
  }
  return res
}

/** Vrai si D est identiquement nulle (fraction nulle, ou numériquement nulle partout où elle est définie). */
function identiquementNulle(dArbre: Noeud, D: Fx, fenetre: Fenetre): { nulle: boolean; sure: boolean } {
  const fr = fractionDe(dArbre)
  if (fr) {
    const n = normaliserFraction(fr).num
    return { nulle: n.every((c) => c === 0), sure: true }
  }
  const g = grilleBalayage(fenetre)
  let vus = 0
  for (let k = 0; k < g.length; k += 7) {
    const v = D(g[k])
    if (Number.isNaN(v) || !Number.isFinite(v)) continue
    vus++
    if (Math.abs(v) > 1e-12) return { nulle: false, sure: true }
  }
  return { nulle: vus > 0, sure: false }
}

const vide = (relation: Relation, raison: string, question: string): Comparaison => ({
  relation,
  egalites: { points: [], complet: false },
  intervalles: [],
  tex: 'S = ?',
  certain: false,
  echecs: [{ point: 'equation', raison, questionWolfram: question }]
})

/** Ensemble en LaTeX : ∅, ℝ, ℝ \ {…}, réunion d'intervalles. */
function ensembleTex(I: IntervalleNum[]): string {
  const t = domaineTex(I)
  return t === '\\varnothing' ? '\\emptyset' : t
}

export function comparer(membres: Expression[], relation: Relation): Comparaison {
  let question = 'solve ? for x'
  try {
    const liste = Array.isArray(membres) ? membres : []
    const textes = liste.map((m) => m?.texte ?? '?')
    question =
      liste.length >= 3
        ? `solve ${textes
            .slice(1)
            .map((t, i) => `${textes[i]} = ${t}`)
            .join(' and ')} for x`
        : `solve ${textes[0] ?? '?'} ${SYMBOLE[relation] ?? relation} ${textes[1] ?? '?'} for x`
    return comparerSansGarde(liste, relation, question)
  } catch {
    return vide(relation, 'Le calcul local a échoué sur cette équation.', question)
  }
}

function comparerSansGarde(membres: Expression[], relation: Relation, question: string): Comparaison {
  if (membres.length < 2) return vide(relation, 'Il faut au moins deux fonctions à comparer.', question)
  if (membres.length > 2 && relation !== '=')
    return vide(relation, 'Une inéquation compare exactement deux fonctions : avec plus de deux, seule l\'égalité a un sens.', question)
  const arbres = membres.map((m) => arbreDe(m))
  if (arbres.some((a) => a === null))
    return vide(relation, 'Une des expressions n\'est pas reconnue par le moteur local.', question)
  const noeuds = arbres as Noeud[]
  const fxs = membres.map((m) => m.evaluer)
  const [A, B] = noeuds
  const [f, g] = fxs

  const echecs: Echec[] = []
  const echec = (raison: string): void => {
    if (!echecs.some((e) => e.raison === raison)) echecs.push({ point: 'equation', raison, questionWolfram: question })
  }

  // Paire dont on cherche les zéros : f₀ − f₁, ou f₀ − fⱼ (premier membre non identique à f₀) s'il y en a plus de deux.
  let dArbre = moins(paren(A), paren(B))
  let D = difference(f, g)
  // Domaine commun de tous les membres : l'arbre f₀ − f₁ − f₂ − … porte toutes les conditions d'existence.
  let tousArbre = dArbre
  for (let k = 2; k < noeuds.length; k++) tousArbre = moins(tousArbre, paren(noeuds[k]))
  const tous: Fx =
    fxs.length === 2
      ? D
      : (x) => {
          let s = fxs[0](x)
          for (let k = 1; k < fxs.length; k++) s -= fxs[k](x)
          return s
        }
  const trigo = contientTrigo(tousArbre)
  const fenetre: Fenetre = trigo ? FENETRE_TRIGO : null
  const dom = domaine(tousArbre, tous)
  let certain = dom.certain
  if (!dom.certain) echec(`Domaine commun incertain : ${dom.doute ?? 'contrôle incomplet'}.`)
  const I = fenetre ? couper(dom.intervalles, fenetre) : dom.intervalles
  if (trigo) {
    certain = false
    echec('Fonction trigonométrique : solutions cherchées seulement sur [-2π ; 2π].')
  }

  // Même forme normalisée : identiques à coup sûr (ex. ln x = ln x), sans passer par le numérique.
  const memeTexte = (a: Expression, b: Expression): boolean => a.texte.replace(/\s+/g, '') === b.texte.replace(/\s+/g, '')
  const nulleSi = (a: Expression, b: Expression, n: Noeud, d: Fx): { nulle: boolean; sure: boolean } =>
    memeTexte(a, b) ? { nulle: true, sure: true } : identiquementNulle(n, d, fenetre)
  let ident = nulleSi(membres[0], membres[1], dArbre, D)
  // f₀ ≡ fⱼ : on passe au membre suivant (la paire retenue est la première non identique).
  let j = 1
  while (ident.nulle && j + 1 < membres.length) {
    j++
    if (!ident.sure) certain = false
    dArbre = moins(paren(A), paren(noeuds[j]))
    D = difference(f, fxs[j])
    ident = nulleSi(membres[0], membres[j], dArbre, D)
  }
  if (!ident.sure) {
    certain = false
    echec('Les membres semblent égaux partout, mais seulement d\'après le calcul numérique.')
  }

  // Membres identiques sur le domaine commun
  if (ident.nulle) {
    const toutDf = relation === '=' || relation === '<=' || relation === '>='
    const intervalles = toutDf ? I : []
    return {
      relation,
      egalites: { points: [], complet: false },
      intervalles: versContrat(intervalles),
      tex: `S = ${toutDf ? (fenetre ? ensembleTex(I) : dom.tex) : '\\emptyset'}`,
      certain,
      echecs
    }
  }

  // Égalités : zéros de D dans le domaine commun
  const z = zerosArbre(dArbre, fenetre)
  if (z.doute) {
    certain = false
    echec('Recherche numérique : il peut manquer des solutions.')
  }
  const points: Intersection[] = []
  const texParX: { x: number; tex: string }[] = []
  z.valeurs.forEach((x, i) => {
    if (!dans(I, x)) return
    const yf = f(x)
    const yg = fxs[j](x)
    if (!Number.isFinite(yf) || !Number.isFinite(yg)) return
    // Les autres membres doivent valoir aussi f₀(x) ; valeur approchée : tolérance relative plus large
    // (x n'est connu qu'à ~1e-12 près).
    const tol = z.tex[i].startsWith('\\approx') ? 1e-7 : 1e-9
    for (let k = 1; k < fxs.length; k++) {
      if (k === j) continue
      const yk = fxs[k](x)
      if (!Number.isFinite(yk) || Math.abs(yk - yf) > tol * Math.max(1, Math.abs(yf), Math.abs(yk))) return
    }
    points.push({ x, xTex: z.tex[i], y: nettoyer(yf) })
    texParX.push({ x, tex: z.tex[i] })
  })
  // Zéros numériques reconnus exactement (ex. √x = 2 → 4) : certains ; seule une valeur approchée retenue rend incertain.
  if (points.some((p) => p.xTex.startsWith('\\approx'))) {
    certain = false
    echec('Solutions trouvées numériquement (valeurs approchées).')
  }
  const complet = !trigo && !z.doute

  if (relation === '=') {
    const tex = points.length === 0 ? 'S = \\emptyset' : `S = \\left\\{${points.map((p) => p.xTex).join(' ; ')}\\right\\}`
    return { relation, egalites: { points, complet }, intervalles: [], tex, certain, echecs }
  }

  // Inéquation : signe de D par régions
  const vrai = (v: number): boolean =>
    relation === '<' ? v < 0 : relation === '<=' ? v <= 0 : relation === '>' ? v > 0 : v >= 0
  const res: IntervalleNum[] = []
  const pousser = (de: number, a: number, deInclus: boolean, aInclus: boolean, deTex: string, aTex: string): void => {
    const der = res[res.length - 1]
    if (der && der.a === de && (der.aInclus || deInclus)) {
      der.a = a
      der.aInclus = aInclus
      der.aTex = aTex
    } else res.push({ de, a, deInclus, aInclus, deTex, aTex })
  }
  const zeroEn = (x: number): string | null => texParX.find((p) => proche(p.x, x))?.tex ?? null
  // D en une borne : 0 si c'est une égalité, ou si |D| est au niveau du bruit d'arrondi (ex. sin(±2π) ≈ 2e-16).
  const valeurBorne = (x: number): number => {
    if (zeroEn(x) !== null) return 0
    const v = D(x)
    const echelle = Math.max(1, Math.abs(f(x)), Math.abs(g(x)))
    return Math.abs(v) <= 1e-12 * echelle ? 0 : v
  }
  let incoherent = false
  for (const iv of I) {
    const interieurs = texParX.filter((p) => p.x > iv.de && p.x < iv.a)
    const bornes = [iv.de, ...interieurs.map((p) => p.x), iv.a]
    const texs = [iv.deTex, ...interieurs.map((p) => p.tex), iv.aTex]
    for (let k = 0; k + 1 < bornes.length; k++) {
      const a = bornes[k]
      const b = bornes[k + 1]
      // point a : borne gauche fermée de Df, ou égalité intérieure
      const aDansDf = k > 0 || iv.deInclus
      if (aDansDf && Number.isFinite(a)) {
        const v = valeurBorne(a)
        if (!Number.isNaN(v) && vrai(v)) pousser(a, a, true, true, texs[k], texs[k])
      }
      // région ouverte ]a ; b[ : signe en trois points
      const tests = pointsTest(a, b)
      let oui = 0
      let non = 0
      for (const x of tests) {
        const v = D(x)
        if (Number.isNaN(v)) continue
        if (v === 0) incoherent = true
        if (vrai(v)) oui++
        else non++
      }
      if (oui && non) incoherent = true
      if (oui > non) pousser(a, b, false, false, texs[k], texs[k + 1])
    }
    if (iv.aInclus && Number.isFinite(iv.a)) {
      const v = valeurBorne(iv.a)
      if (!Number.isNaN(v) && vrai(v)) pousser(iv.a, iv.a, true, true, iv.aTex, iv.aTex)
    }
  }
  if (incoherent) {
    certain = false
    echec('Le signe de la différence n\'est pas net entre deux solutions (égalité sur tout un intervalle ?).')
  }
  return {
    relation,
    egalites: { points, complet },
    intervalles: versContrat(res),
    tex: `S = ${ensembleTex(res)}`,
    certain,
    echecs
  }
}

function pointsTest(a: number, b: number): number[] {
  if (Number.isFinite(a) && Number.isFinite(b)) return [0.25, 0.5, 0.75].map((t) => a + (b - a) * t)
  if (Number.isFinite(a)) return [1, 10, 1000].map((t) => a + t * Math.max(1, Math.abs(a)))
  if (Number.isFinite(b)) return [1, 10, 1000].map((t) => b - t * Math.max(1, Math.abs(b)))
  return [-10, 0.5, 10]
}
