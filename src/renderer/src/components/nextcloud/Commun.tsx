import { useEffect, useLayoutEffect, useRef, useState, type ComponentType, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'motion/react'
import { ChevronRight, CircleAlert, CircleCheck, Ellipsis, X, type LucideProps } from 'lucide-react'
import { EclatCarte } from '../EclatCarte'

const DOUX = [0.22, 1, 0.36, 1] as const

/** Étape du fil d'Ariane (`null` : racine). */
export interface Etape {
  id: string | null
  nom: string
}

export function FilAriane({ fil, surEtape }: { fil: Etape[]; surEtape: (i: number) => void }): React.JSX.Element {
  return (
    <nav className="drive-fil nc-fil" aria-label="Fil d’Ariane">
      {fil.map((e, i) => (
        <span key={`${e.id ?? 'racine'}-${i}`} className="drive-fil-morceau">
          {i > 0 && <ChevronRight size={14} strokeWidth={1.7} className="drive-fil-separateur" />}
          {i === fil.length - 1 ? (
            <span className="drive-fil-etape courante" aria-current="page" title={e.nom}>
              {e.nom}
            </span>
          ) : (
            <button className="drive-fil-etape" onClick={() => surEtape(i)} title={e.nom}>
              {e.nom}
            </button>
          )}
        </span>
      ))}
    </nav>
  )
}

// ---------- Boîte de dialogue ----------

/** Boîte au-dessus de la page. Échap ou un clic à côté la ferment SANS rien faire. Le focus va sur l'élément `data-focus`. */
export function Boite({ titre, children, surFermer }: { titre: string; children: ReactNode; surFermer: () => void }): React.JSX.Element {
  const boite = useRef<HTMLDivElement>(null)
  const fermer = useRef(surFermer)
  fermer.current = surFermer

  useEffect(() => {
    const avant = document.activeElement
    boite.current?.querySelector<HTMLElement>('[data-focus]')?.focus()
    const touche = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        fermer.current()
      } else if (e.key === 'Tab' && boite.current) {
        // Le focus reste dans la boîte.
        const cibles = [...boite.current.querySelectorAll<HTMLElement>('button:not(:disabled), input')]
        const bord = e.shiftKey ? cibles[0] : cibles[cibles.length - 1]
        if (document.activeElement === bord || !boite.current.contains(document.activeElement)) {
          e.preventDefault()
          ;(e.shiftKey ? cibles[cibles.length - 1] : cibles[0])?.focus()
        }
      }
    }
    window.addEventListener('keydown', touche, true)
    return () => {
      window.removeEventListener('keydown', touche, true)
      if (avant instanceof HTMLElement) avant.focus()
    }
  }, [])

  return createPortal(
    <motion.div
      className="nc-voile"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.12 }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) surFermer()
      }}
    >
      <motion.div
        ref={boite}
        className="carte nc-boite"
        role="dialog"
        aria-modal="true"
        aria-label={titre}
        initial={{ opacity: 0, scale: 0.97 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.16, ease: DOUX }}
      >
        <EclatCarte />
        <h2 className="nc-boite-titre">{titre}</h2>
        {children}
      </motion.div>
    </motion.div>,
    document.body
  )
}

// ---------- Menu d'actions ----------

export interface Action {
  libelle: string
  icone: ComponentType<LucideProps>
  faire: () => void
  danger?: boolean
}

export interface PlaceMenu {
  x: number
  y: number
  actions: Action[]
}

/** Menu d'une ligne, posé dans `body` : les lignes ont leur propre zone de dessin, un menu à l'intérieur serait coupé. */
export function Menu({ x, y, actions, surFermer }: PlaceMenu & { surFermer: () => void }): React.JSX.Element {
  const menu = useRef<HTMLDivElement>(null)
  const fermer = useRef(surFermer)
  fermer.current = surFermer
  const [place, setPlace] = useState({ left: x, top: y })

  useLayoutEffect(() => {
    const m = menu.current
    if (!m) return
    setPlace({
      left: Math.max(8, Math.min(x, window.innerWidth - m.offsetWidth - 8)),
      top: Math.max(8, Math.min(y, window.innerHeight - m.offsetHeight - 8))
    })
    m.querySelector<HTMLElement>('button')?.focus()
  }, [x, y])

  useEffect(() => {
    const dehors = (e: Event): void => {
      if (!(e.target instanceof Node) || !menu.current?.contains(e.target)) fermer.current()
    }
    const touche = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' || e.key === 'Tab') {
        e.preventDefault()
        fermer.current()
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        const boutons = [...(menu.current?.querySelectorAll<HTMLElement>('button') ?? [])]
        const i = boutons.indexOf(document.activeElement as HTMLElement)
        boutons[(i + (e.key === 'ArrowDown' ? 1 : -1) + boutons.length) % boutons.length]?.focus()
      }
    }
    const fin = (): void => fermer.current()
    window.addEventListener('pointerdown', dehors, true)
    window.addEventListener('wheel', dehors, { capture: true, passive: true })
    window.addEventListener('keydown', touche, true)
    window.addEventListener('resize', fin)
    return () => {
      window.removeEventListener('pointerdown', dehors, true)
      window.removeEventListener('wheel', dehors, true)
      window.removeEventListener('keydown', touche, true)
      window.removeEventListener('resize', fin)
    }
  }, [])

  return createPortal(
    <motion.div ref={menu} className="nc-menu" role="menu" style={place} initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.12, ease: DOUX }}>
      {actions.map(({ libelle, icone: Icone, faire, danger }) => (
        <button
          key={libelle}
          role="menuitem"
          className={`nc-menu-action${danger ? ' danger' : ''}`}
          onClick={() => {
            surFermer()
            faire()
          }}
        >
          <Icone size={15} strokeWidth={1.7} />
          {libelle}
        </button>
      ))}
    </motion.div>,
    document.body
  )
}

/** Bouton « … » d'une ligne. */
export function BoutonMenu({ nom, surOuvrir }: { nom: string; surOuvrir: (x: number, y: number) => void }): React.JSX.Element {
  return (
    <button
      className="drive-bouton nc-ligne-menu"
      aria-label={`Actions pour ${nom}`}
      title="Actions"
      aria-haspopup="menu"
      onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect()
        surOuvrir(r.right - 230, r.bottom + 4)
      }}
    >
      <Ellipsis size={16} strokeWidth={1.8} />
    </button>
  )
}

// ---------- Messages ----------

export interface Avis {
  ok: boolean
  titre: string
  detail?: string
}

export function Bandeau({ avis, surFermer, children }: { avis: Avis; surFermer?: () => void; children?: ReactNode }): React.JSX.Element {
  return (
    <div className={`nc-bandeau${avis.ok ? '' : ' alerte'}`} role={avis.ok ? 'status' : 'alert'}>
      {avis.ok ? <CircleCheck size={16} strokeWidth={1.8} /> : <CircleAlert size={16} strokeWidth={1.8} />}
      <div className="nc-bandeau-texte">
        <strong>{avis.titre}</strong>
        {avis.detail && <span>{avis.detail}</span>}
      </div>
      {children}
      {surFermer && (
        <button className="drive-bouton" onClick={surFermer} aria-label="Fermer le message">
          <X size={14} strokeWidth={1.8} />
        </button>
      )}
    </div>
  )
}

/** Barre d'avancement : seule l'échelle change (aucune mise en page). */
export function Avancement({ valeur, libelle }: { valeur: number; libelle: string }): React.JSX.Element {
  return (
    <div className="nc-avancement" role="progressbar" aria-label={libelle} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(valeur * 100)}>
      <span style={{ transform: `scaleX(${valeur})` }} />
    </div>
  )
}

export function Vide({ icone: Icone, titre, texte, children }: { icone: ComponentType<LucideProps>; titre: string; texte?: string; children?: ReactNode }): React.JSX.Element {
  return (
    <div className="drive-vide">
      <Icone size={26} strokeWidth={1.6} />
      <strong>{titre}</strong>
      {texte && <span className="nc-vide-texte">{texte}</span>}
      {children}
    </div>
  )
}
