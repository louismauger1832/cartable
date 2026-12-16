/**
 * Moteur du lecteur PDF : tout est impératif (aucun rendu React pendant le défilement ou le zoom).
 * - Les emplacements des pages (div vides à la bonne taille) sont posés une fois par zoom.
 * - Au défilement (écouteur passif, au plus un calcul par image), seules les pages visibles ± 1 sont rendues,
 *   une à la fois, les plus visibles d'abord ; les autres rendent leur canvas à une réserve (réutilisation).
 * - Rendu net : canvas à la taille CSS × devicePixelRatio (plafonné pour la mémoire).
 * - Zoom Ctrl+molette : aperçu immédiat en transform (GPU), rendu net 140 ms après la fin du geste.
 * - Couche de texte pdf.js pour la sélection ; recherche et surlignages dessinés par l'API CSS Custom Highlight
 *   (aucune modification du DOM du texte).
 */
import { TextLayer, type PDFDocumentProxy, type PDFPageProxy, type RenderTask } from 'pdfjs-dist'
import type { Surlignage } from '../../../../shared/google'
import {
  PT_VERS_CSS,
  ajouterSurlignage,
  bornerZoom,
  chevaucheSurlignage,
  construireTextePage,
  dimensionsCanvas,
  disposerPages,
  localiser,
  normaliserPourRecherche,
  pageALaPosition,
  pageCourante,
  pagesVisibles,
  retirerSurlignage,
  trouverOccurrences,
  zoomAjusteLargeur,
  zoomAjustePage,
  zoomSuivant,
  type DispositionPages,
  type ElementTexte,
  type PlagePages,
  type TaillePage,
  type TextePage
} from './calculs'
import { decalageRendu, zoneEnPdf, type PlacePage, type Rect } from './captureZone'

const ECART = 12
const MARGE = 16
const MAX_RESERVE = 8
const DELAI_ZOOM_MS = 140
const DELAI_TAILLE_MS = 120

export type Ajustement = 'largeur' | 'page' | null

/** Ce qu'on retient d'un PDF quand le lecteur est démonté (changement de page, plein écran). */
export interface MemoireLecteur {
  zoom: number
  ajustement: Ajustement
  page: number
  fraction: number
}

export interface RappelsMoteur {
  surPage(index: number): void
  surZoom(zoom: number): void
  surResultats(total: number, actif: number, enCours: boolean): void
  surSelection(peutSurligner: boolean, peutRetirer: boolean): void
  surSurlignages(liste: Surlignage[]): void
}

interface PageRendue {
  index: number
  canvas: HTMLCanvasElement | null
  zoom: number
  dpr: number
  tache: RenderTask | null
  couche: HTMLDivElement | null
  texte: TextLayer | null
  zoomTexte: number
}

interface Geste {
  cible: number
  px: number
  py: number
}

type ContenuTexte = Awaited<ReturnType<PDFPageProxy['getTextContent']>>

export class MoteurPdf {
  readonly nbPages: number
  private tailles: TaillePage[] = []
  private zoomActuel = 1
  private ajustementActuel: Ajustement = 'largeur'
  private disp: DispositionPages = disposerPages([], 1, ECART, MARGE)
  private gauches: number[] = []
  private emplacements: HTMLDivElement[] = []
  private readonly rendues = new Map<number, PageRendue>()
  private readonly reserve: HTMLCanvasElement[] = []
  private readonly pages = new Map<number, Promise<PDFPageProxy>>()
  private readonly textes = new Map<number, Promise<{ page: TextePage; contenu: ContenuTexte }>>()
  private readonly textesPrets = new Map<number, TextePage>()
  private readonly infosSpans = new WeakMap<Node, { page: number; index: number }>()
  private plage: PlagePages | null = null
  private enRendu = false
  private image = 0
  private imageSelection = 0
  private pageActuelle = -1
  private detruit = false
  private surlignages: Surlignage[] = []
  private resultats: Surlignage[] = []
  private actif = -1
  private cible: Surlignage | null = null
  private generationRecherche = 0
  private selection = { surligner: false, retirer: false }
  private geste: Geste | null = null
  private minuterieZoom: number | undefined
  private minuterieTaille: number | undefined
  private largeurConteneur = 0
  private hauteurConteneur = 0
  private readonly nettoyages: Array<() => void> = []

  constructor(
    private readonly doc: PDFDocumentProxy,
    private readonly conteneur: HTMLDivElement,
    private readonly feuille: HTMLDivElement,
    private readonly rappels: RappelsMoteur
  ) {
    this.nbPages = doc.numPages
  }

  get zoom(): number {
    return this.zoomActuel
  }

  get ajustement(): Ajustement {
    return this.ajustementActuel
  }

  async demarrer(memoire: MemoireLecteur | null, surlignages: Surlignage[]): Promise<void> {
    const p1 = await this.page(0)
    if (this.detruit) return
    const v = p1.getViewport({ scale: 1 })
    this.tailles = Array.from({ length: this.nbPages }, () => ({ largeur: v.width, hauteur: v.height }))
    this.surlignages = surlignages
    this.largeurConteneur = this.conteneur.clientWidth
    this.hauteurConteneur = this.conteneur.clientHeight
    if (memoire) {
      this.ajustementActuel = memoire.ajustement
      this.zoomActuel = bornerZoom(memoire.zoom)
    }
    this.appliquerAjustement()
    this.construire()
    if (memoire) this.restaurer({ i: Math.min(memoire.page, this.nbPages - 1), fy: memoire.fraction, fx: 0.5, px: this.conteneur.clientWidth / 2, py: 0 })
    this.ecouter()
    this.rappels.surZoom(this.zoomActuel)
    this.planifier()
    void this.chargerTailles()
  }

  detruire(): void {
    this.detruit = true
    cancelAnimationFrame(this.image)
    cancelAnimationFrame(this.imageSelection)
    window.clearTimeout(this.minuterieZoom)
    window.clearTimeout(this.minuterieTaille)
    for (const n of this.nettoyages) n()
    for (const r of [...this.rendues.values()]) this.liberer(r)
    // Toutes les pages chargées (vues, voisines, miniatures, tailles) sont nettoyées, puis oubliées.
    for (const p of this.pages.values()) {
      void p.then((page) => page.cleanup()).catch(() => undefined)
    }
    this.pages.clear()
    this.textes.clear()
    this.textesPrets.clear()
    this.reserve.length = 0
    this.feuille.replaceChildren()
    if (typeof CSS !== 'undefined' && CSS.highlights) {
      for (const nom of ['pdf-trouve', 'pdf-trouve-actif', 'pdf-surlignage']) CSS.highlights.delete(nom)
    }
  }

  /** État à retenir pour rouvrir le PDF au même endroit. */
  memoire(): MemoireLecteur {
    const a = this.ancre(this.conteneur.clientWidth / 2, 0)
    return { zoom: this.zoomActuel, ajustement: this.ajustementActuel, page: Math.max(0, a.i), fraction: a.fy }
  }

  taillePage(i: number): TaillePage | undefined {
    return this.tailles[i]
  }

  // -------------------------------------------------------------------------------------------- Capture de zone (P1)

  /** Emplacement affiché de la page i dans la feuille (px CSS), ou null. */
  placePage(i: number): PlacePage | null {
    if (this.disp.hauts[i] === undefined || this.gauches[i] === undefined) return null
    return { gauche: this.gauches[i], haut: this.disp.hauts[i], largeur: this.disp.largeurs[i], hauteur: this.disp.hauteurs[i] }
  }

  /** Page sous l'ordonnée y de la feuille (la plus proche dans une marge ou un écart). */
  pageEn(y: number): number {
    return pageALaPosition(this.disp.hauts, this.disp.hauteurs, y)
  }

  /**
   * Rend une zone de la page i (points de la vue : page tournée, échelle 1) dans un canvas NEUF, à `echelle` pixels par
   * point : nouveau rendu par pdf.js (pas une copie de l'écran), donc sans couche de texte, sélection, surlignage ni
   * interface. Renvoie aussi la zone dans l'espace PDF de la page (rotation défaite).
   */
  async rendreZone(
    i: number,
    zone: Rect,
    echelle: number,
    largeur: number,
    hauteur: number
  ): Promise<{ canvas: HTMLCanvasElement; zonePdf: [number, number, number, number] }> {
    const page = await this.page(i)
    if (this.detruit) throw new Error('lecteur fermé')
    const vp = page.getViewport({ scale: echelle }).clone(decalageRendu(zone, echelle))
    const canvas = document.createElement('canvas')
    canvas.width = largeur
    canvas.height = hauteur
    try {
      await page.render({ canvas, viewport: vp }).promise
    } finally {
      this.nettoyerPage(i)
    }
    return { canvas, zonePdf: zoneEnPdf(zone, page.view, page.rotate, page.userUnit) }
  }

  // -------------------------------------------------------------------------------------------- Navigation et zoom

  allerPage(i: number): void {
    if (i < 0 || i >= this.nbPages) return
    this.conteneur.scrollTop = this.disp.hauts[i] - MARGE / 2
    this.planifier()
  }

  zoomPlus(): void {
    this.definirZoom(zoomSuivant(this.zoomActuel, 1))
  }

  zoomMoins(): void {
    this.definirZoom(zoomSuivant(this.zoomActuel, -1))
  }

  zoomReel(): void {
    this.definirZoom(1)
  }

  ajuster(type: 'largeur' | 'page'): void {
    const a = this.ancre(this.conteneur.clientWidth / 2, 0)
    this.ajustementActuel = type
    this.appliquerAjustement()
    this.construire()
    if (type === 'page') this.allerPage(Math.max(0, this.pageActuelle))
    else this.restaurer(a)
    this.rappels.surZoom(this.zoomActuel)
    this.planifier()
  }

  /** Zoom manuel ; `ancre` = point de la vue (px) qui reste immobile. */
  definirZoom(z: number, ancre?: { x: number; y: number }): void {
    const zoom = bornerZoom(z)
    this.ajustementActuel = null
    if (Math.abs(zoom - this.zoomActuel) < 1e-4) {
      this.rappels.surZoom(this.zoomActuel)
      return
    }
    const a = this.ancre(ancre?.x ?? this.conteneur.clientWidth / 2, ancre?.y ?? 0)
    this.zoomActuel = zoom
    this.construire()
    this.restaurer(a)
    this.rappels.surZoom(zoom)
    this.planifier()
  }

  // -------------------------------------------------------------------------------------------- Recherche

  async chercher(requete: string): Promise<void> {
    const gen = ++this.generationRecherche
    const q = normaliserPourRecherche(requete.trim())
    this.cible = null
    if (!q) {
      this.resultats = []
      this.actif = -1
      this.majSurbrillances()
      this.rappels.surResultats(0, -1, false)
      return
    }
    this.rappels.surResultats(this.resultats.length, this.actif, true)
    const trouves: Surlignage[] = []
    for (let i = 0; i < this.nbPages; i++) {
      const { page } = await this.texte(i)
      if (gen !== this.generationRecherche || this.detruit) return
      for (const d of trouverOccurrences(page.normalise, q)) trouves.push({ page: i, debut: d, fin: d + q.length })
    }
    this.resultats = trouves
    const depart = Math.max(0, this.pageActuelle)
    this.actif = trouves.length ? Math.max(0, trouves.findIndex((r) => r.page >= depart)) : -1
    this.rappels.surResultats(trouves.length, this.actif, false)
    this.majSurbrillances()
    if (this.actif >= 0) this.allerResultat(this.actif)
  }

  resultatSuivant(sens: 1 | -1): void {
    const n = this.resultats.length
    if (!n) return
    this.actif = (this.actif + sens + n) % n
    this.rappels.surResultats(n, this.actif, false)
    this.majSurbrillances()
    this.allerResultat(this.actif)
  }

  // -------------------------------------------------------------------------------------------- Surlignages

  surligner(): void {
    const zones = this.zonesSelection()
    if (!zones.length) return
    let l = this.surlignages
    for (const z of zones) l = ajouterSurlignage(l, z)
    this.changerSurlignages(l)
  }

  retirerSurlignage(): void {
    const zones = this.zonesSelection()
    if (!zones.length) return
    let l = this.surlignages
    for (const z of zones) l = retirerSurlignage(l, z)
    this.changerSurlignages(l)
  }

  private changerSurlignages(l: Surlignage[]): void {
    this.surlignages = l
    document.getSelection()?.removeAllRanges()
    this.majSurbrillances()
    this.rappels.surSurlignages(l)
  }

  // -------------------------------------------------------------------------------------------- Miniatures

  /** Rend une miniature dans `canvas` (largeur CSS donnée). Renvoie une fonction d'annulation. */
  miniature(i: number, canvas: HTMLCanvasElement, largeurCss: number, fini: () => void): () => void {
    let tache: RenderTask | null = null
    let annule = false
    // `fini` est toujours appelé, sauf annulation (même si la page est illisible : la file des miniatures avance).
    // Une miniature d'une page hors de la fenêtre visible ± 1 ne garde rien en mémoire dans pdf.js une fois dessinée.
    const terminer = (): void => {
      this.nettoyerPage(i)
      if (!annule) fini()
    }
    this.page(i).then((page) => {
      if (annule || this.detruit) return
      const v1 = page.getViewport({ scale: 1 })
      const echelleCss = largeurCss / v1.width
      const dims = dimensionsCanvas(largeurCss, v1.height * echelleCss, window.devicePixelRatio || 1, 1_000_000)
      canvas.width = dims.largeur
      canvas.height = dims.hauteur
      tache = page.render({ canvas, viewport: page.getViewport({ scale: echelleCss * dims.echelle }) })
      tache.promise.then(terminer, terminer)
    }, terminer)
    return () => {
      annule = true
      tache?.cancel()
      this.nettoyerPage(i)
    }
  }

  // ============================================================================================ interne

  private page(i: number): Promise<PDFPageProxy> {
    let p = this.pages.get(i)
    if (!p) {
      p = this.doc.getPage(i + 1)
      this.pages.set(i, p)
    }
    return p
  }

  private texte(i: number): Promise<{ page: TextePage; contenu: ContenuTexte }> {
    let p = this.textes.get(i)
    if (!p) {
      p = this.page(i)
        .then((pg) => pg.getTextContent())
        .then((contenu) => {
          // Mêmes éléments, dans le même ordre, que les spans de la couche de texte de pdf.js.
          const elements = contenu.items.filter((it) => 'str' in it) as ElementTexte[]
          const page = construireTextePage(elements)
          this.textesPrets.set(i, page)
          return { page, contenu }
        })
      this.textes.set(i, p)
    }
    return p
  }

  /** Lit les tailles de toutes les pages en arrière-plan ; refait la mise en page si elles diffèrent de la page 1. */
  private async chargerTailles(): Promise<void> {
    let differe = false
    for (let i = 1; i < this.nbPages; i++) {
      const pg = await this.page(i)
      if (this.detruit) return
      const v = pg.getViewport({ scale: 1 })
      const t = this.tailles[i]
      if (Math.abs(t.largeur - v.width) > 0.5 || Math.abs(t.hauteur - v.height) > 0.5) {
        this.tailles[i] = { largeur: v.width, hauteur: v.height }
        differe = true
      }
    }
    if (differe && !this.detruit) {
      const a = this.ancre(this.conteneur.clientWidth / 2, 0)
      this.appliquerAjustement()
      this.construire()
      this.restaurer(a)
      this.planifier()
    }
  }

  private appliquerAjustement(): void {
    const l = this.conteneur.clientWidth
    const h = this.conteneur.clientHeight
    if (this.ajustementActuel === 'largeur') {
      const large = this.tailles.reduce((m, t) => Math.max(m, t.largeur), 0)
      this.zoomActuel = zoomAjusteLargeur(l, large, MARGE + 6)
    } else if (this.ajustementActuel === 'page') {
      const t = this.tailles[Math.max(0, this.pageActuelle)] ?? this.tailles[0]
      if (t) this.zoomActuel = zoomAjustePage(l, h, t, MARGE)
    }
  }

  /** Pose (ou repose) les emplacements des pages pour le zoom actuel. */
  private construire(): void {
    this.disp = disposerPages(this.tailles, this.zoomActuel, ECART, MARGE)
    const largeurFeuille = Math.max(this.conteneur.clientWidth, this.disp.largeurMax + 2 * MARGE)
    const s = this.feuille.style
    s.width = `${largeurFeuille}px`
    s.height = `${this.disp.hauteurTotale}px`
    s.setProperty('--scale-factor', String(this.zoomActuel * PT_VERS_CSS))
    let neufs: DocumentFragment | null = null
    this.gauches = []
    for (let i = 0; i < this.tailles.length; i++) {
      let el = this.emplacements[i]
      if (!el) {
        el = document.createElement('div')
        el.className = 'pdf-page'
        el.dataset.page = String(i + 1)
        this.emplacements[i] = el
        ;(neufs ??= document.createDocumentFragment()).append(el)
      }
      const g = Math.round((largeurFeuille - this.disp.largeurs[i]) / 2)
      this.gauches.push(g)
      el.style.cssText = `top:${this.disp.hauts[i]}px;left:${g}px;width:${this.disp.largeurs[i]}px;height:${this.disp.hauteurs[i]}px`
    }
    if (neufs) this.feuille.append(neufs)
  }

  private ancre(px: number, py: number): { i: number; fy: number; fx: number; px: number; py: number } {
    const y = this.conteneur.scrollTop + py
    const x = this.conteneur.scrollLeft + px
    const i = pageALaPosition(this.disp.hauts, this.disp.hauteurs, y)
    if (i < 0) return { i: 0, fy: 0, fx: 0.5, px, py }
    return {
      i,
      fy: Math.min(1.2, Math.max(-0.2, (y - this.disp.hauts[i]) / this.disp.hauteurs[i])),
      fx: (x - this.gauches[i]) / this.disp.largeurs[i],
      px,
      py
    }
  }

  private restaurer(a: { i: number; fy: number; fx: number; px: number; py: number }): void {
    const i = Math.max(0, Math.min(a.i, this.nbPages - 1))
    if (this.disp.hauts[i] === undefined) return
    this.conteneur.scrollTop = this.disp.hauts[i] + a.fy * this.disp.hauteurs[i] - a.py
    this.conteneur.scrollLeft = this.gauches[i] + a.fx * this.disp.largeurs[i] - a.px
  }

  private ecouter(): void {
    const surDefilement = (): void => this.planifier()
    this.conteneur.addEventListener('scroll', surDefilement, { passive: true })
    this.conteneur.addEventListener('wheel', this.surRoulette, { passive: false })
    this.nettoyages.push(() => {
      this.conteneur.removeEventListener('scroll', surDefilement)
      this.conteneur.removeEventListener('wheel', this.surRoulette)
    })

    const observateur = new ResizeObserver(() => {
      window.clearTimeout(this.minuterieTaille)
      this.minuterieTaille = window.setTimeout(this.surTaille, DELAI_TAILLE_MS)
      this.planifier()
    })
    observateur.observe(this.conteneur)
    this.nettoyages.push(() => observateur.disconnect())

    // Changement d'écran ou de mise à l'échelle Windows : les pages visibles sont rendues de nouveau, nettes.
    let requete: MediaQueryList | null = null
    const surDpr = (): void => {
      requete?.removeEventListener('change', surDpr)
      requete = matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`)
      requete.addEventListener('change', surDpr)
      this.planifier()
    }
    surDpr()
    this.nettoyages.push(() => requete?.removeEventListener('change', surDpr))

    const surSelection = (): void => {
      if (this.imageSelection) return
      this.imageSelection = requestAnimationFrame(() => {
        this.imageSelection = 0
        const zones = this.zonesSelection()
        const surligner = zones.length > 0
        const retirer = zones.some((z) => chevaucheSurlignage(this.surlignages, z))
        if (surligner !== this.selection.surligner || retirer !== this.selection.retirer) {
          this.selection = { surligner, retirer }
          this.rappels.surSelection(surligner, retirer)
        }
      })
    }
    document.addEventListener('selectionchange', surSelection)
    this.nettoyages.push(() => document.removeEventListener('selectionchange', surSelection))

    // Pendant une sélection à la souris, le bloc de fin de texte couvre la page (sélection stable, comme pdf.js).
    const debutSelection = (): void => this.feuille.classList.add('selection-en-cours')
    const finSelection = (): void => this.feuille.classList.remove('selection-en-cours')
    this.feuille.addEventListener('pointerdown', debutSelection)
    window.addEventListener('pointerup', finSelection)
    this.nettoyages.push(() => {
      this.feuille.removeEventListener('pointerdown', debutSelection)
      window.removeEventListener('pointerup', finSelection)
    })
  }

  private readonly surTaille = (): void => {
    if (this.detruit) return
    const l = this.conteneur.clientWidth
    const h = this.conteneur.clientHeight
    if (l === this.largeurConteneur && h === this.hauteurConteneur) return
    const a = this.ancre(l / 2, 0)
    this.largeurConteneur = l
    this.hauteurConteneur = h
    if (this.ajustementActuel) this.appliquerAjustement()
    this.construire()
    this.restaurer(a)
    this.rappels.surZoom(this.zoomActuel)
    this.planifier()
  }

  /** Ctrl+molette (et pincement du pavé tactile) : aperçu en transform, rendu net à la fin du geste. */
  private readonly surRoulette = (e: WheelEvent): void => {
    if (!e.ctrlKey) return
    e.preventDefault()
    const c = this.conteneur.getBoundingClientRect()
    if (!this.geste) {
      const px = e.clientX - c.left
      const py = e.clientY - c.top
      this.geste = { cible: this.zoomActuel, px, py }
      this.feuille.style.transformOrigin = `${this.conteneur.scrollLeft + px}px ${this.conteneur.scrollTop + py}px`
    }
    const pas = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY
    this.geste.cible = bornerZoom(this.geste.cible * Math.exp(-pas * 0.0022))
    this.feuille.style.transform = `scale(${this.geste.cible / this.zoomActuel})`
    this.rappels.surZoom(this.geste.cible)
    window.clearTimeout(this.minuterieZoom)
    this.minuterieZoom = window.setTimeout(this.finirGeste, DELAI_ZOOM_MS)
  }

  private readonly finirGeste = (): void => {
    const g = this.geste
    this.geste = null
    this.feuille.style.transform = ''
    this.feuille.style.transformOrigin = ''
    if (g && !this.detruit) this.definirZoom(g.cible, { x: g.px, y: g.py })
  }

  private planifier(): void {
    if (this.image || this.detruit) return
    this.image = requestAnimationFrame(this.maj)
  }

  private readonly maj = (): void => {
    this.image = 0
    if (this.detruit) return
    const haut = this.conteneur.scrollTop
    const h = this.conteneur.clientHeight
    const plage = pagesVisibles(this.disp.hauts, this.disp.hauteurs, haut, h, 1)
    this.plage = plage
    if (!plage) return
    for (const r of [...this.rendues.values()]) if (r.index < plage.debut || r.index > plage.fin) this.liberer(r)
    const c = pageCourante(this.disp.hauts, this.disp.hauteurs, haut, h)
    if (c !== this.pageActuelle) {
      this.pageActuelle = c
      this.rappels.surPage(c)
    }
    this.pomper()
  }

  /** Prochaine page à rendre : visibles d'abord, puis les voisines ; une seule à la fois. */
  private pomper(): void {
    if (this.enRendu || this.detruit || !this.plage) return
    const dpr = window.devicePixelRatio || 1
    const p = this.plage
    const ordre: number[] = []
    for (let i = p.premiere; i <= p.derniere; i++) ordre.push(i)
    for (let i = p.debut; i <= p.fin; i++) if (i < p.premiere || i > p.derniere) ordre.push(i)
    const suivante = ordre.find((i) => {
      const r = this.rendues.get(i)
      return !r || r.zoom !== this.zoomActuel || r.dpr !== dpr
    })
    if (suivante === undefined) return
    this.enRendu = true
    void this.rendre(suivante).finally(() => {
      this.enRendu = false
      this.pomper()
    })
  }

  private prendreCanvas(): HTMLCanvasElement {
    const c = this.reserve.pop() ?? document.createElement('canvas')
    c.className = 'pdf-canvas'
    return c
  }

  private rendreCanvas(c: HTMLCanvasElement): void {
    c.remove()
    // Taille 0 : la mémoire du canvas est libérée, l'élément est gardé pour la page suivante.
    c.width = 0
    c.height = 0
    if (this.reserve.length < MAX_RESERVE) this.reserve.push(c)
  }

  private liberer(r: PageRendue): void {
    r.tache?.cancel()
    r.tache = null
    r.texte?.cancel()
    r.couche?.remove()
    if (r.canvas) this.rendreCanvas(r.canvas)
    this.rendues.delete(r.index)
    this.nettoyerPage(r.index)
    if (r.couche && !this.detruit) this.majSurbrillances()
  }

  private dansPlage(i: number): boolean {
    return !this.detruit && this.plage !== null && i >= this.plage.debut && i <= this.plage.fin
  }

  /**
   * Libère la mémoire de pdf.js pour une page sortie de la fenêtre visible ± 1 : liste d'opérations et images
   * décodées (`page.objs`). Si un rendu de la page est encore en cours, pdf.js le fait à la fin de ce rendu.
   */
  private nettoyerPage(i: number): void {
    if (this.dansPlage(i)) return
    void this.pages
      .get(i)
      ?.then((p) => p.cleanup())
      .catch(() => undefined)
  }

  private async rendre(i: number): Promise<void> {
    let r = this.rendues.get(i)
    if (!r) {
      r = { index: i, canvas: null, zoom: 0, dpr: 0, tache: null, couche: null, texte: null, zoomTexte: 0 }
      this.rendues.set(i, r)
    }
    const page = await this.page(i)
    if (this.detruit || this.rendues.get(i) !== r) return
    const zoom = this.zoomActuel
    const dpr = window.devicePixelRatio || 1
    const vp = page.getViewport({ scale: zoom * PT_VERS_CSS })
    const dims = dimensionsCanvas(vp.width, vp.height, dpr)
    const canvas = this.prendreCanvas()
    canvas.width = dims.largeur
    canvas.height = dims.hauteur
    const tache = page.render({ canvas, viewport: page.getViewport({ scale: zoom * PT_VERS_CSS * dims.echelle }) })
    r.tache = tache
    try {
      await tache.promise
    } catch {
      // Rendu annulé (page sortie de la vue) ou page illisible : le canvas retourne à la réserve.
      if (r.tache === tache) r.tache = null
      this.rendreCanvas(canvas)
      if (this.rendues.get(i) === r && !this.detruit) {
        r.zoom = zoom
        r.dpr = dpr
      }
      return
    }
    r.tache = null
    if (this.detruit || this.rendues.get(i) !== r) {
      this.rendreCanvas(canvas)
      return
    }
    // Échange sans clignotement : l'ancien canvas (étiré pendant le zoom) reste affiché jusqu'ici.
    const el = this.emplacements[i]
    if (r.canvas) {
      r.canvas.replaceWith(canvas)
      this.rendreCanvas(r.canvas)
    } else el.prepend(canvas)
    r.canvas = canvas
    r.zoom = zoom
    r.dpr = dpr
    await this.coucheTexte(r, vp)
  }

  private async coucheTexte(r: PageRendue, vp: ReturnType<PDFPageProxy['getViewport']>): Promise<void> {
    if (r.couche && r.texte) {
      if (r.zoomTexte !== r.zoom) {
        r.texte.update({ viewport: vp })
        r.zoomTexte = r.zoom
      }
      return
    }
    const { contenu } = await this.texte(r.index)
    if (this.detruit || this.rendues.get(r.index) !== r || r.couche) return
    const div = document.createElement('div')
    div.className = 'textLayer'
    const couche = new TextLayer({ textContentSource: contenu, container: div, viewport: vp })
    try {
      await couche.render()
    } catch {
      return
    }
    if (this.detruit || this.rendues.get(r.index) !== r) {
      couche.cancel()
      return
    }
    const fin = document.createElement('div')
    fin.className = 'endOfContent'
    div.append(fin)
    couche.textDivs.forEach((span, index) => this.infosSpans.set(span, { page: r.index, index }))
    this.emplacements[r.index].append(div)
    r.couche = div
    r.texte = couche
    r.zoomTexte = r.zoom
    this.majSurbrillances()
    if (this.cible && this.cible.page === r.index) this.centrerSur(this.cible)
  }

  // -------------------------------------------------------------------------------------------- Surbrillances

  private majSurbrillances(): void {
    if (typeof CSS === 'undefined' || !CSS.highlights || typeof Highlight === 'undefined') return
    const trouves: Range[] = []
    const actifs: Range[] = []
    const surl: Range[] = []
    const actif = this.actif >= 0 ? this.resultats[this.actif] : null
    for (const r of this.rendues.values()) {
      if (!r.texte) continue
      for (const s of this.resultats) {
        if (s.page !== r.index) continue
        const range = this.plageDom(r, s.debut, s.fin)
        if (range) (s === actif ? actifs : trouves).push(range)
      }
      for (const s of this.surlignages) {
        if (s.page !== r.index) continue
        const range = this.plageDom(r, s.debut, s.fin)
        if (range) surl.push(range)
      }
    }
    CSS.highlights.set('pdf-surlignage', new Highlight(...surl))
    CSS.highlights.set('pdf-trouve', new Highlight(...trouves))
    CSS.highlights.set('pdf-trouve-actif', new Highlight(...actifs))
  }

  private plageDom(r: PageRendue, debut: number, fin: number): Range | null {
    const tp = this.textesPrets.get(r.index)
    if (!tp || !r.texte) return null
    const divs = r.texte.textDivs
    const a = this.pointDom(tp, divs, debut, false)
    const b = this.pointDom(tp, divs, fin, true)
    if (!a || !b) return null
    const range = document.createRange()
    try {
      range.setStart(a[0], a[1])
      range.setEnd(b[0], b[1])
    } catch {
      return null
    }
    return range.collapsed ? null : range
  }

  private pointDom(tp: TextePage, divs: HTMLElement[], pos: number, fin: boolean): [Node, number] | null {
    let { index, decalage } = localiser(tp.debuts, pos)
    if (index < 0) return null
    if (fin && decalage === 0 && index > 0) {
      index--
      decalage = Number.POSITIVE_INFINITY
    }
    const pas = fin ? -1 : 1
    for (let k = index; k >= 0 && k < divs.length; k += pas) {
      const noeud = divs[k]?.firstChild
      if (noeud && noeud.nodeType === Node.TEXT_NODE) {
        const longueur = noeud.textContent?.length ?? 0
        if (k !== index) decalage = fin ? longueur : 0
        return [noeud, Math.min(decalage, longueur)]
      }
    }
    return null
  }

  private allerResultat(k: number): void {
    const r = this.resultats[k]
    if (!r) return
    this.cible = r
    const rendue = this.rendues.get(r.page)
    if (rendue?.texte) this.centrerSur(r)
    else {
      // Page pas encore rendue : on y va ; le centrage précis se fait quand sa couche de texte arrive.
      this.conteneur.scrollTop = this.disp.hauts[r.page] - MARGE / 2
      this.planifier()
    }
  }

  private centrerSur(s: Surlignage): void {
    const rendue = this.rendues.get(s.page)
    const range = rendue ? this.plageDom(rendue, s.debut, s.fin) : null
    this.cible = null
    if (!range) return
    const r = range.getBoundingClientRect()
    const c = this.conteneur.getBoundingClientRect()
    if (r.top < c.top + 40 || r.bottom > c.bottom - 40) this.conteneur.scrollTop += r.top - c.top - c.height / 3
    if (r.left < c.left || r.right > c.right) this.conteneur.scrollLeft += r.left - c.left - c.width / 3
  }

  // -------------------------------------------------------------------------------------------- Sélection → zones

  private zonesSelection(): Surlignage[] {
    const sel = document.getSelection()
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) return []
    const range = sel.getRangeAt(0)
    if (!this.feuille.contains(range.commonAncestorContainer)) return []
    const a = this.positionDom(range.startContainer, range.startOffset, false)
    const b = this.positionDom(range.endContainer, range.endOffset, true)
    if (!a || !b || b.page < a.page) return []
    const zones: Surlignage[] = []
    for (let p = a.page; p <= b.page; p++) {
      const tp = this.textesPrets.get(p)
      if (!tp) continue
      const debut = p === a.page ? a.pos : 0
      const fin = p === b.page ? b.pos : tp.texte.length
      if (fin > debut) zones.push({ page: p, debut, fin })
    }
    return zones
  }

  private positionDom(noeud: Node, decalage: number, fin: boolean): { page: number; pos: number } | null {
    let span: Node | null = null
    let dec = 0
    if (noeud.nodeType === Node.TEXT_NODE) {
      span = noeud.parentNode
      dec = decalage
    } else if (this.infosSpans.has(noeud)) {
      span = noeud
      dec = decalage === 0 ? 0 : (noeud.textContent?.length ?? 0)
    } else {
      // Conteneur (couche de texte) : on cherche le span le plus proche, vers l'avant (début) ou l'arrière (fin).
      const enfants = noeud.childNodes
      const pas = fin ? -1 : 1
      for (let k = fin ? decalage - 1 : decalage; k >= 0 && k < enfants.length; k += pas) {
        if (this.infosSpans.has(enfants[k])) {
          span = enfants[k]
          dec = fin ? (enfants[k].textContent?.length ?? 0) : 0
          break
        }
      }
    }
    const info = span ? this.infosSpans.get(span) : undefined
    const tp = info ? this.textesPrets.get(info.page) : undefined
    if (!info || !tp) return null
    return { page: info.page, pos: tp.debuts[info.index] + dec }
  }
}
