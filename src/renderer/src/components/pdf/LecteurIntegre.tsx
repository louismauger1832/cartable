import { Suspense, lazy, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { FileWarning, LoaderCircle, X } from 'lucide-react'
import type { VueGoogle } from '../../../../shared/google'
import { calculerDisposition, type Rect } from './disposition'
import { brancherMagasin, ecrireFraction, lireFraction, useLecteur } from './magasin'
import './pdf.css'

const LecteurPdf = lazy(() => import('./LecteurPdf'))

/** Largeurs minimales : contenu de la page (natif, plus souple qu'une vue web) et lecteur. */
export const DISPOSITION_INTEGREE = { largeurSeparateur: 8, minVue: 320, minLecteur: 380 }

function memeRect(a: Rect | null, b: Rect): boolean {
  return !!a && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height
}

function styleRect(r: Rect): React.CSSProperties {
  return { left: r.x, top: r.y, width: r.width, height: r.height }
}

/**
 * Lecteur PDF commun des pages natives (Cours, Gmail, Drive). La page enveloppe son contenu :
 *
 *   <LecteurIntegre origine="drive">…contenu de la page…</LecteurIntegre>
 *
 * Sans PDF ouvert, le contenu occupe toute la zone. Quand le principal ouvre un PDF pour `origine`
 * (`ouvrirPdfOctets` / `ouvrirFichierDrive`), le lecteur s'affiche à droite (côte à côte, séparateur réglable) ou
 * seul (plein), avec le plein écran, comme en J3. Le contenu reste monté (état et défilement conservés) ; il est
 * seulement masqué en mode plein. « Ouverture du PDF… » et les messages d'erreur s'affichent en pastille en haut à
 * droite. Le composant remplit son parent (position absolue, inset 0) : le contenu doit gérer son propre défilement.
 */
export function LecteurIntegre({ origine, children }: { origine: VueGoogle; children: ReactNode }): React.JSX.Element {
  const lecteur = useLecteur(origine)
  const zoneRef = useRef<HTMLDivElement>(null)
  const contenuRef = useRef<HTMLDivElement>(null)
  const separateurRef = useRef<HTMLDivElement>(null)
  const lecteurRef = useRef<HTMLDivElement>(null)
  const glisser = useRef<{ x: number; fraction: number; courante: number } | null>(null)

  const [zone, setZone] = useState<Rect | null>(null)
  const [fraction, setFraction] = useState(lireFraction)
  const [glisse, setGlisse] = useState(false)
  const [messageFerme, setMessageFerme] = useState<string | null>(null)

  useEffect(() => brancherMagasin(), [])

  // Message effacé (minuterie du magasin) : un prochain message identique s'affichera de nouveau.
  useEffect(() => {
    if (!lecteur.message) setMessageFerme(null)
  }, [lecteur.message])

  // Taille de la zone : seulement au montage et aux changements de taille (jamais par mouvement de souris).
  useLayoutEffect(() => {
    const el = zoneRef.current
    if (!el) return
    const mesurer = (): void => {
      const suivante = { x: 0, y: 0, width: el.clientWidth, height: el.clientHeight }
      setZone((avant) => (memeRect(avant, suivante) ? avant : suivante))
    }
    mesurer()
    const observateur = new ResizeObserver(mesurer)
    observateur.observe(el)
    return () => observateur.disconnect()
  }, [])

  const disposition = useMemo(
    () => (zone ? calculerDisposition({ zone, lecteur: lecteur.pdf ? lecteur.mode : null, fraction, ...DISPOSITION_INTEGREE }) : null),
    [zone, lecteur.pdf, lecteur.mode, fraction]
  )

  // Séparateur : pendant le glisser, styles posés directement (aucun rendu React par mouvement).
  const debutGlisser = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (!disposition) return
    e.currentTarget.setPointerCapture(e.pointerId)
    glisser.current = { x: e.clientX, fraction: disposition.fraction, courante: disposition.fraction }
    setGlisse(true)
  }
  const pendantGlisser = (e: React.PointerEvent<HTMLDivElement>): void => {
    const g = glisser.current
    if (!g || !zone) return
    const utile = zone.width - DISPOSITION_INTEGREE.largeurSeparateur
    const d = calculerDisposition({ zone, lecteur: 'cote-a-cote', fraction: g.fraction - (e.clientX - g.x) / utile, ...DISPOSITION_INTEGREE })
    if (!d.vue || !d.lecteur || !d.separateur) return
    g.courante = d.fraction
    if (contenuRef.current) contenuRef.current.style.width = `${d.vue.width}px`
    if (separateurRef.current) separateurRef.current.style.left = `${d.separateur.x}px`
    if (lecteurRef.current) Object.assign(lecteurRef.current.style, { left: `${d.lecteur.x}px`, width: `${d.lecteur.width}px` })
  }
  const finGlisser = (e: React.PointerEvent<HTMLDivElement>): void => {
    const g = glisser.current
    if (!g) return
    glisser.current = null
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
    setFraction(g.courante)
    ecrireFraction(g.courante)
    setGlisse(false)
  }

  // Contenu : toujours monté au même endroit de l'arbre ; masqué (et inerte) quand le lecteur prend toute la zone.
  const masque = !!disposition && !disposition.vue
  const styleContenu: React.CSSProperties = disposition?.vue ? styleRect(disposition.vue) : { inset: 0 }

  const contenuLecteur =
    lecteur.pdf && disposition?.lecteur ? (
      <Suspense
        fallback={
          <div className="pdf-attente">
            <LoaderCircle size={18} className="tourne" /> Ouverture du lecteur…
          </div>
        }
      >
        <LecteurPdf vue={origine} pdf={lecteur.pdf} mode={lecteur.mode} replie={disposition.replie} pleinEcran={lecteur.pleinEcran} />
      </Suspense>
    ) : null

  const message = lecteur.message && lecteur.message !== messageFerme ? lecteur.message : null

  return (
    <div className={`lecteur-integre${glisse ? ' glisse' : ''}`} ref={zoneRef}>
      <div
        className={`lecteur-integre-contenu${masque ? ' masque' : ''}`}
        ref={contenuRef}
        style={styleContenu}
        aria-hidden={masque || undefined}
        inert={masque || undefined}
      >
        {children}
      </div>
      {disposition?.separateur && (
        <div
          className={`google-separateur${glisse ? ' actif' : ''}`}
          ref={separateurRef}
          style={styleRect(disposition.separateur)}
          role="separator"
          aria-orientation="vertical"
          aria-label="Partage entre la page et le PDF"
          onPointerDown={debutGlisser}
          onPointerMove={pendantGlisser}
          onPointerUp={finGlisser}
          onPointerCancel={finGlisser}
          onDoubleClick={() => {
            setFraction(0.5)
            ecrireFraction(0.5)
          }}
        >
          <span className="google-separateur-poignee" />
        </div>
      )}
      {contenuLecteur && disposition?.lecteur && (
        <div className="lecteur-integre-lecteur" ref={lecteurRef} style={styleRect(disposition.lecteur)}>
          {lecteur.pleinEcran ? createPortal(<div className="pdf-plein-ecran">{contenuLecteur}</div>, document.body) : contenuLecteur}
        </div>
      )}
      {lecteur.ouverture && (
        <div className="lecteur-integre-etat" role="status">
          <LoaderCircle size={14} className="tourne" /> Ouverture du PDF…
        </div>
      )}
      {message && !lecteur.ouverture && (
        <div className="lecteur-integre-etat alerte" role="alert">
          <FileWarning size={14} strokeWidth={1.8} />
          <span>{message}</span>
          <button className="lecteur-integre-etat-fermer" aria-label="Fermer le message" onClick={() => setMessageFerme(message)}>
            <X size={13} strokeWidth={1.8} />
          </button>
        </div>
      )}
    </div>
  )
}
