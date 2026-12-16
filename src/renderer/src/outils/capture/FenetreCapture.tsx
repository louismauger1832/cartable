import { useEffect, useRef, useState } from 'react'
import { Copy, Download, ImageOff, LoaderCircle, Pin, PinOff, X } from 'lucide-react'
import { idDepuisHash } from '../../../../shared/captures'
import {
  VUE_ORIGINE,
  bornerVue,
  cadreContenu,
  coefficientLissage,
  deplacer,
  estArrivee,
  facteurMolette,
  interpoler,
  transformCss,
  zoomAutour,
  type Cadre,
  type Vue
} from './vue'
import './capture.css'

/** Constante de temps du zoom à la molette (s) : rapide, mais sans saut. */
const TAU_ZOOM = 0.07
/** Le curseur s'approche du haut de la fenêtre : la barre de titre apparaît. */
const SEUIL_BARRE = 64
const DELAI_MASQUE_MS = 700

type Etat = { phase: 'chargement' } | { phase: 'erreur' } | { phase: 'prete'; titre: string; epinglee: boolean }

/**
 * Fenêtre flottante d'une capture de zone du lecteur PDF (P1).
 * Molette = zoom autour du curseur, glisser = déplacer l'image, double clic = taille d'origine.
 * Tout le mouvement est écrit en transform hors de React (requestAnimationFrame, vrai temps écoulé) : 240 Hz.
 * Seule API disponible : window.cartableCapture (image, copier, enregistrer, épingler, fermer).
 */
export function FenetreCapture(): React.JSX.Element {
  const [id] = useState(() => idDepuisHash(window.location.hash))
  const api = window.cartableCapture
  const racine = useRef<HTMLDivElement>(null)
  const scene = useRef<HTMLDivElement>(null)
  const toile = useRef<HTMLCanvasElement>(null)
  const [etat, setEtat] = useState<Etat>({ phase: 'chargement' })
  const [avis, setAvis] = useState<{ texte: string; n: number } | null>(null)
  const minuterieAvis = useRef<number | undefined>(undefined)

  // Chargement de l'image (gardée en mémoire par le principal, jamais un chemin).
  useEffect(() => {
    if (!id || !api) {
      setEtat({ phase: 'erreur' })
      return
    }
    let annule = false
    void (async () => {
      try {
        const img = await api.image(id)
        if (annule) return
        if (!img) throw new Error('capture introuvable')
        const bitmap = await createImageBitmap(new Blob([img.png as Uint8Array<ArrayBuffer>], { type: 'image/png' }))
        const canvas = toile.current
        if (annule || !canvas) {
          bitmap.close()
          return
        }
        canvas.width = bitmap.width
        canvas.height = bitmap.height
        canvas.getContext('2d')?.drawImage(bitmap, 0, 0)
        bitmap.close()
        document.title = `${img.titre} · Cartable`
        setEtat({ phase: 'prete', titre: img.titre, epinglee: img.epinglee })
      } catch {
        if (!annule) setEtat({ phase: 'erreur' })
      }
    })()
    return () => {
      annule = true
    }
  }, [id, api])

  // Zoom, déplacement, taille d'origine : impératif.
  useEffect(() => {
    if (etat.phase !== 'prete' || !id || !api) return
    const s = scene.current!
    const c = toile.current!
    const r = racine.current!
    const image = { largeur: c.width, hauteur: c.height }
    let cadre: Cadre = { x: 0, y: 0, largeur: 0, hauteur: 0 }
    let affichee: Vue = VUE_ORIGINE
    let cible: Vue = VUE_ORIGINE
    let image_ = 0
    let derniere = 0
    let glisse: { pointeur: number; x: number; y: number } | null = null

    const ecrire = (): void => {
      c.style.transform = transformCss(affichee, cadre)
      r.classList.toggle('zoomee', cible.s > 1.0001)
    }
    const boucle = (t: number): void => {
      const dt = derniere ? Math.min(0.05, (t - derniere) / 1000) : 1 / 240
      derniere = t
      affichee = interpoler(affichee, cible, coefficientLissage(dt, TAU_ZOOM))
      if (estArrivee(affichee, cible, cadre)) affichee = cible
      ecrire()
      image_ = affichee === cible ? 0 : requestAnimationFrame(boucle)
      if (!image_) derniere = 0
    }
    const animer = (): void => {
      if (!image_) image_ = requestAnimationFrame(boucle)
    }
    const immediat = (v: Vue): void => {
      cible = v
      affichee = v
      animer()
    }

    const mesurer = (): void => {
      cadre = cadreContenu({ largeur: s.clientWidth, hauteur: s.clientHeight }, image)
      // Taille CSS posée au redimensionnement seulement (jamais pendant un mouvement).
      c.style.width = `${cadre.largeur}px`
      c.style.height = `${cadre.hauteur}px`
      cible = bornerVue(cible, cadre)
      affichee = bornerVue(affichee, cadre)
      ecrire()
    }
    mesurer()
    const observateur = new ResizeObserver(mesurer)
    observateur.observe(s)

    const surRoulette = (e: WheelEvent): void => {
      e.preventDefault()
      const b = s.getBoundingClientRect()
      cible = zoomAutour(cible, facteurMolette(e.deltaY, e.deltaMode), e.clientX - b.left, e.clientY - b.top, cadre)
      animer()
    }
    const surBas = (e: PointerEvent): void => {
      if (e.button !== 0) return
      s.setPointerCapture(e.pointerId)
      glisse = { pointeur: e.pointerId, x: e.clientX, y: e.clientY }
      r.classList.add('glisse')
    }
    const surMouvement = (e: PointerEvent): void => {
      if (!glisse || e.pointerId !== glisse.pointeur) return
      const dx = e.clientX - glisse.x
      const dy = e.clientY - glisse.y
      glisse.x = e.clientX
      glisse.y = e.clientY
      // La cible suit la souris sans retard ; un zoom en cours continue depuis là.
      cible = deplacer(cible, dx, dy, cadre)
      affichee = deplacer(affichee, dx, dy, cadre)
      animer()
    }
    const surHaut = (e: PointerEvent): void => {
      if (!glisse || e.pointerId !== glisse.pointeur) return
      glisse = null
      r.classList.remove('glisse')
    }
    const surDouble = (): void => {
      immediat(VUE_ORIGINE)
      api.tailleOrigine(id)
    }
    s.addEventListener('wheel', surRoulette, { passive: false })
    s.addEventListener('pointerdown', surBas)
    s.addEventListener('pointermove', surMouvement)
    s.addEventListener('pointerup', surHaut)
    s.addEventListener('pointercancel', surHaut)
    s.addEventListener('dblclick', surDouble)
    return () => {
      cancelAnimationFrame(image_)
      observateur.disconnect()
      s.removeEventListener('wheel', surRoulette)
      s.removeEventListener('pointerdown', surBas)
      s.removeEventListener('pointermove', surMouvement)
      s.removeEventListener('pointerup', surHaut)
      s.removeEventListener('pointercancel', surHaut)
      s.removeEventListener('dblclick', surDouble)
    }
  }, [etat.phase, id, api])

  // Barre de titre : visible quand le curseur approche du haut (classe posée directement, aucun rendu React).
  useEffect(() => {
    const r = racine.current
    if (!r) return
    let minuterie: number | undefined
    let dernierY = 0
    const montrer = (): void => {
      window.clearTimeout(minuterie)
      minuterie = undefined
      r.classList.add('barre-visible')
    }
    const masquerBientot = (): void => {
      if (minuterie !== undefined || !r.classList.contains('barre-visible')) return
      minuterie = window.setTimeout(() => {
        minuterie = undefined
        r.classList.remove('barre-visible')
      }, DELAI_MASQUE_MS)
    }
    const surMouvement = (e: PointerEvent): void => {
      dernierY = e.clientY
      if (e.clientY <= SEUIL_BARRE) montrer()
      else masquerBientot()
    }
    // Le curseur passe sur la barre (zone de glisser de Windows, plus d'événements) : elle reste affichée.
    const surSortie = (): void => {
      if (dernierY > SEUIL_BARRE) masquerBientot()
    }
    // Les raccourcis (Ctrl C, Ctrl S, Ctrl W) arrivent à la racine quand la fenêtre a le focus.
    const surFocus = (): void => {
      montrer()
      if (!r.contains(document.activeElement)) r.focus({ preventScroll: true })
    }
    const surPerte = (): void => {
      window.clearTimeout(minuterie)
      minuterie = undefined
      r.classList.remove('barre-visible')
    }
    montrer()
    r.focus({ preventScroll: true })
    minuterie = window.setTimeout(() => {
      minuterie = undefined
      if (dernierY > SEUIL_BARRE || dernierY === 0) r.classList.remove('barre-visible')
    }, 2500)
    document.addEventListener('pointermove', surMouvement)
    document.documentElement.addEventListener('pointerleave', surSortie)
    window.addEventListener('focus', surFocus)
    window.addEventListener('blur', surPerte)
    return () => {
      window.clearTimeout(minuterie)
      document.removeEventListener('pointermove', surMouvement)
      document.documentElement.removeEventListener('pointerleave', surSortie)
      window.removeEventListener('focus', surFocus)
      window.removeEventListener('blur', surPerte)
    }
  }, [])

  useEffect(() => () => window.clearTimeout(minuterieAvis.current), [])

  const annoncer = (texte: string): void => {
    setAvis((a) => ({ texte, n: (a?.n ?? 0) + 1 }))
    window.clearTimeout(minuterieAvis.current)
    minuterieAvis.current = window.setTimeout(() => setAvis(null), 1800)
  }

  const pret = etat.phase === 'prete' && id !== null && api !== undefined

  const copier = (): void => {
    if (!pret) return
    void api.copier(id).then((ok) => annoncer(ok ? 'Copiée dans le presse-papiers' : 'Copie impossible'))
  }
  const enregistrer = (): void => {
    if (!pret) return
    void api.enregistrer(id).then((r) => {
      if (r === 'enregistre') annoncer('Image enregistrée')
      else if (r === 'erreur') annoncer('Enregistrement impossible')
    })
  }
  const epingler = (): void => {
    if (!pret) return
    void api.epingler(id, !etat.epinglee).then((epinglee) => setEtat((e) => (e.phase === 'prete' ? { ...e, epinglee } : e)))
  }
  const fermer = (): void => {
    if (id && api) api.fermer(id)
    else window.close()
  }

  const surTouche = (e: React.KeyboardEvent): void => {
    const ctrl = e.ctrlKey || e.metaKey
    const k = e.key.toLowerCase()
    if (ctrl && k === 'c') {
      e.preventDefault()
      copier()
    } else if (ctrl && k === 's') {
      e.preventDefault()
      enregistrer()
    } else if (ctrl && k === 'w') {
      e.preventDefault()
      fermer()
    }
  }

  const titre = etat.phase === 'prete' ? etat.titre : 'Capture'

  return (
    <div className="capture-fenetre barre-visible" ref={racine} tabIndex={-1} onKeyDown={surTouche}>
      <div className="capture-scene" ref={scene}>
        <canvas className="capture-image" ref={toile} width={1} height={1} />
      </div>

      {etat.phase === 'chargement' && (
        <div className="capture-etat">
          <LoaderCircle size={18} className="tourne" />
        </div>
      )}
      {etat.phase === 'erreur' && (
        <div className="capture-etat">
          <ImageOff size={20} strokeWidth={1.7} />
          <span>Cette capture n’existe plus.</span>
        </div>
      )}

      <header className="capture-barre">
        <span className="capture-titre" title={titre}>
          {titre}
        </span>
        <button
          className={`capture-bouton${pret && etat.epinglee ? ' actif' : ''}`}
          title={pret && etat.epinglee ? 'Ne plus garder au premier plan' : 'Garder au premier plan'}
          aria-label="Toujours au premier plan"
          aria-pressed={pret && etat.epinglee}
          disabled={!pret}
          onClick={epingler}
        >
          {pret && !etat.epinglee ? <PinOff size={15} strokeWidth={1.7} /> : <Pin size={15} strokeWidth={1.7} />}
        </button>
        <button className="capture-bouton" title="Copier l’image (Ctrl C)" aria-label="Copier l’image" disabled={!pret} onClick={copier}>
          <Copy size={15} strokeWidth={1.7} />
        </button>
        <button className="capture-bouton" title="Enregistrer en PNG (Ctrl S)" aria-label="Enregistrer en PNG" disabled={!pret} onClick={enregistrer}>
          <Download size={15} strokeWidth={1.7} />
        </button>
        <button className="capture-bouton fermer" title="Fermer (Ctrl W)" aria-label="Fermer" onClick={fermer}>
          <X size={16} strokeWidth={1.7} />
        </button>
      </header>

      {avis && (
        <div key={avis.n} className="capture-avis" role="status">
          {avis.texte}
        </div>
      )}
    </div>
  )
}
