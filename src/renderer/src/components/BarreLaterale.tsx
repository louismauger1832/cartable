import { useCallback, useEffect, useRef, useState, type ComponentType } from 'react'
import { motion } from 'motion/react'
import { BookOpen, CalendarDays, HardDrive, House, Calculator, Mail, School, Settings, Sparkles, ArrowUpRight, type LucideProps } from 'lucide-react'
import type { OutilId, PageId } from '../../../shared/types'
import { useMagnetique } from '../hooks/useMagnetique'
import { ServerBadge } from './ServerBadge'
import { PanneauServeur } from './serveur/PanneauServeur'
import { useServeur } from './serveur/useServeur'
import { useNonLusGmail } from './gmail/useGmail'
import { surAller } from './agenda/aller'

type Icone = ComponentType<LucideProps>

/** Couleur de rubrique (theme/variables.css) : classe .rub-<id> sur l'item, et data-rubrique sur <html> pour la page active. */
type Rubrique = PageId | 'outils'

const ONGLETS: Array<{ id: PageId; libelle: string; icone: Icone }> = [
  { id: 'accueil', libelle: 'Accueil', icone: House },
  { id: 'cours', libelle: 'Cours', icone: BookOpen },
  { id: 'gmail', libelle: 'Gmail', icone: Mail },
  { id: 'agenda', libelle: 'Agenda', icone: CalendarDays },
  { id: 'drive', libelle: 'Drive', icone: HardDrive }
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
const RAYON_ITEM = 12

interface ItemProps {
  libelle: string
  rubrique: Rubrique
  icone: Icone
  deplie: boolean
  actif?: boolean
  externe?: boolean
  /** Nombre affiché en pastille sur l'icône (non-lus Gmail). */
  pastille?: number | null
  onClick: () => void
}

function Item({ libelle, rubrique, icone: IconeItem, deplie, actif = false, externe = false, pastille = null, onClick }: ItemProps): React.JSX.Element {
  const aimant = useMagnetique<HTMLSpanElement>()
  return (
    <button
      className={`nav-item rub-${rubrique}${actif ? ' actif' : ''}`}
      onClick={onClick}
      title={deplie ? undefined : libelle}
      aria-label={libelle}
      aria-current={actif ? 'page' : undefined}
    >
      {/* Fonds animés en « layout » motion (FLIP : transform uniquement) quand l'item passe de 44 à 200 px.
          La pastille colorée (.nav-tuile, 40 px) est dans l'icône : elle suit l'effet magnétique avec elle. */}
      <motion.span layout className="nav-item-survol" style={{ borderRadius: RAYON_ITEM }} transition={RESSORT_BARRE} />
      {actif && (
        <motion.span layoutId="nav-actif" className="nav-actif-fond" style={{ borderRadius: RAYON_ITEM }} transition={RESSORT_INDICATEUR} />
      )}
      <motion.span ref={aimant.ref} className="nav-icone" style={aimant.style}>
        <span className="nav-tuile" aria-hidden />
        <IconeItem size={20} strokeWidth={2.1} />
        {pastille ? <span className="nav-pastille">{pastille > 99 ? '99+' : pastille}</span> : null}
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
  const nonLus = useNonLusGmail()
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

  // Encart serveur (J2) : état poussé par le principal ; panneau de détail ouvert au clic ou depuis une notification.
  const serveur = useServeur()
  const [panneauServeur, setPanneauServeur] = useState(false)
  const fermerPanneau = useCallback(() => setPanneauServeur(false), [])
  useEffect(() => window.cartable.serveur.surOuvrirPanneau(() => setPanneauServeur(true)), [])
  const configurerServeur = (): void => {
    setPanneauServeur(false)
    surPage('parametres')
  }
  const cliquerEncart = (): void => {
    if (serveur.etat === 'inconnu') {
      configurerServeur()
      return
    }
    // La barre dépliée couvrirait la gauche du panneau : elle se replie, et se rouvre au prochain survol.
    window.clearTimeout(minuterie.current)
    setDeplie(false)
    setPanneauServeur((o) => !o)
  }

  // Tuiles de l'Accueil : aller à une page, ou ouvrir le panneau du serveur.
  const serveurInconnu = serveur.etat === 'inconnu'
  useEffect(
    () =>
      surAller((d) => {
        if (d !== 'serveur') return surPage(d)
        if (serveurInconnu) return surPage('parametres')
        window.clearTimeout(minuterie.current)
        setDeplie(false)
        setPanneauServeur(true)
      }),
    [surPage, serveurInconnu]
  )

  const ouvrirOutil = (id: OutilId): void => {
    void window.cartable.outils.ouvrir(id)
  }

  return (
    <>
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
        <ServerBadge instantane={serveur} deplie={deplie} ouvert={panneauServeur} surClic={cliquerEncart} />
        <Separateur deplie={deplie} style={{ marginTop: 0 }} />

        <div className="nav-groupe">
          {ONGLETS.map((o) => (
            <Item key={o.id} libelle={o.libelle} rubrique={o.id} icone={o.icone} deplie={deplie} actif={page === o.id} pastille={o.id === 'gmail' ? nonLus : null} onClick={() => surPage(o.id)} />
          ))}
        </div>

        <div className="nav-espace" />

        <div className="nav-titre">
          <motion.span className="nav-titre-trait" initial={false} animate={{ opacity: deplie ? 0 : 1 }} transition={{ duration: 0.12 }} />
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
            <Item key={o.id} libelle={o.libelle} rubrique="outils" icone={o.icone} deplie={deplie} externe onClick={() => ouvrirOutil(o.id)} />
          ))}
        </div>

        <Separateur deplie={deplie} />

        <div className="nav-groupe">
          <Item libelle="Paramètres" rubrique="parametres" icone={Settings} deplie={deplie} actif={page === 'parametres'} onClick={() => surPage('parametres')} />
        </div>
      </nav>
      {/* Hors de <nav> dans l'arbre React : survoler le panneau ne déplie pas la barre. */}
      <PanneauServeur ouvert={panneauServeur} instantane={serveur} fermer={fermerPanneau} configurer={configurerServeur} />
    </>
  )
}
