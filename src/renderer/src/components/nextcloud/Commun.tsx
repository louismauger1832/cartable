import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ComponentType, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'motion/react'
import { ChevronRight, CircleAlert, CircleCheck, Ellipsis, X, type LucideProps } from 'lucide-react'
import { EclatCarte } from '../EclatCarte'
import { CodeErreur } from '../CodeErreur'
import { DELAI_ACTION_MS, PileBoites, clicVoulu } from './pile'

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

const pile = new PileBoites()

/** Nombre de boîtes et de menus ouverts. */
export const useBoitesOuvertes = (): number => useSyncExternalStore(pile.abonner, pile.nombre)

/** Le deuxième clic du double clic qui vient de fermer une boîte ne doit pas tomber sur la page. */
function avalerDoubleClic(): void {
  const avaler = (e: MouseEvent): void => {
    if (e.detail < 2) return
    e.preventDefault()
    e.stopPropagation()
  }
  window.addEventListener('click', avaler, true)
  window.setTimeout(() => window.removeEventListener('click', avaler, true), DELAI_ACTION_MS)
}

/**
 * Bouton qui fait quelque chose (supprimer, remplacer, envoyer…) : inactif pendant ses 400 premières millisecondes, et sourd au
 * deuxième clic d'un double clic. « Annuler » et « Fermer », sans conséquence, restent de simples boutons.
 */
export function BoutonAction({ className = 'bouton', disabled = false, onClick, children }: { className?: string; disabled?: boolean; onClick: () => void; children: ReactNode }): React.JSX.Element {
  const apparu = useRef(Infinity)
  const [pret, setPret] = useState(false)
  useEffect(() => {
    apparu.current = performance.now()
    const t = window.setTimeout(() => setPret(true), DELAI_ACTION_MS)
    return () => window.clearTimeout(t)
  }, [])
  return (
    <button
      className={className}
      disabled={disabled || !pret}
      onClick={(e) => {
        // Marge d'une image : la minuterie et l'horloge ne tombent pas exactement au même instant.
        if (clicVoulu(apparu.current, performance.now() + 16, e.detail)) onClick()
      }}
    >
      {children}
    </button>
  )
}

/**
 * Boîte au-dessus de la page. Échap ou un clic à côté la ferment SANS rien faire. Le focus va sur
 * l'élément `data-focus`, sinon sur la boîte elle-même : jamais sur une action. Seule la boîte du dessus réagit au clavier.
 */
export function Boite({ titre, children, surFermer }: { titre: string; children: ReactNode; surFermer: () => void }): React.JSX.Element {
  const boite = useRef<HTMLDivElement>(null)
  const fermer = useRef(surFermer)
  fermer.current = surFermer

  const ouverte = useRef(0)

  useEffect(() => {
    ouverte.current = performance.now()
    const { marque, sortir } = pile.entrer()
    const avant = document.activeElement
    ;(boite.current?.querySelector<HTMLElement>('[data-focus]') ?? boite.current)?.focus()
    const touche = (e: KeyboardEvent): void => {
      if (!pile.dessus(marque)) return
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
      sortir()
      avalerDoubleClic()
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
        if (e.target === e.currentTarget && clicVoulu(ouverte.current, performance.now(), e.detail)) surFermer()
      }}
    >
      <motion.div
        ref={boite}
        tabIndex={-1}
        className="carte nc-boite rub-cloud"
        role="dialog"
        aria-modal="true"
        aria-label={titre}
        initial={{ opacity: 0, scale: 0.97 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.16, ease: DOUX }}
      >
        <EclatCarte />
        {/* Le défilement est dans un bloc à part : le bord lumineux de la carte (1 px au-delà) ne crée pas de barres. */}
        <div className="nc-boite-corps">
          <h2 className="nc-boite-titre">{titre}</h2>
          {children}
        </div>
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
    const { marque, sortir } = pile.entrer()
    const dehors = (e: Event): void => {
      if (!(e.target instanceof Node) || !menu.current?.contains(e.target)) fermer.current()
    }
    const touche = (e: KeyboardEvent): void => {
      if (!pile.dessus(marque)) return
      if (e.key === 'Escape' || e.key === 'Tab') {
        e.preventDefault()
        e.stopPropagation()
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
      sortir()
    }
  }, [])

  return createPortal(
    <motion.div ref={menu} className="nc-menu rub-cloud" role="menu" style={place} initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.12, ease: DOUX }}>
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
  /** Code stable (`CAR-…`), affiché à côté du titre (J5c). */
  code?: string
}

export function Bandeau({ avis, surFermer, children }: { avis: Avis; surFermer?: () => void; children?: ReactNode }): React.JSX.Element {
  return (
    <div className={`nc-bandeau${avis.ok ? '' : ' alerte'}`} role={avis.ok ? 'status' : 'alert'}>
      {avis.ok ? <CircleCheck size={16} strokeWidth={1.8} /> : <CircleAlert size={16} strokeWidth={1.8} />}
      <div className="nc-bandeau-texte">
        <strong>
          {avis.titre}
          <CodeErreur code={avis.code} className="nc-code" />
        </strong>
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

export function Vide({ icone: Icone, titre, texte, code, children }: { icone: ComponentType<LucideProps>; titre: string; texte?: string; code?: string; children?: ReactNode }): React.JSX.Element {
  return (
    <div className="drive-vide">
      <Icone size={26} strokeWidth={1.6} />
      <strong>
        {titre}
        <CodeErreur code={code} className="nc-code" />
      </strong>
      {texte && <span className="nc-vide-texte">{texte}</span>}
      {children}
    </div>
  )
}
