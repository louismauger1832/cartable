import { useEffect, useRef } from 'react'

/**
 * Curseur animé : le vrai curseur Windows reste affiché (curseur matériel, aucun retard ; décision de Louis du
 * 11/12/2026, un point dessiné par l'appli arrivait 1 à 3 images en retard). Autour de lui : anneau à ressort qui le
 * rattrape, halo sur le fond, et éclairage des cartes.
 *
 * Éclairage des cartes (décision de Louis du 11/12/2026) :
 * - curseur DANS une carte : seule cette carte s'allume. Son bord s'éclaire côté curseur et une « goutte » de lumière,
 *   limitée à la carte, suit le curseur avec un ressort mou et s'étire dans le sens du mouvement (effet liquide).
 *   Le halo du fond et les autres cartes s'éteignent, la lumière ne déborde pas de la carte.
 * - curseur HORS des cartes : comportement d'origine (halo sur le fond, bords des cartes proches éclairés).
 *
 * Une seule boucle requestAnimationFrame (fréquence de l'écran, 240 Hz visé) écrit directement des transform dans le
 * DOM : aucun re-rendu React, aucune propriété peinte modifiée par image. Les ressorts sont intégrés avec le vrai
 * temps écoulé entre deux images (pas « par image »).
 */

const SELECTEUR_CLIQUABLE = 'button:not(:disabled), a[href], [data-cursor="lien"], [role="button"], [role="switch"], summary'
const SELECTEUR_TEXTE =
  'input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="button"]):not([type="submit"]), textarea, [contenteditable="true"]'

// Ressort de l'anneau : raide et presque critique (colle à la souris, à peine de dépassement).
// Avant le 11/12/2026 : 520 / 34 (plus de traînée) ; Louis a demandé moins de latence.
const RAIDEUR = 1100
const AMORTISSEMENT = 60
// Ressort de la goutte de lumière : plus mou que l'anneau pour garder l'effet liquide, mais plus vif qu'avant (150 / 19).
const RAIDEUR_GOUTTE = 300
const AMORTISSEMENT_GOUTTE = 28
// Pas d'intégration maximal des ressorts (s).
const PAS_MAX = 1 / 240
// Étirement de la goutte : vitesse (px/s) pour l'étirement maximal, et étirement maximal.
const VITESSE_ETIREMENT = 2600
const ETIREMENT_MAX = 0.45
// Les cartes plus loin que cette distance ne sont pas recalculées (mode hors carte).
const PORTEE_CARTES = 360
const LOIN = -9999

/** Coût cumulé de la boucle du curseur (lu par le mode capture pour la mesure de fluidité). */
interface StatsCurseur {
  images: number
  ms: number
}
declare global {
  interface Window {
    __statsCurseur?: StatsCurseur
  }
}

interface Lueurs {
  eclat: HTMLElement[]
  reflet: HTMLElement[]
  goutte: HTMLElement[]
}

export function Curseur({ actif }: { actif: boolean }): React.JSX.Element | null {
  const calque = useRef<HTMLDivElement>(null)
  const anneau = useRef<HTMLDivElement>(null)
  const haloCalque = useRef<HTMLDivElement>(null)
  const halo = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const racine = document.documentElement
    if (!actif) {
      racine.classList.remove('curseur-anime')
      return
    }
    racine.classList.add('curseur-anime')

    const c = calque.current!
    const a = anneau.current!
    const hc = haloCalque.current!
    const h = halo.current!

    // Position cible (souris), position et vitesse de l'anneau.
    let sx = -100
    let sy = -100
    let ax = -100
    let ay = -100
    let vx = 0
    let vy = 0
    // Goutte de lumière (coordonnées de la fenêtre), sa vitesse, et la carte dans laquelle elle coule.
    let gx = 0
    let gy = 0
    let gvx = 0
    let gvy = 0
    let carteActive: HTMLElement | null = null
    let premier = true
    let image = 0
    let dernierTemps = 0
    let sourisBougee = false

    // Calques de lumière de chaque carte (voir EclatCarte), retrouvés une fois puis gardés en cache.
    const cache = new WeakMap<HTMLElement, Lueurs>()
    // Cartes éclairées au passage précédent / au passage en cours. Les deux ensembles sont échangés à chaque passage :
    // une carte retirée de la page (absente de querySelectorAll) n'y est jamais reprise, donc n'est plus retenue.
    let cartesEclairees = new Set<HTMLElement>()
    let eclaireesSuivantes = new Set<HTMLElement>()

    const lueursDe = (carte: HTMLElement): Lueurs => {
      let l = cache.get(carte)
      const perimee = l && [...l.eclat, ...l.reflet, ...l.goutte].some((e) => !e.isConnected)
      if (!l || perimee) {
        const q = (s: string): HTMLElement[] => Array.from(carte.querySelectorAll<HTMLElement>(s))
        l = {
          eclat: q(':scope > .carte-eclat > .carte-eclat-lueur'),
          reflet: q(':scope > .carte-reflet > .carte-reflet-lueur'),
          goutte: q(':scope > .carte-liquide > .carte-liquide-goutte')
        }
        cache.set(carte, l)
      }
      return l
    }
    const placer = (els: HTMLElement[], x: number, y: number): void => {
      const t = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`
      for (const e of els) e.style.transform = t
    }
    const eteindre = (carte: HTMLElement): void => {
      const l = lueursDe(carte)
      placer(l.eclat, LOIN, LOIN)
      placer(l.reflet, LOIN, LOIN)
    }

    const cacher = (oui: boolean): void => {
      c.classList.toggle('cache', oui)
      hc.classList.toggle('cache', oui)
    }
    cacher(true)

    const quitterCarte = (): void => {
      if (!carteActive) return
      carteActive.classList.remove('allumee')
      carteActive = null
      hc.classList.remove('dans-carte')
    }
    const entrerCarte = (carte: HTMLElement): void => {
      quitterCarte()
      carteActive = carte
      carte.classList.add('allumee')
      hc.classList.add('dans-carte')
      // La goutte naît sous le curseur.
      gx = sx
      gy = sy
      gvx = 0
      gvy = 0
    }

    const eclairerCartes = (): void => {
      const cartes = document.querySelectorAll<HTMLElement>('.carte')
      // Lectures d'abord, écritures ensuite (des transform, qui n'invalident pas la mise en page).
      const mesures: Array<[HTMLElement, DOMRect]> = []
      cartes.forEach((el) => mesures.push([el, el.getBoundingClientRect()]))

      // Carte sous le curseur : la dernière dans l'ordre du document (la plus au-dessus si elles se chevauchent).
      let sous: [HTMLElement, DOMRect] | null = null
      for (const m of mesures) {
        const r = m[1]
        if (sx >= r.left && sx <= r.right && sy >= r.top && sy <= r.bottom) sous = m
      }

      if (sous) {
        // Dans une carte : elle seule s'allume.
        const [carte, r] = sous
        if (carteActive !== carte) entrerCarte(carte)
        for (const [el] of mesures) if (el !== carte && cartesEclairees.has(el)) eteindre(el)
        const l = lueursDe(carte)
        placer(l.eclat, sx - r.left, sy - r.top)
        placer(l.reflet, LOIN, LOIN)
        eclaireesSuivantes.add(carte)
      } else {
        // Hors des cartes : comportement d'origine.
        quitterCarte()
        for (const [el, r] of mesures) {
          const proche =
            sx > r.left - PORTEE_CARTES && sx < r.right + PORTEE_CARTES && sy > r.top - PORTEE_CARTES && sy < r.bottom + PORTEE_CARTES
          if (proche) {
            const l = lueursDe(el)
            placer(l.eclat, sx - r.left, sy - r.top)
            placer(l.reflet, sx - r.left, sy - r.top)
            eclaireesSuivantes.add(el)
          } else if (cartesEclairees.has(el)) {
            eteindre(el)
          }
        }
      }

      // Échange sans allocation : seules les cartes encore dans la page et éclairées restent référencées.
      const precedentes = cartesEclairees
      cartesEclairees = eclaireesSuivantes
      eclaireesSuivantes = precedentes
      eclaireesSuivantes.clear()
    }

    // Avance la goutte d'un pas et la place dans sa carte. Renvoie true si elle est au repos.
    const coulerGoutte = (dt: number): boolean => {
      const carte = carteActive
      if (!carte) return true
      if (!carte.isConnected) {
        quitterCarte()
        return true
      }
      const n = Math.ceil(dt / PAS_MAX)
      const pas = dt / n
      for (let i = 0; i < n; i++) {
        gvx += (RAIDEUR_GOUTTE * (sx - gx) - AMORTISSEMENT_GOUTTE * gvx) * pas
        gvy += (RAIDEUR_GOUTTE * (sy - gy) - AMORTISSEMENT_GOUTTE * gvy) * pas
        gx += gvx * pas
        gy += gvy * pas
      }

      const vitesse = Math.hypot(gvx, gvy)
      const e = 1 + Math.min(vitesse / VITESSE_ETIREMENT, 1) * ETIREMENT_MAX
      const angle = Math.atan2(gvy, gvx)
      const r = carte.getBoundingClientRect()
      const t =
        `translate3d(${(gx - r.left).toFixed(1)}px, ${(gy - r.top).toFixed(1)}px, 0) ` +
        `rotate(${angle.toFixed(3)}rad) scale(${e.toFixed(3)}, ${(1 / e).toFixed(3)})`
      for (const g of lueursDe(carte).goutte) g.style.transform = t

      return Math.abs(sx - gx) < 0.1 && Math.abs(sy - gy) < 0.1 && vitesse < 0.5
    }

    const stats: StatsCurseur = (window.__statsCurseur ??= { images: 0, ms: 0 })

    const boucle = (t: number): void => {
      const debutTravail = performance.now()
      const dt = Math.min((t - (dernierTemps || t)) / 1000, 1 / 30) || 1 / 240
      dernierTemps = t

      // Ressort de l'anneau (Euler semi-implicite, en sous-pas ≤ 1/240 s : stable même si une image est lente).
      const n = Math.ceil(dt / PAS_MAX)
      const pas = dt / n
      for (let i = 0; i < n; i++) {
        vx += (RAIDEUR * (sx - ax) - AMORTISSEMENT * vx) * pas
        vy += (RAIDEUR * (sy - ay) - AMORTISSEMENT * vy) * pas
        ax += vx * pas
        ay += vy * pas
      }
      a.style.transform = `translate3d(${ax.toFixed(2)}px, ${ay.toFixed(2)}px, 0)`

      if (sourisBougee) {
        h.style.transform = `translate3d(${sx}px, ${sy}px, 0)`
        eclairerCartes()
        sourisBougee = false
      }

      const goutteAuRepos = coulerGoutte(dt)
      const anneauAuRepos = Math.abs(sx - ax) < 0.05 && Math.abs(sy - ay) < 0.05 && Math.abs(vx) < 0.05 && Math.abs(vy) < 0.05
      if (anneauAuRepos) {
        ax = sx
        ay = sy
        vx = 0
        vy = 0
        a.style.transform = `translate3d(${ax}px, ${ay}px, 0)`
      }
      if (anneauAuRepos && goutteAuRepos) {
        image = 0
        dernierTemps = 0
      } else {
        image = requestAnimationFrame(boucle)
      }
      stats.images++
      stats.ms += performance.now() - debutTravail
    }

    const relancer = (): void => {
      if (!image) image = requestAnimationFrame(boucle)
    }

    const surMouvement = (e: PointerEvent): void => {
      // Latence : Chromium prédit où sera la souris à la prochaine image (getPredictedEvents). On vise cette
      // position, ce qui rattrape le retard du circuit d'affichage. Le vrai curseur Windows, lui, n'a aucun retard.
      const predits = e.getPredictedEvents?.()
      const cible = predits && predits.length > 0 ? predits[0] : e
      sx = Math.min(Math.max(cible.clientX, 0), window.innerWidth)
      sy = Math.min(Math.max(cible.clientY, 0), window.innerHeight)
      if (premier) {
        ax = sx
        ay = sy
        premier = false
      }
      sourisBougee = true
      cacher(false)
      relancer()
    }

    const surSurvol = (e: PointerEvent): void => {
      const cible = e.target instanceof Element ? e.target : null
      c.classList.toggle('texte', Boolean(cible?.closest(SELECTEUR_TEXTE)))
      c.classList.toggle('survol', Boolean(cible?.closest(SELECTEUR_CLIQUABLE)))
    }
    const surAppui = (): void => c.classList.add('appui')
    const surRelache = (): void => c.classList.remove('appui')
    const surSortie = (): void => {
      cacher(true)
      quitterCarte()
      c.classList.remove('appui')
    }

    window.addEventListener('pointermove', surMouvement, { passive: true })
    window.addEventListener('pointerover', surSurvol, { passive: true })
    window.addEventListener('pointerdown', surAppui, { passive: true })
    window.addEventListener('pointerup', surRelache, { passive: true })
    racine.addEventListener('pointerleave', surSortie)
    window.addEventListener('blur', surRelache)

    return () => {
      cancelAnimationFrame(image)
      window.removeEventListener('pointermove', surMouvement)
      window.removeEventListener('pointerover', surSurvol)
      window.removeEventListener('pointerdown', surAppui)
      window.removeEventListener('pointerup', surRelache)
      racine.removeEventListener('pointerleave', surSortie)
      window.removeEventListener('blur', surRelache)
      racine.classList.remove('curseur-anime')
      quitterCarte()
      for (const el of cartesEclairees) eteindre(el)
    }
  }, [actif])

  if (!actif) return null
  return (
    <>
      <div ref={haloCalque} className="curseur-halo-calque" aria-hidden>
        <div ref={halo} className="curseur-halo" />
      </div>
      <div ref={calque} className="curseur-calque" aria-hidden>
        <div ref={anneau} className="curseur-anneau">
          <div className="curseur-anneau-forme">
            <div className="curseur-anneau-neutre" />
            <div className="curseur-anneau-accent" />
          </div>
        </div>
      </div>
    </>
  )
}
