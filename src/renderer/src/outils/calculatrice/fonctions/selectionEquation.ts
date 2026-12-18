/**
 * Logique pure de l'équation / inéquation entre fonctions (ajout J5a) : sélecteur (membres, relation), écriture de
 * l'équation, messages sur les membres manquants, points d'intersection en LaTeX, bandes des intervalles solutions
 * sur l'axe des x. Ne dépend que des types du contrat ; testée avec vitest.
 */
import type { Abscisse, Comparaison, Expression, Intersection, Intervalle, Relation } from '../logique/fonctions/contrat'
import { formaterNombre, texNombre } from './affichage'
import { versEcranX, type Vue } from './vue'

/** Membres comparés, par rang dans f, g, h. */
export type Membres = 'fg' | 'fh' | 'gh' | 'fgh'

export const OPTIONS_MEMBRES: ReadonlyArray<{ id: Membres; rangs: number[] }> = [
  { id: 'fg', rangs: [0, 1] },
  { id: 'fh', rangs: [0, 2] },
  { id: 'gh', rangs: [1, 2] },
  { id: 'fgh', rangs: [0, 1, 2] }
]

export const RELATIONS: ReadonlyArray<Relation> = ['=', '<', '<=', '>', '>=']

const SYMBOLES: Record<Relation, string> = { '=': '=', '<': '<', '<=': '≤', '>': '>', '>=': '≥' }
const SYMBOLES_TEX: Record<Relation, string> = { '=': '=', '<': '<', '<=': '\\leq', '>': '>', '>=': '\\geq' }

export const symbole = (r: Relation): string => SYMBOLES[r]

/**
 * Sélection courante (v3, demande de Louis) : f, g, h allumées ou non (boutons à bascule) et relation. Rien par défaut.
 */
export interface Selection {
  allumees: readonly [boolean, boolean, boolean]
  relation: Relation | null
}

export const SELECTION_VIDE: Selection = { allumees: [false, false, false], relation: null }

export const rangsDe = (m: Membres): number[] => OPTIONS_MEMBRES.find((o) => o.id === m)?.rangs ?? []

/** Membres comparés : les fonctions allumées dans l'ordre f, g, h ; null s'il y en a moins de deux. */
export function membresDe(s: Selection): Membres | null {
  const rangs = s.allumees.flatMap((a, i) => (a ? [i] : []))
  return OPTIONS_MEMBRES.find((o) => o.rangs.join() === rangs.join())?.id ?? null
}

/** Une relation est permise : toutes pour deux membres (ou moins), seulement « = » pour trois. */
export function relationPermise(m: Membres | null, r: Relation): boolean {
  return m !== 'fgh' || r === '='
}

/** Allume ou éteint la fonction de rang i ; une inéquation devient « = » quand les trois sont allumées. */
export function basculer(s: Selection, i: number): Selection {
  const allumees = s.allumees.map((a, j) => (j === i ? !a : a)) as unknown as Selection['allumees']
  const suivante: Selection = { allumees, relation: s.relation }
  return s.relation && !relationPermise(membresDe(suivante), s.relation) ? { allumees, relation: '=' } : suivante
}

/** Choix de la relation (un second clic la retire) ; refusé si elle n'est pas permise pour les fonctions allumées. */
export function choisirRelation(s: Selection, r: Relation): Selection {
  if (s.relation === r) return { ...s, relation: null }
  return relationPermise(membresDe(s), r) ? { ...s, relation: r } : s
}

/** Quelque chose est choisi (pour afficher ✕). */
export const selectionActive = (s: Selection): boolean => s.relation !== null || s.allumees.some(Boolean)

/**
 * Aide courte sous le sélecteur : moins de deux fonctions allumées alors qu'on a commencé à choisir, ou relation
 * manquante ; null sinon (rien de choisi, ou équation complète).
 */
export function aideSelecteur(s: Selection): string | null {
  if (!selectionActive(s)) return null
  if (!membresDe(s)) return 'Choisis deux fonctions (ou trois pour f = g = h).'
  if (!s.relation) return 'Choisis =, <, ≤, > ou ≥.'
  return null
}

/** Libellé d'un choix de membres, ex. « f et g », « f, g et h ». */
export function libelleMembres(m: Membres, noms: readonly string[]): string {
  const r = rangsDe(m).map((i) => noms[i])
  return r.length === 3 ? `${r[0]}, ${r[1]} et ${r[2]}` : `${r[0]} et ${r[1]}`
}

/** L'équation en LaTeX, ex. « f(x) \leq g(x) », « f(x) = g(x) = h(x) ». */
export function texEquation(m: Membres, r: Relation, noms: readonly string[]): string {
  return rangsDe(m)
    .map((i) => `${noms[i]}(x)`)
    .join(` ${SYMBOLES_TEX[r]} `)
}

/** État d'un membre vu par le sélecteur. */
export type EtatMembre = 'ok' | 'vide' | 'erreur'

/** Message clair si un membre manque ou est illisible ; null si tous sont prêts. */
export function messageMembres(m: Membres, etats: readonly EtatMembre[], noms: readonly string[]): string | null {
  const rangs = rangsDe(m)
  const vides = rangs.filter((i) => etats[i] === 'vide').map((i) => noms[i])
  const fausses = rangs.filter((i) => etats[i] === 'erreur').map((i) => noms[i])
  const liste = (l: string[]): string => (l.length === 1 ? l[0] : `${l.slice(0, -1).join(', ')} et ${l[l.length - 1]}`)
  if (vides.length > 0) return `Saisis ${liste(vides)} pour résoudre ${libelleMembres(m, noms)}.`
  if (fausses.length > 0) return `${liste(fausses)} ${fausses.length > 1 ? 'sont illisibles' : 'est illisible'} : corrige la saisie.`
  return null
}

// ---------- Calcul protégé ----------

/** Résultat de l'équation vu par le panneau. */
export type ResultatEquation =
  | { etat: 'incomplet' }
  | { etat: 'membres'; message: string }
  | { etat: 'ok'; c: Comparaison }
  | { etat: 'panne'; message: string }

/** Équation choisie, prête à calculer : membres, relation, expressions des membres (null : absent ou illisible). */
export interface CibleEquation {
  membres: Membres
  relation: Relation
  fs: ReadonlyArray<Expression | null>
  message: string | null
}

/**
 * Équation à calculer d'après la sélection et les saisies : null tant qu'il n'y a pas deux fonctions allumées (ou
 * trois) et une relation permise ; sinon les expressions des membres (dans l'ordre) et le message s'il en manque un ou s'il est illisible.
 */
export function cibleEquation(
  s: Selection,
  etats: readonly EtatMembre[],
  expressions: ReadonlyArray<Expression | null>,
  noms: readonly string[]
): CibleEquation | null {
  const membres = membresDe(s)
  if (!membres || !s.relation || !relationPermise(membres, s.relation)) return null
  return {
    membres,
    relation: s.relation,
    fs: rangsDe(membres).map((i) => expressions[i] ?? null),
    message: messageMembres(membres, etats, noms)
  }
}

/**
 * Appel protégé du moteur (`comparer` peut encore lever pendant qu'il s'écrit) : toujours un résultat affichable.
 * `comparer` est passé en paramètre pour être testé sans le moteur.
 */
export function resoudre(
  c: CibleEquation,
  comparer: (membres: Expression[], relation: Relation) => Comparaison,
  messageErreur: (e: unknown) => string
): ResultatEquation {
  if (c.message !== null) return { etat: 'membres', message: c.message }
  const fs = c.fs.filter((f): f is Expression => f !== null)
  if (fs.length !== c.fs.length || fs.length < 2) return { etat: 'membres', message: 'Saisis les fonctions à comparer.' }
  try {
    const r = comparer(fs, c.relation)
    if (!r || typeof r.tex !== 'string' || !r.egalites || !Array.isArray(r.intervalles)) return { etat: 'panne', message: 'Le moteur n’a pas rendu de résultat.' }
    return { etat: 'ok', c: r }
  } catch (e) {
    return { etat: 'panne', message: messageErreur(e) }
  }
}

/**
 * Texte quand le moteur ne rend aucun point. Liste incomplète sans aucun échec : les membres sont identiques sur le
 * domaine commun (ex. 2x et x + x) ; S reste celui du moteur (ℝ pour =, ≤, ≥ ; ∅ pour <, >).
 */
export function texteSansPoint(c: Comparaison): string {
  if (c.egalites.complet) return 'Aucun : les courbes ne se coupent pas.'
  if (c.echecs.length === 0) return 'Les deux membres sont égaux sur tout le domaine commun.'
  return 'Aucun point trouvé.'
}

/**
 * Ce que le graphe marque : points d'intersection (sauf pour < et >, où ils recouvriraient les disques creux des
 * bornes exclues sur l'axe) et intervalles solutions (inéquations seulement).
 */
export function marquesDe(c: Comparaison): { points: Intersection[]; intervalles: Intervalle[] } {
  const stricte = c.relation === '<' || c.relation === '>'
  return { points: stricte ? [] : c.egalites.points, intervalles: c.relation === '=' ? [] : c.intervalles }
}

// ---------- Points d'intersection ----------

/** Un point d'intersection en LaTeX : « x = \sqrt{2} ; y = 3 », « x \approx 0{,}739 ; y \approx 0{,}674 ». */
export function texIntersection(p: Intersection): string {
  const t = (p.xTex ?? '').trim()
  const x = t.startsWith('\\approx') ? `x ${t}` : `x = ${t || texNombre(p.x)}`
  const yEntier = Math.abs(p.y - Math.round(p.y)) <= 1e-10 * Math.max(1, Math.abs(p.y))
  const y = yEntier ? `y = ${texNombre(p.y)}` : `y \\approx ${texNombre(p.y)}`
  return `${x} \\;;\\; ${y}`
}

/** Valeur approchée de x à montrer à côté d'une forme exacte (√2, π…), sinon null. */
export function approxIntersection(p: Intersection): string | null {
  const t = (p.xTex ?? '').trim()
  if (t === '' || t.startsWith('\\approx') || t === texNombre(p.x)) return null
  return formaterNombre(p.x)
}

// ---------- Bandes des intervalles solutions ----------

export interface Bande {
  /** Bords en pixels écran, rognés à [0 ; largeur]. */
  x0: number
  x1: number
  /** Bord réellement visible (fini et dans l'écran) : on y dessine un point plein (inclus) ou creux (exclu). */
  bordGauche: 'inclus' | 'exclu' | null
  bordDroit: 'inclus' | 'exclu' | null
}

const enNombre = (a: Abscisse): number => (a === '-inf' ? -Infinity : a === '+inf' ? Infinity : a)

/** Intervalles solutions → bandes écran sur l'axe des x ; hors écran ou vides : omis. Un singleton fait une bande nulle. */
export function bandes(intervalles: readonly Intervalle[], v: Vue, largeur: number): Bande[] {
  const sortie: Bande[] = []
  for (const it of intervalles) {
    const de = enNombre(it.de)
    const a = enNombre(it.a)
    if (!(a >= de)) continue
    if (a === de && !(it.deInclus && it.aInclus)) continue
    const p0 = de === -Infinity ? -Infinity : versEcranX(v, de, largeur)
    const p1 = a === Infinity ? Infinity : versEcranX(v, a, largeur)
    if (p1 < 0 || p0 > largeur) continue
    const visibleG = Number.isFinite(p0) && p0 >= 0
    const visibleD = Number.isFinite(p1) && p1 <= largeur
    sortie.push({
      x0: Math.max(0, p0),
      x1: Math.min(largeur, p1),
      bordGauche: visibleG ? (it.deInclus ? 'inclus' : 'exclu') : null,
      bordDroit: visibleD ? (it.aInclus ? 'inclus' : 'exclu') : null
    })
  }
  return sortie
}
