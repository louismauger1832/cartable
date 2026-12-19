import { useEffect, useLayoutEffect, useRef } from 'react'
import { Crosshair } from 'lucide-react'
import type { Terme } from '../logique/suites/contrat'
import { formaterNombre } from '../fonctions/affichage'
import {
  bornes,
  deplacer,
  echantillonnerSecours,
  facteurMolette,
  formaterGraduation,
  graduations,
  net,
  pasPourEchelle,
  placerEtiquette,
  polylignes,
  subdivisions,
  versEcranX,
  versEcranY,
  versMondeX,
  versMondeY,
  zoomer,
  type Vue
} from '../fonctions/vue'
import { cadreNuage, cadreToile, indiceProche, traitsEcran, vueAjustee, vueIsotrope } from './cadrage'
import { formaterTerme, indice } from './presentation'

export type ModeGraphe = 'nuage' | 'toile'

/** Teintes : la suite (comme f dans Fonctions), l'escalier et la limite (sable des solutions), les points fixes. */
export const COULEUR_SUITE = '#8fa8d8'
export const COULEUR_ESCALIER = '#c2a878'
export const COULEUR_POINTS_FIXES = '#7ed4c9'

interface Props {
  mode: ModeGraphe
  termes: Terme[]
  /** Limite finie, tracée en pointillé sur le nuage ; null : rien. */
  limite: number | null
  /** f de uₙ₊₁ = f(uₙ) (toile) ; null : pas de toile. */
  f: ((x: number) => number) | null
  /** Points de l'escalier [x0, y0, x1, y1…]. */
  toile: ArrayLike<number> | null
  pointsFixes: number[]
  /** Change quand la suite, le nombre de termes ou le mode changent : la vue se recadre sur les nouvelles données. */
  cle: string
}

const POLICE_GRADUATIONS = '11px "Cascadia Code", Consolas, monospace'
const HAUTEUR_GRADUATION = 13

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

function tracer(ctx: CanvasRenderingContext2D, points: number[]): void {
  ctx.beginPath()
  ctx.moveTo(points[0], points[1])
  for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1])
}

function evaluerSur(f: (x: number) => number, x: number): number {
  try {
    const y = f(x)
    return Number.isFinite(y) ? y : NaN
  } catch {
    return NaN
  }
}

/**
 * Graphe de la suite sur canvas : nuage de points (n ; uₙ) ou toile d'araignée (courbe de f, droite y = x, escalier).
 * Même pipeline 240 Hz que le graphe de J5a : vue et curseur dans des refs, redessin en requestAnimationFrame
 * seulement quand la vue, la taille ou les données changent ; point suivi et coordonnées en transform / textContent.
 */
export function GrapheSuite(props: Props): React.JSX.Element {
  const zoneRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const pointRef = useRef<HTMLSpanElement>(null)
  const coordRef = useRef<HTMLDivElement>(null)

  const vueRef = useRef<Vue | null>(null)
  const tailleRef = useRef({ l: 0, h: 0, dpr: 1 })
  const sourisRef = useRef<{ x: number; y: number } | null>(null)
  const glisseRef = useRef<{ id: number; x: number; y: number } | null>(null)
  const donneesRef = useRef<Props>(props)
  const cleRef = useRef<string | null>(null)
  const paletteRef = useRef<Palette | null>(null)
  const imageRef = useRef(0)
  const saleRef = useRef({ vue: true, curseur: true })

  /** Vue cadrée sur les données (nuage : termes et limite ; toile : termes et points fixes, même échelle). */
  const vueCadree = (): Vue | null => {
    const { l, h } = tailleRef.current
    if (l < 2 || h < 2) return null
    const d = donneesRef.current
    if (d.mode === 'toile') {
      const c = cadreToile(d.termes, d.pointsFixes)
      return c ? vueIsotrope(c, l, h, 0.1) : vueIsotrope({ xMin: -1, xMax: 1, yMin: -1, yMax: 1 }, l, h)
    }
    const c = cadreNuage(d.termes, d.limite)
    return c ? vueAjustee(c, l, h, 0.08) : vueAjustee({ xMin: -0.5, xMax: 9.5, yMin: -1, yMax: 1 }, l, h)
  }

  // ---------- Dessin ----------

  const dessiner = (): void => {
    const canvas = canvasRef.current
    const zone = zoneRef.current
    if (!canvas || !zone) return
    const { l, h } = tailleRef.current
    if (l < 2 || h < 2) return
    if (!vueRef.current) vueRef.current = vueCadree()
    const v = vueRef.current
    if (!v) return
    const dpr = window.devicePixelRatio || 1
    const largeurPhys = Math.round(l * dpr)
    const hauteurPhys = Math.round(h * dpr)
    if (canvas.width !== largeurPhys || canvas.height !== hauteurPhys || tailleRef.current.dpr !== dpr) {
      canvas.width = largeurPhys
      canvas.height = hauteurPhys
      tailleRef.current.dpr = dpr
    }
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const pal = (paletteRef.current ??= lirePalette(zone))
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, l, h)

    const b = bornes(v, l, h)
    const pasX = pasPourEchelle(v.ux)
    const pasY = pasPourEchelle(v.uy)
    const d = donneesRef.current

    // Grilles.
    ctx.lineWidth = 1 / dpr
    const grilleX = (pas: number, couleur: string): void => {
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
    // Nuage : pas de grille fine en x sous l'unité (les rangs sont entiers).
    if (d.mode === 'toile' || pasX > 1) grilleX(pasX / subdivisions(pasX), pal.grilleFine)
    grilleY(pasY / subdivisions(pasY), pal.grilleFine)
    grilleX(pasX, pal.grille)
    grilleY(pasY, pal.grille)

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

    const disque = (x: number, y: number, r: number, couleur: string): void => {
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.fillStyle = couleur
      ctx.fill()
      ctx.lineWidth = 1.5
      ctx.strokeStyle = pal.fond
      ctx.stroke()
    }

    if (d.mode === 'nuage') {
      // Limite finie : droite horizontale en pointillé.
      if (d.limite !== null) {
        const py = versEcranY(v, d.limite, h)
        if (py >= -2 && py <= h + 2) {
          ctx.strokeStyle = COULEUR_ESCALIER
          ctx.globalAlpha = 0.75
          ctx.setLineDash([5, 5])
          ctx.lineWidth = 1.25
          ctx.beginPath()
          ctx.moveTo(0, net(py, dpr))
          ctx.lineTo(l, net(py, dpr))
          ctx.stroke()
          ctx.setLineDash([])
          ctx.globalAlpha = 1
        }
      }
      // Points (n ; uₙ) ; plus petits quand ils se touchent.
      const r = Math.max(1.75, Math.min(4, v.ux * 0.3))
      for (const t of d.termes) {
        if (!Number.isFinite(t.valeur)) continue
        const px = versEcranX(v, t.n, l)
        const py = versEcranY(v, t.valeur, h)
        if (px < -6 || px > l + 6 || py < -6 || py > h + 6) continue
        disque(px, py, r, COULEUR_SUITE)
      }
    } else {
      // Droite y = x.
      ctx.strokeStyle = pal.axe
      ctx.lineWidth = 1.25
      ctx.setLineDash([6, 5])
      ctx.beginPath()
      ctx.moveTo(versEcranX(v, b.xMin, l), versEcranY(v, b.xMin, h))
      ctx.lineTo(versEcranX(v, b.xMax, l), versEcranY(v, b.xMax, h))
      ctx.stroke()
      ctx.setLineDash([])

      // Courbe de f.
      ctx.lineJoin = 'round'
      ctx.lineCap = 'round'
      if (d.f) {
        const f = d.f
        const n = Math.min(4000, Math.max(200, Math.ceil(l * Math.min(dpr, 2))))
        ctx.lineWidth = 2
        ctx.strokeStyle = COULEUR_SUITE
        for (const t of polylignes(echantillonnerSecours(f, b.xMin, b.xMax, n), v, l, h)) {
          tracer(ctx, t)
          ctx.stroke()
        }
      }

      // Escalier.
      if (d.toile && d.toile.length >= 4) {
        ctx.lineWidth = 1.5
        ctx.strokeStyle = COULEUR_ESCALIER
        for (const t of traitsEcran(d.toile, v, l, h)) {
          tracer(ctx, t)
          ctx.stroke()
        }
        // Termes sur l'axe des abscisses (u0, u1, u2…).
        ctx.fillStyle = COULEUR_ESCALIER
        for (const t of d.termes) {
          if (!Number.isFinite(t.valeur)) continue
          const px = versEcranX(v, t.valeur, l)
          if (px < -4 || px > l + 4 || oy < -4 || oy > h + 4) continue
          ctx.globalAlpha = 0.85
          ctx.beginPath()
          ctx.arc(px, oy, 2.5, 0, Math.PI * 2)
          ctx.fill()
        }
        ctx.globalAlpha = 1
      }

      // Points fixes, sur y = x.
      for (const p of d.pointsFixes) {
        const px = versEcranX(v, p, l)
        const py = versEcranY(v, p, h)
        if (!Number.isFinite(px) || px < -6 || px > l + 6 || py < -6 || py > h + 6) continue
        disque(px, py, 4.5, COULEUR_POINTS_FIXES)
      }
    }

    // Graduations.
    ctx.font = POLICE_GRADUATIONS
    ctx.fillStyle = pal.texte
    ctx.lineWidth = 3
    ctx.strokeStyle = pal.fond
    ctx.lineJoin = 'round'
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
    const d = donneesRef.current
    const x = versMondeX(v, s.x, l)
    let texte = `x = ${formaterNombre(x, 4)}   y = ${formaterNombre(versMondeY(v, s.y, h), 4)}`
    let cible: { px: number; py: number; couleur: string } | null = null
    if (d.mode === 'nuage') {
      const i = indiceProche(d.termes, x)
      if (i >= 0) {
        const t = d.termes[i]
        texte = `n = ${t.n}   u${indice(t.n)} = ${Number.isFinite(t.valeur) ? formaterTerme(t.valeur) : 'n’existe pas'}`
        if (Number.isFinite(t.valeur)) cible = { px: versEcranX(v, t.n, l), py: versEcranY(v, t.valeur, h), couleur: COULEUR_SUITE }
      }
    } else if (d.f) {
      const y = evaluerSur(d.f, x)
      if (Number.isFinite(y)) {
        texte = `x = ${formaterNombre(x, 4)}   f(x) = ${formaterNombre(y, 5)}`
        cible = { px: s.x, py: versEcranY(v, y, h), couleur: COULEUR_SUITE }
      } else texte = `x = ${formaterNombre(x, 4)}   f(x) non définie`
    }
    let visible = false
    if (cible && cible.py >= -6 && cible.py <= h + 6 && cible.px >= -6 && cible.px <= l + 6) {
      point.style.transform = `translate(${cible.px}px, ${cible.py}px)`
      point.style.backgroundColor = cible.couleur
      visible = true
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
    const v = vueCadree()
    if (v) vueRef.current = v
    planifier(true, true)
  }

  // Nouvelles données : un redessin ; nouvelle clé (autre suite, autre mode) : recadrage.
  useLayoutEffect(() => {
    donneesRef.current = props
    if (cleRef.current !== props.cle) {
      cleRef.current = props.cle
      vueRef.current = vueCadree()
    }
    planifier(true, true)
  })

  useEffect(() => {
    const zone = zoneRef.current
    const canvas = canvasRef.current
    if (!zone || !canvas) return
    const obs = new ResizeObserver((entrees) => {
      const r = entrees[0].contentRect
      tailleRef.current = { ...tailleRef.current, l: r.width, h: r.height }
      // Première taille connue (onglet affiché) : cadrage sur les données.
      if (!vueRef.current) vueRef.current = vueCadree()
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

  const position = (e: React.PointerEvent): { x: number; y: number } => ({ x: e.nativeEvent.offsetX, y: e.nativeEvent.offsetY })

  const surAppui = (e: React.PointerEvent<HTMLCanvasElement>): void => {
    if (e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    glisseRef.current = { id: e.pointerId, ...position(e) }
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
    else if (e.key === '0' || e.key === 'Home') suivante = vueCadree()
    if (!suivante) return
    e.preventDefault()
    vueRef.current = suivante
    planifier(true, true)
  }

  const libelle =
    props.mode === 'toile'
      ? 'Toile d’araignée : courbe de f, droite y = x et escalier des termes. Molette : zoom ; glisser : déplacer ; flèches, + et − au clavier ; 0 : recentrer.'
      : 'Nuage de points (n ; uₙ). Molette : zoom ; glisser : déplacer ; flèches, + et − au clavier ; 0 : recentrer.'

  return (
    <div className="fx-graphe-zone" ref={zoneRef}>
      <canvas
        ref={canvasRef}
        className="fx-canvas"
        tabIndex={0}
        aria-label={libelle}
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
      <button type="button" className="calc-bouton-icone fx-recentrer" onClick={recentrer} title="Recentrer sur les termes (double-clic ou touche 0)" aria-label="Recentrer le graphe">
        <Crosshair size={15} strokeWidth={1.8} />
      </button>
    </div>
  )
}
