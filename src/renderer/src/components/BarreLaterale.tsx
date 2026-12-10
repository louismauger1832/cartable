import { useEffect, useRef, useState, type ComponentType } from 'react'
import { motion } from 'motion/react'
import { BookOpen, Calculator, Mail, School, Settings, Sparkles, ArrowUpRight, type LucideProps } from 'lucide-react'
import type { OutilId, PageId } from '../../../shared/types'
import { useMagnetique } from '../hooks/useMagnetique'
import { ServerBadge } from './ServerBadge'

type Icone = ComponentType<LucideProps>

const ONGLETS: Array<{ id: PageId; libelle: string; icone: Icone }> = [
  { id: 'cours', libelle: 'Cours', icone: BookOpen },
  { id: 'gmail', libelle: 'Gmail', icone: Mail }
]

const OUTILS_NAV: Array<{ id: OutilId; libelle: string; icone: Icone }> = [
  { id: 'calculatrice', libelle: 'Calculatrice', icone: Calculator },
  { id: 'ecole-directe', libelle: 'École Directe', icone: School },
  { id: 'claude-code', libelle: 'Claude Code', icone: Sparkles }
]

// Ressorts motion : calculés sur le temps réel écoulé, ils suivent la fréquence de l'écran (240 Hz visé).
const RESSORT_BARRE = { type: 'spring', stiffness: 420, damping: 36, mass: 0.8 } as const
const RESSORT_INDICATEUR = { type: 'spring', stiffness: 500, damping: 38 } as const
const DECALAGE_REPLIE = -156 // 64 − 220 : le fond (220 px) est décalé pour n'en montrer que 64 px
const RAYON_ITEM = 10

interface ItemProps {
  libelle: string
  icone: Icone
  deplie: boolean
  actif?: boolean
  externe?: boolean
  onClick: () => void
}

function Item({ libelle, icone: IconeItem, deplie, actif = false, externe = false, onClick }: ItemProps): React.JSX.Element {
  const aimant = useMagnetique<HTMLSpanElement>()
  return (
    <button
      className={`nav-item${actif ? ' actif' : ''}`}
      onClick={onClick}
      title={deplie ? undefined : libelle}
      aria-label={libelle}
      aria-current={actif ? 'page' : undefined}
    >
      {/* Fonds animés en « layout » motion (FLIP : transform uniquement) quand l'item passe de 44 à 200 px. */}
      <motion.span layout className="nav-item-survol" style={{ borderRadius: RAYON_ITEM }} transition={RESSORT_BARRE} />
      {actif && (
        <motion.span layoutId="nav-actif" className="nav-actif-fond" style={{ borderRadius: RAYON_ITEM }} transition={RESSORT_INDICATEUR} />
      )}
      <motion.span ref={aimant.ref} className="nav-icone" style={aimant.style}>
        <IconeItem size={20} strokeWidth={1.7} />
      </motion.span>
      <motion.span
        className="nav-libelle"
        initial={false}
        animate={{ opacity: deplie ? 1 : 0, x: deplie ? 0 : -6 }}
        transition={{ duration: 0.18, delay: deplie ? 0.05 : 0 }}
      >
        {libelle}
      </motion.span>
      {externe && (
        <motion.span
          className="nav-item-externe"
          initial={false}
          animate={{ opacity: deplie ? 1 : 0 }}
          transition={{ duration: 0.18, delay: deplie ? 0.08 : 0 }}
        >
          <ArrowUpRight size={14} strokeWidth={1.7} />
        </motion.span>
      )}
    </button>
  )
}

/** Séparateur : trait court (barre repliée) + trait long qui apparaît en fondu (barre dépliée). */
function Separateur({ deplie, style }: { deplie: boolean; style?: React.CSSProperties }): React.JSX.Element {
  return (
    <div className="nav-separateur" style={style}>
      <motion.span className="nav-separateur-long" initial={false} animate={{ opacity: deplie ? 1 : 0 }} transition={{ duration: 0.18 }} />
    </div>
  )
}

interface Props {
  page: PageId
  surPage: (page: PageId) => void
}

/** Barre latérale repliée (64 px) qui s'étend au survol (220 px) par-dessus le contenu. */
export function BarreLaterale({ page, surPage }: Props): React.JSX.Element {
  const [deplie, setDeplie] = useState(false)
  const minuterie = useRef<number | undefined>(undefined)

  // Petits délais d'intention (pas d'animation) : évitent que la barre s'ouvre quand la souris ne fait que passer.
  const entrer = (): void => {
    window.clearTimeout(minuterie.current)
    minuterie.current = window.setTimeout(() => setDeplie(true), 60)
  }
  const sortir = (): void => {
    window.clearTimeout(minuterie.current)
    minuterie.current = window.setTimeout(() => setDeplie(false), 140)
  }
  useEffect(() => () => window.clearTimeout(minuterie.current), [])

  const ouvrirOutil = (id: OutilId): void => {
    void window.cartable.outils.ouvrir(id)
  }

  return (
    <nav
      className={`barre-laterale${deplie ? ' deplie' : ''}`}
      onPointerEnter={entrer}
      onPointerLeave={sortir}
      aria-label="Navigation"
    >
      <motion.div className="barre-fond" initial={false} animate={{ x: deplie ? 0 : DECALAGE_REPLIE }} transition={RESSORT_BARRE}>
        <motion.div
          className="barre-fond-ombre"
          initial={false}
          animate={{ opacity: deplie ? 1 : 0 }}
          transition={{ duration: 0.2 }}
        />
      </motion.div>
      <ServerBadge etat="inconnu" deplie={deplie} />
      <Separateur deplie={deplie} style={{ marginTop: 0 }} />

      <div className="nav-groupe">
        {ONGLETS.map((o) => (
          <Item key={o.id} libelle={o.libelle} icone={o.icone} deplie={deplie} actif={page === o.id} onClick={() => surPage(o.id)} />
        ))}
      </div>

      <div className="nav-espace" />

      <div className="nav-titre">
        <span className="nav-titre-trait" />
        <motion.span
          className="nav-titre-trait-long"
          initial={false}
          animate={{ opacity: deplie ? 1 : 0 }}
          transition={{ duration: 0.18 }}
        />
        <motion.span
          className="nav-titre-texte"
          initial={false}
          animate={{ opacity: deplie ? 1 : 0 }}
          transition={{ duration: 0.18, delay: deplie ? 0.05 : 0 }}
        >
          Outils
        </motion.span>
      </div>
      <div className="nav-groupe">
        {OUTILS_NAV.map((o) => (
          <Item key={o.id} libelle={o.libelle} icone={o.icone} deplie={deplie} externe onClick={() => ouvrirOutil(o.id)} />
        ))}
      </div>

      <Separateur deplie={deplie} />

      <div className="nav-groupe">
        <Item libelle="Paramètres" icone={Settings} deplie={deplie} actif={page === 'parametres'} onClick={() => surPage('parametres')} />
      </div>
    </nav>
  )
}
