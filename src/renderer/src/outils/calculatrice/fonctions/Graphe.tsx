import { useEffect, useLayoutEffect, useRef } from 'react'
import { Crosshair } from 'lucide-react'
import type { Expression, Intersection, Intervalle } from '../logique/fonctions/contrat'
import { bandes } from './selectionEquation'
import { echantillonner } from '../logique/fonctions/moteur'
import { formaterNombre } from './affichage'
import {
  bornes,
  contourAire,
  deplacer,
  echantillonnerSecours,
  facteurMolette,
  formaterGraduation,
  graduations,
  intervalleAire,
  net,
  pasPourEchelle,
  placerEtiquette,
  polylignes,
  subdivisions,
  versEcranX,
  versEcranY,
  versMondeX,
  versMondeY,
  vueRecentree,
  zoomer,
  type Vue
} from './vue'

export interface Courbe {
  nom: string
  couleur: string
  f: Expression
}

export interface Aire {
  f: Expression
  a: number
  b: number
  couleur: string
}

interface Props {
  courbes: Courbe[]
  aire: Aire | null
  /** Index (dans `courbes`) de la courbe suivie par le point du curseur ; -1 : aucune. */
  suivie: number
  /** Équation / inéquation choisie : points d'intersection et intervalles solutions ; null : rien à marquer. */
  equation: MarquesEquation | null
}

export interface MarquesEquation {
  points: Intersection[]
  intervalles: Intervalle[]
  couleur: string
}

const POLICE_GRADUATIONS = '11px "Cascadia Code", Consolas, monospace'
/** Hauteur occupée par une graduation de l'axe des y (police 11 px + liseré). */
const HAUTEUR_GRADUATION = 13

/** Couleurs lues une fois dans les variables du thème (le canvas ne connaît pas les var(--…)). */
interface Palette {
  grilleFine: string
  grille: string
  axe: string
  texte: string
  fond: string
}

function lirePalette(el: HTMLElement): Palette {
  const s = getComputedStyle(el)
  const v = (nom: string, defaut: string): string => s.getPropertyValue(nom).trim() || defaut
  return {
    grilleFine: 'rgba(255, 255, 255, 0.035)',
    grille: 'rgba(255, 255, 255, 0.075)',
    axe: 'rgba(230, 232, 235, 0.42)',
    texte: v('--texte-3', '#808895'),
    fond: v('--carte', '#16181c')
  }
}

/** Motif de hachures (diagonales) à la résolution physique de l'écran. */
function motifHachures(ctx: CanvasRenderingContext2D, couleur: string, dpr: number): CanvasPattern | null {
  const cote = Math.max(1, Math.round(8 * dpr))
  const c = document.createElement('canvas')
  c.width = cote
  c.height = cote
  const g = c.getContext('2d')
  if (!g) return null
  g.strokeStyle = couleur
  g.globalAlpha = 0.55
  g.lineWidth = Math.max(1, dpr)
  g.beginPath()
  // Diagonale et ses deux prolongements pour un motif sans coupure aux coins.
  g.moveTo(-1, cote + 1)
  g.lineTo(cote + 1, -1)
  g.moveTo(-1, 1)
  g.lineTo(1, -1)
  g.moveTo(cote - 1, cote + 1)
  g.lineTo(cote + 1, cote - 1)
  g.stroke()
  const motif = ctx.createPattern(c, 'repeat')
  motif?.setTransform(new DOMMatrix().scale(1 / dpr))
  return motif
}

function tracer(ctx: CanvasRenderingContext2D, points: number[], fermer = false): void {
  ctx.beginPath()
  ctx.moveTo(points[0], points[1])
  for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1])
  if (fermer) ctx.closePath()
}

function points(f: Expression, xMin: number, xMax: number, n: number): ArrayLike<number> {
  try {
    return echantillonner(f, xMin, xMax, n)
  } catch {
    return echantillonnerSecours((x) => f.evaluer(x), xMin, xMax, n)
  }
}

/**
 * Graphe sur canvas. 240 Hz : la vue et la position du curseur vivent dans des refs ; le canvas n'est redessiné
 * (en requestAnimationFrame) que lorsque la vue, la taille ou les courbes changent ; le point suivi et les
 * coordonnées du curseur bougent en transform / textContent, sans redessin ni setState.
 */
export function Graphe({ courbes, aire, suivie, equation }: Props): React.JSX.Element {
  const zoneRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const pointRef = useRef<HTMLSpanElement>(null)
  const coordRef = useRef<HTMLDivElement>(null)

  const vueRef = useRef<Vue | null>(null)
  const tailleRef = useRef({ l: 0, h: 0, dpr: 1 })
  const sourisRef = useRef<{ x: number; y: number } | null>(null)
  const glisseRef = useRef<{ id: number; x: number; y: number } | null>(null)
  const donneesRef = useRef<Props>({ courbes, aire, suivie, equation })
  const paletteRef = useRef<Palette | null>(null)
  const motifsRef = useRef(new Map<string, CanvasPattern | null>())
  const imageRef = useRef(0)
  const saleRef = useRef({ vue: true, curseur: true })

  // ---------- Dessin ----------

  const dessiner = (): void => {
    const canvas = canvasRef.current
    const zone = zoneRef.current
    const v = vueRef.current
    if (!canvas || !zone || !v) return
    const { l, h } = tailleRef.current
    if (l < 2 || h < 2) return
    const dpr = window.devicePixelRatio || 1
    const largeurPhys = Math.round(l * dpr)
    const hauteurPhys = Math.round(h * dpr)
    if (canvas.width !== largeurPhys || canvas.height !== hauteurPhys || tailleRef.current.dpr !== dpr) {
      canvas.width = largeurPhys
      canvas.height = hauteurPhys
      tailleRef.current.dpr = dpr
      motifsRef.current.clear()
    }
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const pal = (paletteRef.current ??= lirePalette(zone))
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, l, h)

    const b = bornes(v, l, h)
    const pasX = pasPourEchelle(v.ux)
    const pasY = pasPourEchelle(v.uy)

    // Grille fine puis grille principale.
    ctx.lineWidth = 1 / dpr
    const grille = (pas: number, couleur: string): void => {
      ctx.strokeStyle = couleur
      ctx.beginPath()
      for (const gx of graduations(b.xMin, b.xMax, pas)) {
        const px = net(versEcranX(v, gx, l), dpr)
        ctx.moveTo(px, 0)
        ctx.lineTo(px, h)
      }
      ctx.stroke()
    }
    const grilleY = (pas: number, couleur: string): void => {
      ctx.strokeStyle = couleur
      ctx.beginPath()
      for (const gy of graduations(b.yMin, b.yMax, pas)) {
        const py = net(versEcranY(v, gy, h), dpr)
        ctx.moveTo(0, py)
        ctx.lineTo(l, py)
      }
      ctx.stroke()
    }
    grille(pasX / subdivisions(pasX), pal.grilleFine)
    grilleY(pasY / subdivisions(pasY), pal.grilleFine)
    grille(pasX, pal.grille)
    grilleY(pasY, pal.grille)

    // Aire hachurée de l'intégrale (sous les courbes).
    const d = donneesRef.current
    // Borne infinie (J5c) : l'aire est rognée à la fenêtre visible (intervalleAire), sans trait pointillé à l'infini.
    const morceau = d.aire ? intervalleAire(d.aire.a, d.aire.b, b.xMin, b.xMax) : null
    if (d.aire && morceau) {
      const { f, a, b: bb, couleur } = d.aire
      const contour = contourAire((x) => f.evaluer(x), morceau[0], morceau[1], v, l, h)
      let motif = motifsRef.current.get(couleur)
      if (motif === undefined) {
        motif = motifHachures(ctx, couleur, dpr)
        motifsRef.current.set(couleur, motif)
      }
      tracer(ctx, contour, true)
      ctx.globalAlpha = 0.12
      ctx.fillStyle = couleur
      ctx.fill()
      ctx.globalAlpha = 1
      if (motif) {
        ctx.fillStyle = motif
        ctx.fill()
      }
      ctx.strokeStyle = couleur
      ctx.globalAlpha = 0.7
      ctx.setLineDash([4, 4])
      ctx.lineWidth = 1
      for (const x of [a, bb]) {
        if (!Number.isFinite(x)) continue
        const px = net(versEcranX(v, x, l), dpr)
        ctx.beginPath()
        ctx.moveTo(px, 0)
        ctx.lineTo(px, h)
        ctx.stroke()
      }
      ctx.setLineDash([])
      ctx.globalAlpha = 1
    }

    // Axes.
    ctx.strokeStyle = pal.axe
    ctx.lineWidth = 1 / dpr
    const ox = versEcranX(v, 0, l)
    const oy = versEcranY(v, 0, h)
    ctx.beginPath()
    if (oy >= 0 && oy <= h) {
      ctx.moveTo(0, net(oy, dpr))
      ctx.lineTo(l, net(oy, dpr))
    }
    if (ox >= 0 && ox <= l) {
      ctx.moveTo(net(ox, dpr), 0)
      ctx.lineTo(net(ox, dpr), h)
    }
    ctx.stroke()

    // Inéquation : intervalles solutions en bande sur l'axe des x (teinte légère sur toute la hauteur + bande à l'axe).
    const eq = d.equation
    const yAxe = Math.min(h - 7, Math.max(7, oy))
    const listeBandes = eq ? bandes(eq.intervalles, v, l) : []
    if (eq && listeBandes.length > 0) {
      ctx.fillStyle = eq.couleur
      for (const bd of listeBandes) {
        ctx.globalAlpha = 0.07
        ctx.fillRect(bd.x0, 0, bd.x1 - bd.x0, h)
        ctx.globalAlpha = 0.6
        ctx.fillRect(bd.x0, yAxe - 3, bd.x1 - bd.x0, 6)
      }
      ctx.globalAlpha = 1
    }

    // Courbes.
    const n = Math.min(4000, Math.max(200, Math.ceil(l * Math.min(dpr, 2))))
    ctx.lineWidth = 2
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    d.courbes.forEach((c) => {
      const traits = polylignes(points(c.f, b.xMin, b.xMax, n), v, l, h)
      ctx.strokeStyle = c.couleur
      for (const t of traits) {
        tracer(ctx, t)
        ctx.stroke()
      }
    })

    // Bords des intervalles (point plein : inclus ; creux : exclu) et points d'intersection, au-dessus des courbes.
    if (eq) {
      const disque = (x: number, y: number, r: number, plein: boolean): void => {
        ctx.beginPath()
        ctx.arc(x, y, r, 0, Math.PI * 2)
        ctx.fillStyle = plein ? eq.couleur : pal.fond
        ctx.fill()
        ctx.lineWidth = plein ? 2 : 1.75
        ctx.strokeStyle = plein ? pal.fond : eq.couleur
        ctx.stroke()
      }
      for (const bd of listeBandes) {
        if (bd.bordGauche) disque(bd.x0, yAxe, 4, bd.bordGauche === 'inclus')
        if (bd.bordDroit) disque(bd.x1, yAxe, 4, bd.bordDroit === 'inclus')
      }
      for (const p of eq.points) {
        const px = versEcranX(v, p.x, l)
        const py = versEcranY(v, p.y, h)
        if (!Number.isFinite(px) || !Number.isFinite(py) || px < -6 || px > l + 6 || py < -6 || py > h + 6) continue
        disque(px, py, 5, true)
      }
    }

    // Graduations (sur un liseré de fond pour rester lisibles au-dessus des courbes).
    ctx.font = POLICE_GRADUATIONS
    ctx.fillStyle = pal.texte
    ctx.lineWidth = 3
    ctx.strokeStyle = pal.fond
    ctx.lineJoin = 'round'
    // Aucune étiquette coupée : décalée vers l'intérieur au bord, omise si elle ne tient pas (placerEtiquette).
    const yTexte = Math.min(h - 6, Math.max(14, oy + 15))
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    for (const gx of graduations(b.xMin, b.xMax, pasX)) {
      if (gx === 0) continue
      const t = formaterGraduation(gx, pasX)
      const debut = placerEtiquette(versEcranX(v, gx, l), ctx.measureText(t).width, l)
      if (debut === null) continue
      ctx.strokeText(t, debut, yTexte)
      ctx.fillText(t, debut, yTexte)
    }
    const aGauche = ox > 40
    ctx.textBaseline = 'middle'
    for (const gy of graduations(b.yMin, b.yMax, pasY)) {
      if (gy === 0) continue
      const t = formaterGraduation(gy, pasY)
      const haut = placerEtiquette(versEcranY(v, gy, h), HAUTEUR_GRADUATION, h)
      if (haut === null) continue
      const w = ctx.measureText(t).width
      // À gauche de l'axe s'il y a la place, sinon à droite ; toujours dans le canvas.
      const voulu = aGauche && ox - 6 - w >= 3 ? ox - 6 - w : ox + 6
      const debut = placerEtiquette(voulu + w / 2, w, l)
      if (debut === null) continue
      const py = haut + HAUTEUR_GRADUATION / 2
      ctx.strokeText(t, debut, py)
      ctx.fillText(t, debut, py)
    }
    if (ox > 0 && ox < l && oy > 0 && oy < h) {
      ctx.textAlign = 'right'
      ctx.textBaseline = 'alphabetic'
      ctx.strokeText('0', ox - 5, oy + 15)
      ctx.fillText('0', ox - 5, oy + 15)
    }
  }

  /** Point suivi et coordonnées : transform et textContent seulement. */
  const placerCurseur = (): void => {
    const point = pointRef.current
    const coord = coordRef.current
    const v = vueRef.current
    if (!point || !coord || !v) return
    const s = sourisRef.current
    const { l, h } = tailleRef.current
    if (!s || glisseRef.current) {
      point.style.opacity = '0'
      coord.style.opacity = '0'
      return
    }
    const x = versMondeX(v, s.x, l)
    const d = donneesRef.current
    const c = d.suivie >= 0 ? d.courbes[d.suivie] : undefined
    let texte = `x = ${formaterNombre(x, 4)}   y = ${formaterNombre(versMondeY(v, s.y, h), 4)}`
    let visible = false
    if (c) {
      let y = NaN
      try {
        y = c.f.evaluer(x)
      } catch {
        y = NaN
      }
      if (Number.isFinite(y)) {
        const py = versEcranY(v, y, h)
        texte = `x = ${formaterNombre(x, 4)}   ${c.nom}(x) = ${formaterNombre(y, 5)}`
        if (py >= -6 && py <= h + 6) {
          point.style.transform = `translate(${s.x}px, ${py}px)`
          point.style.backgroundColor = c.couleur
          visible = true
        }
      } else texte = `x = ${formaterNombre(x, 4)}   ${c.nom}(x) non définie`
    }
    point.style.opacity = visible ? '1' : '0'
    coord.textContent = texte
    coord.style.opacity = '1'
  }

  const planifier = (vue: boolean, curseur: boolean): void => {
    if (vue) saleRef.current.vue = true
    if (curseur) saleRef.current.curseur = true
    if (imageRef.current) return
    imageRef.current = requestAnimationFrame(() => {
      imageRef.current = 0
      const sale = saleRef.current
      if (sale.vue) dessiner()
      if (sale.vue || sale.curseur) placerCurseur()
      sale.vue = false
      sale.curseur = false
    })
  }

  const recentrer = (): void => {
    vueRef.current = vueRecentree(tailleRef.current.l)
    planifier(true, true)
  }

  // Nouvelles courbes, aire ou courbe suivie : un redessin.
  useLayoutEffect(() => {
    donneesRef.current = { courbes, aire, suivie, equation }
    planifier(true, true)
  })

  // Taille (ResizeObserver), molette (non passive), changement d'écran (devicePixelRatio).
  useEffect(() => {
    const zone = zoneRef.current
    const canvas = canvasRef.current
    if (!zone || !canvas) return
    const obs = new ResizeObserver((entrees) => {
      const r = entrees[0].contentRect
      const avant = tailleRef.current
      // Première taille connue : vue par défaut. Ensuite le centre reste au centre, l'échelle ne change pas.
      if (!vueRef.current && r.width > 1) vueRef.current = vueRecentree(r.width)
      tailleRef.current = { ...avant, l: r.width, h: r.height }
      planifier(true, true)
    })
    obs.observe(zone)

    const molette = (e: WheelEvent): void => {
      const v = vueRef.current
      if (!v) return
      e.preventDefault()
      const delta = e.deltaY !== 0 ? e.deltaY : e.deltaX
      const axes = e.shiftKey ? 'x' : e.altKey ? 'y' : 'xy'
      vueRef.current = zoomer(v, facteurMolette(delta, e.deltaMode), e.offsetX, e.offsetY, tailleRef.current.l, tailleRef.current.h, axes)
      planifier(true, true)
    }
    canvas.addEventListener('wheel', molette, { passive: false })

    let requete: MediaQueryList | null = null
    const surDpr = (): void => {
      planifier(true, false)
      ecouterDpr()
    }
    const ecouterDpr = (): void => {
      requete?.removeEventListener('change', surDpr)
      requete = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`)
      requete.addEventListener('change', surDpr, { once: true })
    }
    ecouterDpr()

    return () => {
      obs.disconnect()
      canvas.removeEventListener('wheel', molette)
      requete?.removeEventListener('change', surDpr)
      if (imageRef.current) cancelAnimationFrame(imageRef.current)
      imageRef.current = 0
    }
  }, [])

  // ---------- Souris et clavier ----------

  /** Position dans le canvas (offsetX/offsetY : aucun calcul de mise en page à chaque mouvement). */
  const position = (e: React.PointerEvent | React.MouseEvent): { x: number; y: number } => ({ x: e.nativeEvent.offsetX, y: e.nativeEvent.offsetY })

  const surAppui = (e: React.PointerEvent<HTMLCanvasElement>): void => {
    if (e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const p = position(e)
    glisseRef.current = { id: e.pointerId, ...p }
    e.currentTarget.classList.add('glisse')
    planifier(false, true)
  }

  const surMouvement = (e: React.PointerEvent<HTMLCanvasElement>): void => {
    const p = position(e)
    sourisRef.current = p
    const g = glisseRef.current
    if (g && g.id === e.pointerId && vueRef.current) {
      vueRef.current = deplacer(vueRef.current, p.x - g.x, p.y - g.y)
      g.x = p.x
      g.y = p.y
      planifier(true, true)
    } else planifier(false, true)
  }

  const surRelache = (e: React.PointerEvent<HTMLCanvasElement>): void => {
    if (glisseRef.current?.id !== e.pointerId) return
    glisseRef.current = null
    e.currentTarget.classList.remove('glisse')
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
    planifier(false, true)
  }

  const surSortie = (): void => {
    if (glisseRef.current) return
    sourisRef.current = null
    planifier(false, true)
  }

  const surTouche = (e: React.KeyboardEvent<HTMLCanvasElement>): void => {
    const v = vueRef.current
    if (!v) return
    const { l, h } = tailleRef.current
    const pas = 40
    let suivante: Vue | null = null
    if (e.key === 'ArrowLeft') suivante = deplacer(v, pas, 0)
    else if (e.key === 'ArrowRight') suivante = deplacer(v, -pas, 0)
    else if (e.key === 'ArrowUp') suivante = deplacer(v, 0, pas)
    else if (e.key === 'ArrowDown') suivante = deplacer(v, 0, -pas)
    else if (e.key === '+' || e.key === '=') suivante = zoomer(v, 1.25, l / 2, h / 2, l, h)
    else if (e.key === '-') suivante = zoomer(v, 0.8, l / 2, h / 2, l, h)
    else if (e.key === '0' || e.key === 'Home') suivante = vueRecentree(l)
    if (!suivante) return
    e.preventDefault()
    vueRef.current = suivante
    planifier(true, true)
  }

  return (
    <div className="fx-graphe-zone" ref={zoneRef}>
      <canvas
        ref={canvasRef}
        className="fx-canvas"
        tabIndex={0}
        aria-label="Graphe des fonctions. Molette : zoom ; glisser : déplacer ; flèches, + et − au clavier ; 0 : recentrer."
        onPointerDown={surAppui}
        onPointerMove={surMouvement}
        onPointerUp={surRelache}
        onPointerCancel={surRelache}
        onPointerLeave={surSortie}
        onDoubleClick={recentrer}
        onKeyDown={surTouche}
      />
      <span className="fx-point-suivi" ref={pointRef} aria-hidden />
      <div className="fx-coordonnees" ref={coordRef} aria-hidden />
      <button type="button" className="calc-bouton-icone fx-recentrer" onClick={recentrer} title="Recentrer (double-clic ou touche 0)" aria-label="Recentrer le graphe">
        <Crosshair size={15} strokeWidth={1.8} />
      </button>
    </div>
  )
}
