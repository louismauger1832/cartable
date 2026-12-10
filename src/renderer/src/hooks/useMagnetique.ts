import { useEffect, useRef, type RefObject } from 'react'
import { useMotionValue, useSpring, type MotionValue } from 'motion/react'

/**
 * Effet magnétique : l'élément est attiré vers le curseur quand celui-ci passe à moins de `RAYON` px de son
 * centre (déplacement max `MAX` px), puis revient à ressort. Un seul écouteur global pour tous les éléments,
 * aucune mise à jour d'état React : seules des valeurs motion (transform) changent.
 */
const RAYON = 40
const MAX = 6
// u·(1−u²) culmine à u = 1/√3 ; on normalise pour atteindre MAX à ce point, et 0 au centre comme au bord.
const PIC = (1 / Math.sqrt(3)) * (1 - 1 / 3)

interface Aimant {
  el: HTMLElement
  x: MotionValue<number>
  y: MotionValue<number>
}

const aimants = new Set<Aimant>()
let ecoute = false

function surMouvement(e: PointerEvent): void {
  for (const a of aimants) {
    const r = a.el.getBoundingClientRect()
    const dx = e.clientX - (r.left + r.width / 2)
    const dy = e.clientY - (r.top + r.height / 2)
    const d = Math.hypot(dx, dy)
    if (d < RAYON && d > 0.01) {
      const u = d / RAYON
      const force = (MAX * (u * (1 - u * u))) / PIC
      a.x.set((dx / d) * force)
      a.y.set((dy / d) * force)
    } else if (a.x.get() !== 0 || a.y.get() !== 0) {
      a.x.set(0)
      a.y.set(0)
    }
  }
}

function toutRelacher(): void {
  for (const a of aimants) {
    a.x.set(0)
    a.y.set(0)
  }
}

function demarrerEcoute(): void {
  if (ecoute) return
  ecoute = true
  window.addEventListener('pointermove', surMouvement, { passive: true })
  document.documentElement.addEventListener('pointerleave', toutRelacher)
  window.addEventListener('blur', toutRelacher)
}

export function useMagnetique<T extends HTMLElement>(): {
  ref: RefObject<T | null>
  style: { x: MotionValue<number>; y: MotionValue<number> }
} {
  const ref = useRef<T>(null)
  const x = useMotionValue(0)
  const y = useMotionValue(0)
  const ressort = { stiffness: 320, damping: 16, mass: 0.45 }
  const sx = useSpring(x, ressort)
  const sy = useSpring(y, ressort)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const aimant: Aimant = { el, x, y }
    aimants.add(aimant)
    demarrerEcoute()
    return () => {
      aimants.delete(aimant)
    }
  }, [x, y])

  return { ref, style: { x: sx, y: sy } }
}
