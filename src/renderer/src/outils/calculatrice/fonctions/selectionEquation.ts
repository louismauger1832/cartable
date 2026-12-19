/**
 * Logique pure de l'équation / inéquation entre fonctions (ajout J5a) : sélecteur (membres, relation), écriture de
 * l'équation, messages sur les membres manquants, points d'intersection en LaTeX, bandes des intervalles solutions
 * sur l'axe des x. Ne dépend que des types du contrat ; testée avec vitest. J5c : autant de fonctions que la liste
 * en compte (membres désignés par leur nom), « = » entre 2 membres ou plus, inéquation entre exactement 2.
 */
import type { Abscisse, Comparaison, Expression, Intersection, Intervalle, Relation } from '../logique/fonctions/contrat'
import { formaterNombre, texNombre } from './affichage'
import { versEcranX, type Vue } from './vue'

export const RELATIONS: ReadonlyArray<Relation> = ['=', '<', '<=', '>', '>=']

const SYMBOLES: Record<Relation, string> = { '=': '=', '<': '<', '<=': '≤', '>': '>', '>=': '≥' }
const SYMBOLES_TEX: Record<Relation, string> = { '=': '=', '<': '<', '<=': '\\leq', '>': '>', '>=': '\\geq' }

export const symbole = (r: Relation): string => SYMBOLES[r]

/**
 * Sélection courante (v4, J5c) : noms des fonctions allumées (un bouton à bascule par fonction définie) et relation.
 * Rien par défaut. Les membres sont toujours pris dans l'ordre de la liste, pas dans l'ordre d'allumage.
 */
export interface Selection {
  allumees: readonly string[]
  relation: Relation | null
}

export const SELECTION_VIDE: Selection = { allumees: [], relation: null }

/**
 * Membres comparés : les fonctions allumées parmi `proposees` (fonctions définies, dans l'ordre de la liste) ; null
 * s'il y en a moins de deux.
 */
export function membresDe(s: Selection, proposees: readonly string[]): string[] | null {
  const m = proposees.filter((nom) => s.allumees.includes(nom))
  return m.length >= 2 ? m : null
}

/** Une relation est permise : toutes pour deux membres (ou moins), seulement « = » dès trois. */
export function relationPermise(nbMembres: number, r: Relation): boolean {
  return nbMembres <= 2 || r === '='
}

/** Nombre de fonctions allumées parmi celles proposées. */
const nbAllumees = (s: Selection, proposees: readonly string[]): number => proposees.filter((nom) => s.allumees.includes(nom)).length

/** Allume ou éteint la fonction `nom` ; une inéquation devient « = » dès que trois fonctions sont allumées. */
export function basculer(s: Selection, nom: string, proposees: readonly string[]): Selection {
  const allumees = s.allumees.includes(nom) ? s.allumees.filter((n) => n !== nom) : [...s.allumees, nom]
  const suivante: Selection = { allumees, relation: s.relation }
  return s.relation && !relationPermise(nbAllumees(suivante, proposees), s.relation) ? { allumees, relation: '=' } : suivante
}

/** Choix de la relation (un second clic la retire) ; refusé si elle n'est pas permise pour les fonctions allumées. */
export function choisirRelation(s: Selection, r: Relation, proposees: readonly string[]): Selection {
  if (s.relation === r) return { ...s, relation: null }
  return relationPermise(nbAllumees(s, proposees), r) ? { ...s, relation: r } : s
}

/**
 * Sélection cohérente avec les fonctions proposées (verdict J5c) : une inéquation qui se retrouve avec trois membres
 * ou plus (ex. h vidée, « < » choisi, h ressaisie) repasse à « = », comme quand on allume une troisième fonction.
 * Rend `s` lui-même s'il n'y a rien à corriger (comparaison par identité possible).
 */
export function normaliser(s: Selection, proposees: readonly string[]): Selection {
  return s.relation && !relationPermise(nbAllumees(s, proposees), s.relation) ? { ...s, relation: '=' } : s
}

/** Retire une fonction supprimée de la sélection (elle ne revient pas allumée si son nom est réutilisé). */
export function oublier(s: Selection, nom: string): Selection {
  return s.allumees.includes(nom) ? { ...s, allumees: s.allumees.filter((n) => n !== nom) } : s
}

/** Quelque chose est choisi (pour afficher ✕). */
export const selectionActive = (s: Selection, proposees: readonly string[]): boolean =>
  s.relation !== null || proposees.some((nom) => s.allumees.includes(nom))

/**
 * Aide courte sous le sélecteur : moins de deux fonctions définies, moins de deux allumées alors qu'on a commencé à
 * choisir, ou relation manquante ; null sinon (rien de choisi, ou équation complète).
 */
export function aideSelecteur(s: Selection, proposees: readonly string[]): string | null {
  if (proposees.length < 2) return 'Ajoute et saisis une deuxième fonction pour écrire une équation ou une inéquation.'
  if (!selectionActive(s, proposees)) return null
  const m = membresDe(s, proposees)
  if (!m) return 'Choisis deux fonctions (ou plus pour une égalité).'
  if (!s.relation) return m.length > 2 ? 'Choisis = (seule relation possible dès trois fonctions).' : 'Choisis =, <, ≤, > ou ≥.'
  return null
}

const enListe = (l: readonly string[]): string => (l.length === 1 ? l[0] : `${l.slice(0, -1).join(', ')} et ${l[l.length - 1]}`)

/** Libellé des membres, ex. « f et g », « f, g et h ». */
export function libelleMembres(noms: readonly string[]): string {
  return enListe(noms)
}

/** L'équation en LaTeX, ex. « f(x) \leq g(x) », « f(x) = g(x) = h(x) = p(x) ». */
export function texEquation(noms: readonly string[], r: Relation): string {
  return noms.map((nom) => `${nom}(x)`).join(` ${SYMBOLES_TEX[r]} `)
}

/** État d'un membre vu par le sélecteur. */
export type EtatMembre = 'ok' | 'vide' | 'erreur'

/** Message clair si un membre manque ou est illisible ; null si tous sont prêts. `etats[i]` : état de `noms[i]`. */
export function messageMembres(noms: readonly string[], etats: readonly EtatMembre[]): string | null {
  const vides = noms.filter((_, i) => etats[i] === 'vide')
  const fausses = noms.filter((_, i) => etats[i] === 'erreur')
  if (vides.length > 0) return `Saisis ${enListe(vides)} pour résoudre ${libelleMembres(noms)}.`
  if (fausses.length > 0) return `${enListe(fausses)} ${fausses.length > 1 ? 'sont illisibles' : 'est illisible'} : corrige la saisie.`
  return null
}

/** Une fonction vue par le sélecteur : nom, état de sa saisie, expression lue (null : vide ou illisible). */
export interface FonctionEquation {
  nom: string
  etat: EtatMembre
  f: Expression | null
}

/** Fonctions proposées par le sélecteur : celles dont la saisie n'est pas vide, dans l'ordre de la liste. */
export function proposeesDe(fonctions: readonly FonctionEquation[]): string[] {
  return fonctions.filter((d) => d.etat !== 'vide').map((d) => d.nom)
}

// ---------- Calcul protégé ----------

/** Résultat de l'équation vu par le panneau. */
export type ResultatEquation =
  | { etat: 'incomplet' }
  | { etat: 'membres'; message: string }
  | { etat: 'ok'; c: Comparaison }
  | { etat: 'panne'; message: string }

/** Équation choisie, prête à calculer : noms des membres, relation, expressions des membres (null : illisible). */
export interface CibleEquation {
  membres: readonly string[]
  relation: Relation
  fs: ReadonlyArray<Expression | null>
  message: string | null
}

/**
 * Équation à calculer d'après la sélection et les fonctions : null tant qu'il n'y a pas deux fonctions définies
 * allumées et une relation permise ; sinon les expressions des membres (dans l'ordre de la liste) et le message si
 * l'un d'eux est illisible.
 */
export function cibleEquation(sel: Selection, fonctions: readonly FonctionEquation[]): CibleEquation | null {
  const proposees = proposeesDe(fonctions)
  const s = normaliser(sel, proposees)
  const membres = membresDe(s, proposees)
  if (!membres || !s.relation || !relationPermise(membres.length, s.relation)) return null
  const lignes = membres.map((nom) => fonctions.find((d) => d.nom === nom)!)
  return {
    membres,
    relation: s.relation,
    fs: lignes.map((d) => d.f),
    message: messageMembres(
      membres,
      lignes.map((d) => d.etat)
    )
  }
}

/**
 * Même équation (mêmes membres, relation, expressions — comparées par identité — et message) : sert à garder l'objet
 * précédent pour que le calcul ne soit pas relancé quand une autre fonction change.
 */
export function memeCible(a: CibleEquation | null, b: CibleEquation | null): boolean {
  if (a === b) return true
  if (!a || !b) return false
  return (
    a.relation === b.relation &&
    a.message === b.message &&
    a.membres.length === b.membres.length &&
    a.membres.every((n, i) => n === b.membres[i]) &&
    a.fs.every((f, i) => f === b.fs[i])
  )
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
