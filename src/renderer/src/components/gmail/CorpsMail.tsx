import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import type { MessageLu } from '../../../../shared/gmail'
import { CONTENEUR, MARQUEUR, SuiviHauteur, contenuOmbre, documentMail } from './cadre'

/**
 * Corps d'un mail, AFFICHAGE ISOLÉ. Le HTML arrive déjà assaini par le principal (liste blanche, voir
 * src/main/gmail/assainir.ts) ; trois protections s'ajoutent ici :
 *  1. `<iframe sandbox="allow-same-origin" srcdoc>` SANS `allow-scripts` : aucun script ne peut s'exécuter dans le
 *     cadre (ni attribut on*, ni javascript:), pas de formulaires, pas de fenêtres, pas de navigation du haut.
 *     `allow-same-origin` (sans `allow-scripts`, donc sans danger) permet seulement à CETTE page de lire la hauteur du
 *     contenu et d'intercepter les clics sur les liens ;
 *  2. le document srcdoc hérite de la CSP de Cartable (`img-src 'self' data: blob:`, `script-src 'self'`) : même une
 *     image distante oubliée par l'assainisseur ne serait pas chargée ; les images n'arrivent qu'en data: URL ;
 *  3. les liens ne naviguent jamais : le clic est intercepté et l'adresse part au principal, qui ne l'ouvre dans le
 *     navigateur par défaut que si c'est http(s) ou mailto.
 * Repli : si le cadre srcdoc ne se charge pas (CSP `frame-src 'none'` appliquée au srcdoc), le même HTML est mis
 * dans une racine d'ombre (Shadow DOM) : styles du mail isolés de l'appli, et la CSP de la page bloque toujours scripts
 * et images distantes. Rien ne déborde : `contain: layout paint` et `overflow: hidden` sont posés sur `.gm-corps`
 * (gmail.css), HORS de la racine d'ombre, et l'assainisseur refuse `:host`, `::slotted` et `::part`.
 */

/** Mode retenu pour toute la session : si le cadre srcdoc est refusé une fois, il le sera toujours. */
let modeSession: 'cadre' | 'ombre' = 'cadre'
const DELAI_CADRE_MS = 1500

/** Lien sous la cible d'un événement (la cible vient du document du cadre : pas d'instanceof possible). */
function lienDe(cible: EventTarget | null): Element | null {
  const n = cible as { closest?: (s: string) => Element | null } | null
  return n && typeof n.closest === 'function' ? n.closest('a[href]') : null
}

interface Props {
  html: string
  fond: MessageLu['fond']
  /** Bandeau qui montre l'adresse du lien survolé (écrit directement, sans re-rendu). */
  survol: RefObject<HTMLDivElement | null>
}

export function CorpsMail({ html, fond, survol }: Props): React.JSX.Element {
  const cadre = useRef<HTMLIFrameElement>(null)
  const hote = useRef<HTMLDivElement>(null)
  const nettoyage = useRef<(() => void) | null>(null)
  const [mode, setMode] = useState(modeSession)
  const srcdoc = useMemo(() => documentMail(html, fond), [html, fond])

  const cacherSurvol = useCallback(() => survol.current?.classList.remove('visible'), [survol])

  /** Clics et survol des liens, sur le document du cadre ou la racine d'ombre. */
  const brancher = useCallback(
    (racine: Document | ShadowRoot): (() => void) => {
      const clic = (e: Event): void => {
        const a = lienDe(e.target)
        if (!a) return
        e.preventDefault()
        const href = a.getAttribute('href')
        if (href) window.cartable.gmail.ouvrirLien(href)
      }
      const dessus = (e: Event): void => {
        const s = survol.current
        if (!s) return
        const href = lienDe(e.target)?.getAttribute('href')
        if (href) {
          s.textContent = href
          s.classList.add('visible')
        } else s.classList.remove('visible')
      }
      racine.addEventListener('click', clic)
      racine.addEventListener('auxclick', clic)
      racine.addEventListener('mouseover', dessus)
      return () => {
        racine.removeEventListener('click', clic)
        racine.removeEventListener('auxclick', clic)
        racine.removeEventListener('mouseover', dessus)
      }
    },
    [survol]
  )

  const passerEnOmbre = useCallback(() => {
    modeSession = 'ombre'
    setMode('ombre')
  }, [])

  // Cadre : s'il ne s'est pas chargé avec notre marqueur dans le délai, repli en Shadow DOM.
  useEffect(() => {
    if (mode !== 'cadre') return
    const minuterie = window.setTimeout(() => {
      if (!cadre.current?.contentDocument?.querySelector(MARQUEUR)) passerEnOmbre()
    }, DELAI_CADRE_MS)
    return () => window.clearTimeout(minuterie)
  }, [mode, srcdoc, passerEnOmbre])

  const surChargement = useCallback(() => {
    const f = cadre.current
    const d = f?.contentDocument
    const corps = d?.querySelector(CONTENEUR)
    if (!f || !d || !corps || !d.querySelector(MARQUEUR)) {
      passerEnOmbre()
      return
    }
    nettoyage.current?.()
    const suivi = new SuiviHauteur()
    const ajuster = (): void => {
      const h = suivi.mesurer(corps.getBoundingClientRect().height, f.clientWidth)
      if (!h) return
      f.style.height = `${h.hauteur}px`
      d.documentElement.style.setProperty('overflow-y', h.defiler ? 'auto' : 'hidden', 'important')
    }
    const observateur = new ResizeObserver(ajuster)
    observateur.observe(corps)
    ajuster()
    const debrancher = brancher(d)
    nettoyage.current = () => {
      observateur.disconnect()
      debrancher()
    }
  }, [brancher, passerEnOmbre])

  useEffect(
    () => () => {
      nettoyage.current?.()
      nettoyage.current = null
    },
    []
  )

  useLayoutEffect(() => {
    if (mode !== 'ombre' || !hote.current) return
    const racine = hote.current.shadowRoot ?? hote.current.attachShadow({ mode: 'open' })
    racine.innerHTML = contenuOmbre(html, fond)
    return brancher(racine)
  }, [mode, html, fond, brancher])

  return (
    <div className={`gm-corps ${fond}`} onMouseLeave={cacherSurvol}>
      {mode === 'cadre' ? (
        <iframe
          ref={cadre}
          className="gm-cadre"
          title="Contenu du mail"
          sandbox="allow-same-origin"
          referrerPolicy="no-referrer"
          srcDoc={srcdoc}
          onLoad={surChargement}
        />
      ) : (
        <div ref={hote} className="gm-ombre" />
      )}
    </div>
  )
}
