/**
 * Tracé du rectangle de capture sur les pages du lecteur (P1), tout en impératif :
 * - aucun setState pendant le tracé : le rectangle est dessiné en transform (translate + scale), au plus une fois par
 *   image (requestAnimationFrame), 240 Hz ;
 * - le rectangle reste dans la page où le tracé a commencé (bornes de la page) ; le défilement pendant le tracé est suivi ;
 * - Ctrl+molette (zoom) est bloqué tant que l'outil est actif : la zone reste juste.
 */
import type { MoteurPdf } from './moteur'
import { intersection, pointFeuille, rectDepuisPoints, rectPage, zoneDansPage, type PlacePage, type Rect } from './captureZone'

export interface OptionsSelecteur {
  conteneur: HTMLDivElement
  feuille: HTMLDivElement
  /** Calque vide posé dans le conteneur de défilement (même origine que la feuille). */
  calque: HTMLDivElement
  moteur: MoteurPdf
  /** Zone choisie : page (index 0) et rectangle en points de la vue (page tournée, échelle 1). */
  surZone(page: number, zone: Rect): void
  surAnnuler(): void
}

interface Trace {
  pointeur: number
  page: number
  place: PlacePage
  depart: { x: number; y: number }
  clientX: number
  clientY: number
}

export class SelecteurZone {
  private trace: Trace | null = null
  private image = 0
  private readonly remplissage: HTMLDivElement
  private readonly bords: HTMLDivElement[]
  private readonly nettoyages: Array<() => void> = []

  constructor(private readonly o: OptionsSelecteur) {
    const creer = (classe: string): HTMLDivElement => {
      const d = document.createElement('div')
      d.className = classe
      return d
    }
    this.remplissage = creer('pdf-capture-remplissage')
    this.bords = [creer('pdf-capture-bord h'), creer('pdf-capture-bord h'), creer('pdf-capture-bord v'), creer('pdf-capture-bord v')]
    o.calque.replaceChildren(this.remplissage, ...this.bords)
    o.calque.style.opacity = '0'
  }

  demarrer(): void {
    const c = this.o.conteneur
    document.getSelection()?.removeAllRanges()
    const options = { capture: true }
    const surBas = (e: PointerEvent): void => this.surBas(e)
    const surMouvement = (e: PointerEvent): void => this.surMouvement(e)
    const surHaut = (e: PointerEvent): void => this.surHaut(e)
    const surPerte = (): void => this.abandonnerTrace()
    const surDefilement = (): void => this.planifier()
    const surRoulette = (e: WheelEvent): void => {
      if (!e.ctrlKey) return
      e.preventDefault()
      e.stopImmediatePropagation()
    }
    const surTouche = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopPropagation()
      this.o.surAnnuler()
    }
    c.addEventListener('pointerdown', surBas, options)
    c.addEventListener('pointermove', surMouvement, options)
    c.addEventListener('pointerup', surHaut, options)
    c.addEventListener('pointercancel', surPerte, options)
    c.addEventListener('lostpointercapture', surPerte, options)
    c.addEventListener('scroll', surDefilement, { passive: true })
    c.addEventListener('wheel', surRoulette, { capture: true, passive: false })
    window.addEventListener('keydown', surTouche, options)
    this.nettoyages.push(() => {
      c.removeEventListener('pointerdown', surBas, options)
      c.removeEventListener('pointermove', surMouvement, options)
      c.removeEventListener('pointerup', surHaut, options)
      c.removeEventListener('pointercancel', surPerte, options)
      c.removeEventListener('lostpointercapture', surPerte, options)
      c.removeEventListener('scroll', surDefilement)
      c.removeEventListener('wheel', surRoulette, { capture: true })
      window.removeEventListener('keydown', surTouche, options)
    })
  }

  arreter(): void {
    cancelAnimationFrame(this.image)
    this.image = 0
    for (const n of this.nettoyages) n()
    this.nettoyages.length = 0
    this.trace = null
    this.o.calque.style.opacity = '0'
    this.o.calque.replaceChildren()
  }

  // ============================================================================================ interne

  private surBas(e: PointerEvent): void {
    if (e.button !== 0 || this.trace) return
    const c = this.o.conteneur
    const r = c.getBoundingClientRect()
    // Clic sur une barre de défilement : laissé au navigateur.
    if (e.clientX - r.left >= c.clientWidth || e.clientY - r.top >= c.clientHeight) return
    e.preventDefault()
    e.stopPropagation()
    const depart = pointFeuille(e.clientX, e.clientY, this.o.feuille.getBoundingClientRect())
    const page = this.o.moteur.pageEn(depart.y)
    const place = page >= 0 ? this.o.moteur.placePage(page) : null
    if (!place) return
    c.setPointerCapture(e.pointerId)
    this.trace = { pointeur: e.pointerId, page, place, depart, clientX: e.clientX, clientY: e.clientY }
    this.planifier()
  }

  private surMouvement(e: PointerEvent): void {
    const t = this.trace
    if (!t || e.pointerId !== t.pointeur) return
    t.clientX = e.clientX
    t.clientY = e.clientY
    this.planifier()
  }

  private surHaut(e: PointerEvent): void {
    const t = this.trace
    if (!t || e.pointerId !== t.pointeur) return
    e.preventDefault()
    e.stopPropagation()
    t.clientX = e.clientX
    t.clientY = e.clientY
    const rect = this.rectActuel(t)
    this.trace = null
    if (this.o.conteneur.hasPointerCapture(e.pointerId)) this.o.conteneur.releasePointerCapture(e.pointerId)
    const taille = this.o.moteur.taillePage(t.page)
    const zone = taille ? zoneDansPage(rect, t.place, taille) : null
    if (!zone) {
      // Simple clic ou zone minuscule : l'outil reste actif.
      this.o.calque.style.opacity = '0'
      return
    }
    this.o.surZone(t.page, zone)
  }

  private abandonnerTrace(): void {
    if (!this.trace) return
    this.trace = null
    this.o.calque.style.opacity = '0'
  }

  private rectActuel(t: Trace): Rect {
    const p = pointFeuille(t.clientX, t.clientY, this.o.feuille.getBoundingClientRect())
    return rectDepuisPoints(t.depart.x, t.depart.y, p.x, p.y)
  }

  private planifier(): void {
    if (this.image) return
    this.image = requestAnimationFrame(this.dessiner)
  }

  private readonly dessiner = (): void => {
    this.image = 0
    const t = this.trace
    if (!t) return
    const r = intersection(this.rectActuel(t), rectPage(t.place))
    const calque = this.o.calque
    if (!r) {
      calque.style.opacity = '0'
      return
    }
    // Calque et feuille ont la même origine dans le conteneur de défilement.
    const x = r.x + this.o.feuille.offsetLeft
    const y = r.y + this.o.feuille.offsetTop
    this.remplissage.style.transform = `translate(${x}px, ${y}px) scale(${r.width}, ${r.height})`
    const [haut, bas, gauche, droite] = this.bords
    haut.style.transform = `translate(${x}px, ${y}px) scaleX(${r.width})`
    bas.style.transform = `translate(${x}px, ${y + r.height - 1}px) scaleX(${r.width})`
    gauche.style.transform = `translate(${x}px, ${y}px) scaleY(${r.height})`
    droite.style.transform = `translate(${x + r.width - 1}px, ${y}px) scaleY(${r.height})`
    calque.style.opacity = '1'
  }
}
