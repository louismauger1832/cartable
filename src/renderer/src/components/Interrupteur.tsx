import { motion } from 'motion/react'

interface Props {
  actif: boolean
  surChangement: (actif: boolean) => void
  libelle: string
  desactive?: boolean
}

/** Interrupteur accessible (role="switch"), bouton à ressort. */
export function Interrupteur({ actif, surChangement, libelle, desactive = false }: Props): React.JSX.Element {
  return (
    <button
      className="interrupteur"
      role="switch"
      aria-checked={actif}
      aria-label={libelle}
      disabled={desactive}
      onClick={() => surChangement(!actif)}
    >
      <motion.span className="interrupteur-bouton" layout transition={{ type: 'spring', stiffness: 700, damping: 38 }} />
    </button>
  )
}
