import type { ComponentType } from 'react'
import { motion } from 'motion/react'
import { Check, type LucideProps } from 'lucide-react'
import { EclatCarte } from './EclatCarte'

interface Props {
  icone: ComponentType<LucideProps>
  titre: string
  jalon: string
  description: string
  aVenir: string[]
}

/** Page d'attente soignée : annonce le jalon où la fonction arrive. */
export function PageAttente({ icone: Icone, titre, jalon, description, aVenir }: Props): React.JSX.Element {
  return (
    <div className="page page-centree">
      <motion.section
        className="carte attente"
        initial={{ opacity: 0, scale: 0.985 }}
        animate={{ opacity: 1, scale: 1 }}
        // Démarre avec l'entrée de page (même montage) et dure comme elle : 90 ms de sortie + 160 ms = 250 ms au total.
        transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
      >
        <EclatCarte />
        <div className="attente-lueur-zone" aria-hidden>
          <div className="attente-lueur" />
        </div>
        <div className="attente-icone">
          <Icone size={32} strokeWidth={1.6} />
        </div>
        <h1 className="attente-titre">{titre}</h1>
        <div className="attente-jalon">
          <span className="attente-jalon-point" />
          Arrive au jalon {jalon}
        </div>
        <p className="attente-description">{description}</p>
        <ul className="attente-liste">
          {aVenir.map((ligne) => (
            <li key={ligne}>
              <span className="attente-liste-puce">
                <Check size={13} strokeWidth={2} />
              </span>
              {ligne}
            </li>
          ))}
        </ul>
      </motion.section>
    </div>
  )
}
