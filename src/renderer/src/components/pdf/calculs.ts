/**
 * Logique pure du lecteur PDF (aucun DOM : testée par vitest).
 * Zoom, disposition des pages, pages visibles, taille des canvases, texte des pages, recherche, surlignages.
 */
import type { Surlignage } from '../../../../shared/google'

/** 1 point PDF (1/72 po) en pixels CSS (1/96 po) : un zoom de 100 % = taille réelle. */
export const PT_VERS_CSS = 96 / 72
export const ZOOM_MIN = 0.25
export const ZOOM_MAX = 5
export const PALIERS_ZOOM = [0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5]

export function bornerZoom(z: number): number {
  if (!Number.isFinite(z)) return 1
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z))
}

/** Palier de zoom suivant (sens 1) ou précédent (sens -1), strictement différent du zoom actuel. */
export function zoomSuivant(z: number, sens: 1 | -1): number {
  const eps = 0.005
  if (sens > 0) return PALIERS_ZOOM.find((p) => p > z + eps) ?? ZOOM_MAX
  for (let i = PALIERS_ZOOM.length - 1; i >= 0; i--) if (PALIERS_ZOOM[i] < z - eps) return PALIERS_ZOOM[i]
  return ZOOM_MIN
}

export interface TaillePage {
  /** Largeur et hauteur en points PDF (rotation de la page comprise). */
  largeur: number
  hauteur: number
}

/** Zoom pour que la page la plus large tienne dans la largeur disponible (marges comprises). */
export function zoomAjusteLargeur(largeurDispo: number, largeurPagePt: number, marge: number): number {
  if (largeurPagePt <= 0) return 1
  return bornerZoom((largeurDispo - 2 * marge) / (largeurPagePt * PT_VERS_CSS))
}

/** Zoom pour qu'une page entière tienne dans la zone. */
export function zoomAjustePage(largeurDispo: number, hauteurDispo: number, page: TaillePage, marge: number): number {
  if (page.largeur <= 0 || page.hauteur <= 0) return 1
  return bornerZoom(
    Math.min((largeurDispo - 2 * marge) / (page.largeur * PT_VERS_CSS), (hauteurDispo - 2 * marge) / (page.hauteur * PT_VERS_CSS))
  )
}

export interface DispositionPages {
  /** Haut de chaque page dans la feuille (px CSS). */
  hauts: number[]
  hauteurs: number[]
  largeurs: number[]
  hauteurTotale: number
  largeurMax: number
}

/** Pages empilées verticalement : marge en haut et en bas, écart fixe entre deux pages. */
export function disposerPages(tailles: readonly TaillePage[], zoom: number, ecart: number, marge: number): DispositionPages {
  const hauts: number[] = []
  const hauteurs: number[] = []
  const largeurs: number[] = []
  let y = marge
  let largeurMax = 0
  for (const t of tailles) {
    const h = Math.max(1, Math.round(t.hauteur * PT_VERS_CSS * zoom))
    const l = Math.max(1, Math.round(t.largeur * PT_VERS_CSS * zoom))
    hauts.push(y)
    hauteurs.push(h)
    largeurs.push(l)
    largeurMax = Math.max(largeurMax, l)
    y += h + ecart
  }
  const hauteurTotale = tailles.length ? y - ecart + marge : 2 * marge
  return { hauts, hauteurs, largeurs, hauteurTotale, largeurMax }
}

/** Index de la page qui contient l'ordonnée y (la plus proche si y tombe dans un écart ou une marge). */
export function pageALaPosition(hauts: readonly number[], hauteurs: readonly number[], y: number): number {
  const n = hauts.length
  if (n === 0) return -1
  // Première page dont le bas dépasse y.
  let bas = 0
  let haut = n - 1
  while (bas < haut) {
    const m = (bas + haut) >> 1
    if (hauts[m] + hauteurs[m] <= y) bas = m + 1
    else haut = m
  }
  return bas
}

export interface PlagePages {
  /** Pages réellement visibles. */
  premiere: number
  derniere: number
  /** Plage à rendre : pages visibles ± marge. */
  debut: number
  fin: number
}

/**
 * Pages visibles dans la fenêtre de défilement [haut, haut + hauteurVue[, plus `marge` page(s) de chaque côté.
 * Recherche dichotomique : coût O(log n), appelée au plus une fois par image pendant le défilement.
 */
export function pagesVisibles(
  hauts: readonly number[],
  hauteurs: readonly number[],
  haut: number,
  hauteurVue: number,
  marge = 1
): PlagePages | null {
  const n = hauts.length
  if (n === 0 || hauteurVue <= 0) return null
  const premiere = pageALaPosition(hauts, hauteurs, haut)
  const basVue = haut + hauteurVue
  // Dernière page dont le haut est au-dessus du bas de la vue.
  let bas = premiere
  let h = n - 1
  while (bas < h) {
    const m = (bas + h + 1) >> 1
    if (hauts[m] < basVue) bas = m
    else h = m - 1
  }
  const derniere = Math.max(premiere, bas)
  return { premiere, derniere, debut: Math.max(0, premiere - marge), fin: Math.min(n - 1, derniere + marge) }
}

/** Page « courante » : celle qui occupe le tiers haut de la vue. */
export function pageCourante(hauts: readonly number[], hauteurs: readonly number[], haut: number, hauteurVue: number): number {
  return pageALaPosition(hauts, hauteurs, haut + hauteurVue / 3)
}

/**
 * Taille du canvas d'une page : net en devicePixelRatio, mais plafonné (mémoire GPU) ; l'échelle effective est
 * réduite si la page est très zoomée.
 */
export function dimensionsCanvas(
  largeurCss: number,
  hauteurCss: number,
  dpr: number,
  maxPixels = 16_777_216
): { largeur: number; hauteur: number; echelle: number } {
  let echelle = Math.max(0.5, Number.isFinite(dpr) && dpr > 0 ? dpr : 1)
  const aire = largeurCss * hauteurCss * echelle * echelle
  if (aire > maxPixels) echelle = Math.sqrt(maxPixels / (largeurCss * hauteurCss))
  return {
    largeur: Math.max(1, Math.floor(largeurCss * echelle)),
    hauteur: Math.max(1, Math.floor(hauteurCss * echelle)),
    echelle
  }
}

// ------------------------------------------------------------------------------------------------ Texte des pages

export interface ElementTexte {
  str: string
  hasEOL?: boolean
}

export interface TextePage {
  /** Texte de la page : éléments concaténés, « \n » après un élément de fin de ligne. */
  texte: string
  /** Position de début de chaque élément dans `texte` (même ordre que les éléments et que les spans de pdf.js). */
  debuts: number[]
  /** Texte normalisé pour la recherche (même longueur que `texte`). */
  normalise: string
}

export function construireTextePage(elements: readonly ElementTexte[]): TextePage {
  const debuts: number[] = []
  let texte = ''
  for (const e of elements) {
    debuts.push(texte.length)
    texte += e.str
    if (e.hasEOL) texte += '\n'
  }
  return { texte, debuts, normalise: normaliserPourRecherche(texte) }
}

const cacheCaracteres = new Map<string, string>()

/**
 * Minuscules, sans accents, espaces unifiés — caractère par caractère, pour que chaque position du texte normalisé
 * corresponde à la même position du texte d'origine (indispensable au surlignage).
 */
export function normaliserPourRecherche(s: string): string {
  let sortie = ''
  for (const c of s) {
    let n = cacheCaracteres.get(c)
    if (n === undefined) {
      if (/\s/.test(c)) n = ' '
      else {
        const sansAccent = c.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
        n = sansAccent.length === 1 ? sansAccent : c.toLowerCase().length === 1 ? c.toLowerCase() : c
      }
      // Les caractères hors plan de base (2 unités UTF-16) gardent leur longueur.
      if (n.length !== c.length) n = c
      cacheCaracteres.set(c, n)
    }
    sortie += n
  }
  return sortie
}

/** Positions de début des occurrences (sans chevauchement) de `requete` (déjà normalisée) dans `texte` normalisé. */
export function trouverOccurrences(texte: string, requete: string): number[] {
  if (!requete) return []
  const r: number[] = []
  let i = texte.indexOf(requete)
  while (i !== -1) {
    r.push(i)
    i = texte.indexOf(requete, i + requete.length)
  }
  return r
}

/** Élément de texte (index) qui contient la position `pos`, et décalage dans cet élément. */
export function localiser(debuts: readonly number[], pos: number): { index: number; decalage: number } {
  if (debuts.length === 0) return { index: -1, decalage: 0 }
  let bas = 0
  let haut = debuts.length - 1
  while (bas < haut) {
    const m = (bas + haut + 1) >> 1
    if (debuts[m] <= pos) bas = m
    else haut = m - 1
  }
  return { index: bas, decalage: Math.max(0, pos - debuts[bas]) }
}

// ------------------------------------------------------------------------------------------------ Surlignages

function trier(liste: Surlignage[]): Surlignage[] {
  return liste.sort((a, b) => a.page - b.page || a.debut - b.debut)
}

/** Ajoute un surlignage ; ceux qui le chevauchent ou le touchent sur la même page sont fusionnés. */
export function ajouterSurlignage(liste: readonly Surlignage[], s: Surlignage): Surlignage[] {
  if (s.fin <= s.debut) return [...liste]
  let debut = s.debut
  let fin = s.fin
  const reste: Surlignage[] = []
  for (const e of liste) {
    if (e.page === s.page && e.debut <= fin && e.fin >= debut) {
      debut = Math.min(debut, e.debut)
      fin = Math.max(fin, e.fin)
    } else reste.push(e)
  }
  reste.push({ page: s.page, debut, fin })
  return trier(reste)
}

/** Retire une zone : les surlignages qui la chevauchent sont coupés (les morceaux hors zone restent). */
export function retirerSurlignage(liste: readonly Surlignage[], z: Surlignage): Surlignage[] {
  const r: Surlignage[] = []
  for (const e of liste) {
    if (e.page !== z.page || e.fin <= z.debut || e.debut >= z.fin) {
      r.push(e)
      continue
    }
    if (e.debut < z.debut) r.push({ page: e.page, debut: e.debut, fin: z.debut })
    if (e.fin > z.fin) r.push({ page: e.page, debut: z.fin, fin: e.fin })
  }
  return trier(r)
}

export function chevaucheSurlignage(liste: readonly Surlignage[], z: Surlignage): boolean {
  return liste.some((e) => e.page === z.page && e.debut < z.fin && e.fin > z.debut)
}
