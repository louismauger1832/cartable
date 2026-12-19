import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useIsPresent } from 'motion/react'
import { ArrowLeft, ArrowRight, ExternalLink, LoaderCircle, LogIn, RotateCw, ShieldAlert, WifiOff } from 'lucide-react'
import type { EtatVue, VueWeb } from '../../../../shared/google'
import { DISPOSITION_DEFAUT, calculerDisposition, rectangleAEnvoyer, type Rect } from './disposition'
import { brancherMagasin, ecrireFraction, lireFraction, useLecteur } from './magasin'
import { useRecouvrement } from './recouvrement'
import { useBarreDepliee, useEtatVue, useNonLusGmail } from './useGoogle'
import './pdf.css'
import { CodeErreur } from '../CodeErreur'

const LecteurPdf = lazy(() => import('./LecteurPdf'))

/** L'entrée de page dure 160 ms (App.tsx, transform) : la vue native n'est placée qu'une fois la page immobile. */
const DELAI_STABLE_MS = 200
const NOMS: Record<VueWeb, string> = { classroom: 'Classroom', gmail: 'Gmail' }

/** Dernière image de chaque vue : affichée sous la barre latérale dépliée et pendant l'entrée de page. */
const instantanes = new Map<VueWeb, string>()

function memeRect(a: Rect | null, b: Rect): boolean {
  return !!a && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height
}

function styleRect(r: Rect): React.CSSProperties {
  return { left: r.x, top: r.y, width: r.width, height: r.height }
}

/** Titre lisible : « Boîte de réception (3) - louis@… - Gmail » → « Boîte de réception (3) ». */
function titreLisible(etat: EtatVue, defaut: string): string {
  const t = etat.titre.replace(/\s+[-–—]\s+[^\s@]+@[^\s@]+\s+[-–—]\s+Gmail\s*$/i, '').trim()
  return t || defaut
}

function Squelette(): React.JSX.Element {
  return (
    <div className="google-squelette" aria-hidden>
      <div className="google-squelette-entete" />
      <div className="google-squelette-corps">
        <div className="google-squelette-colonne">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="google-squelette-ligne" style={{ width: `${70 - i * 7}%` }} />
          ))}
        </div>
        <div className="google-squelette-cartes">
          {[0, 1, 2].map((i) => (
            <div key={i} className="google-squelette-carte" />
          ))}
        </div>
      </div>
    </div>
  )
}

function FondVue({ vue, etat, instantane }: { vue: VueWeb; etat: EtatVue; instantane: string | null }): React.JSX.Element {
  const g = window.cartable.google
  if (etat.phase === 'erreur') {
    return (
      <div className="google-message">
        <WifiOff size={28} strokeWidth={1.6} className="google-message-icone" />
        <h2 className="google-message-titre">
          Impossible d’afficher {NOMS[vue]}
          <CodeErreur code="CAR-702" className="decale" />
        </h2>
        <p className="google-message-texte">{etat.erreur ?? 'Le chargement a échoué.'}</p>
        <div className="google-message-actions">
          <button className="bouton principal" onClick={() => g.reessayer(vue)}>
            <RotateCw size={15} strokeWidth={1.8} /> Réessayer
          </button>
        </div>
      </div>
    )
  }
  if (etat.phase === 'refus') {
    return (
      <div className="google-message">
        <ShieldAlert size={28} strokeWidth={1.6} className="google-message-icone" />
        <h2 className="google-message-titre">
          Google refuse la connexion dans Cartable
          <CodeErreur code="CAR-703" className="decale" />
        </h2>
        <p className="google-message-texte">
          Google estime que ce navigateur n’est peut-être pas sécurisé. Tu peux te connecter dans ton navigateur habituel
          pour continuer à travailler, puis réessayer ici plus tard.
        </p>
        <div className="google-message-actions">
          <button className="bouton principal" onClick={() => g.connexionNavigateur()}>
            <LogIn size={15} strokeWidth={1.8} /> Se connecter dans le navigateur
          </button>
          <button className="bouton" onClick={() => g.reessayer(vue)}>
            <RotateCw size={15} strokeWidth={1.8} /> Réessayer dans Cartable
          </button>
        </div>
      </div>
    )
  }
  if (etat.phase === 'prete' && instantane) return <img className="google-instantane" src={instantane} alt="" draggable={false} />
  return <Squelette />
}

interface PropsBarre {
  vue: VueWeb
  etat: EtatVue
  ouverture: boolean
  message: string | null
}

function BarreWeb({ vue, etat, ouverture, message }: PropsBarre): React.JSX.Element {
  const g = window.cartable.google
  const nonLus = useNonLusGmail()
  const naviguable = etat.phase === 'prete'
  return (
    <div className="google-barre">
      <button className="google-barre-bouton" title="Précédent (Alt ←)" aria-label="Précédent" disabled={!naviguable || !etat.peutReculer} onClick={() => g.naviguer(vue, 'retour')}>
        <ArrowLeft size={16} strokeWidth={1.7} />
      </button>
      <button className="google-barre-bouton" title="Suivant (Alt →)" aria-label="Suivant" disabled={!naviguable || !etat.peutAvancer} onClick={() => g.naviguer(vue, 'avant')}>
        <ArrowRight size={16} strokeWidth={1.7} />
      </button>
      <button className="google-barre-bouton" title="Recharger (F5)" aria-label="Recharger" disabled={!naviguable} onClick={() => g.naviguer(vue, 'recharger')}>
        <RotateCw size={15} strokeWidth={1.7} />
      </button>
      <button className="google-barre-titre" title={`Revenir à l’accueil de ${NOMS[vue]}`} disabled={!naviguable} onClick={() => g.naviguer(vue, 'accueil')}>
        {titreLisible(etat, NOMS[vue])}
      </button>
      {vue === 'gmail' && nonLus !== null && nonLus > 0 && (
        <span className="google-pastille" title="Messages non lus dans la boîte de réception">
          {nonLus} non {nonLus > 1 ? 'lus' : 'lu'}
        </span>
      )}
      <span className="google-barre-espace" />
      {ouverture && (
        <span className="google-barre-info">
          <LoaderCircle size={14} className="tourne" /> Ouverture du PDF…
        </span>
      )}
      {message && !ouverture && <span className="google-barre-info alerte">{message}</span>}
      <button className="google-barre-bouton" title="Ouvrir dans le navigateur" aria-label="Ouvrir dans le navigateur" disabled={!etat.url} onClick={() => g.ouvrirDansNavigateur(vue)}>
        <ExternalLink size={15} strokeWidth={1.7} />
      </button>
      <span className={`google-barre-progression${etat.enCours ? ' actif' : ''}`} aria-hidden />
    </div>
  )
}

/**
 * Page Cours (Classroom) ou Gmail : barre web, puis la zone où le principal place la WebContentsView.
 *
 * Une WebContentsView est toujours dessinée AU-DESSUS du DOM. Pour que la barre latérale dépliée (220 px) reste
 * visible et cliquable, la vue est « gelée » pendant le dépliement : on affiche son image (capturée dès que le
 * pointeur entre dans la barre, ~60 ms avant le dépliement) à sa place exacte, on cache la vue native, puis on la
 * remet 220 ms après le repli (le fond de la barre finit de glisser). Même mécanisme pour le glisser du séparateur
 * côte à côte et pour tout panneau qui demande un recouvrement (recouvrement.ts).
 */
export function PageGoogle({ vue }: { vue: VueWeb }): React.JSX.Element {
  const presente = useIsPresent()
  const etat = useEtatVue(vue)
  const lecteur = useLecteur(vue)
  const recouvert = useRecouvrement()
  const zoneRef = useRef<HTMLDivElement>(null)
  const fondRef = useRef<HTMLDivElement>(null)
  const separateurRef = useRef<HTMLDivElement>(null)
  const lecteurRef = useRef<HTMLDivElement>(null)
  const visible = useRef(false)
  const glisser = useRef<{ x: number; fraction: number; courante: number } | null>(null)

  const [zone, setZone] = useState<Rect | null>(null)
  const [stable, setStable] = useState(false)
  const [fraction, setFraction] = useState(lireFraction)
  const [glisse, setGlisse] = useState(false)
  const [instantane, setInstantane] = useState<string | null>(() => instantanes.get(vue) ?? null)

  useEffect(() => brancherMagasin(), [])

  useEffect(() => {
    const t = window.setTimeout(() => setStable(true), DELAI_STABLE_MS)
    return () => window.clearTimeout(t)
  }, [])

  // Zone mesurée : au montage, une fois la page immobile, puis à chaque changement de taille (fenêtre, plein écran).
  useLayoutEffect(() => {
    const el = zoneRef.current
    if (!el) return
    const mesurer = (): void => {
      const r = el.getBoundingClientRect()
      const suivante = { x: r.left, y: r.top, width: r.width, height: r.height }
      setZone((avant) => (memeRect(avant, suivante) ? avant : suivante))
    }
    mesurer()
    const observateur = new ResizeObserver(mesurer)
    observateur.observe(el)
    window.addEventListener('resize', mesurer)
    return () => {
      observateur.disconnect()
      window.removeEventListener('resize', mesurer)
    }
  }, [stable])

  /** Capture l'image de la vue affichée (juste avant de la geler). */
  const preCapturer = useCallback(() => {
    if (!visible.current) return
    void window.cartable.google.capturer(vue).then((image) => {
      if (!image) return
      instantanes.set(vue, image)
      setInstantane(image)
    })
  }, [vue])

  const barreDepliee = useBarreDepliee(preCapturer)
  const gelee = barreDepliee || recouvert || glisse

  const disposition = useMemo(
    () =>
      zone
        ? calculerDisposition({ zone, lecteur: lecteur.pdf ? lecteur.mode : null, fraction, ...DISPOSITION_DEFAUT })
        : null,
    [zone, lecteur.pdf, lecteur.mode, fraction]
  )
  const rect = rectangleAEnvoyer(zone, disposition, { presente, gelee, pleinEcran: lecteur.pleinEcran, stable })
  const cleRect = rect ? `${rect.x},${rect.y},${rect.width},${rect.height}` : ''

  useEffect(() => {
    window.cartable.google.disposer(vue, rect)
    visible.current = rect !== null && etat.phase === 'prete'
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vue, cleRect, etat.phase])

  // Page quittée : la vue est cachée (elle reste chargée pour un retour instantané).
  useEffect(() => () => window.cartable.google.disposer(vue, null), [vue])

  // Séparateur côte à côte : pendant le glisser, styles posés directement (aucun rendu React par mouvement).
  const debutGlisser = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (!disposition) return
    e.currentTarget.setPointerCapture(e.pointerId)
    glisser.current = { x: e.clientX, fraction: disposition.fraction, courante: disposition.fraction }
    setGlisse(true)
  }
  const pendantGlisser = (e: React.PointerEvent<HTMLDivElement>): void => {
    const g = glisser.current
    if (!g || !zone) return
    const utile = zone.width - DISPOSITION_DEFAUT.largeurSeparateur
    const d = calculerDisposition({ zone, lecteur: 'cote-a-cote', fraction: g.fraction - (e.clientX - g.x) / utile, ...DISPOSITION_DEFAUT })
    if (!d.vue || !d.lecteur || !d.separateur) return
    g.courante = d.fraction
    if (fondRef.current) Object.assign(fondRef.current.style, { width: `${d.vue.width}px` })
    if (separateurRef.current) Object.assign(separateurRef.current.style, { left: `${d.separateur.x}px` })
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

  const contenuLecteur =
    lecteur.pdf && disposition?.lecteur ? (
      <Suspense
        fallback={
          <div className="pdf-attente">
            <LoaderCircle size={18} className="tourne" /> Ouverture du lecteur…
          </div>
        }
      >
        <LecteurPdf vue={vue} pdf={lecteur.pdf} mode={lecteur.mode} replie={disposition.replie} pleinEcran={lecteur.pleinEcran} />
      </Suspense>
    ) : null

  return (
    <div className="google-page">
      <BarreWeb vue={vue} etat={etat} ouverture={lecteur.ouverture} message={lecteur.message} />
      <div className="google-zone" ref={zoneRef}>
        {disposition?.vue && (
          <div className="google-fond" ref={fondRef} style={styleRect(disposition.vue)}>
            <FondVue vue={vue} etat={etat} instantane={instantane} />
          </div>
        )}
        {disposition?.separateur && (
          <div
            className={`google-separateur${glisse ? ' actif' : ''}`}
            ref={separateurRef}
            style={styleRect(disposition.separateur)}
            role="separator"
            aria-orientation="vertical"
            aria-label="Partage entre la page et le PDF"
            onPointerEnter={preCapturer}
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
          <div className="google-lecteur" ref={lecteurRef} style={styleRect(disposition.lecteur)}>
            {lecteur.pleinEcran ? createPortal(<div className="pdf-plein-ecran">{contenuLecteur}</div>, document.body) : contenuLecteur}
          </div>
        )}
      </div>
    </div>
  )
}
