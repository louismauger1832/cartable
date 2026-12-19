import { motion } from 'motion/react'
import { codeEncart, libelleEncart, type EtatEncart, type InstantaneServeur } from '../../../shared/serveur'
import { CodeErreur } from './CodeErreur'
import iconeHorsReseau from '../assets/tailscale-hors-reseau.svg'
import './serveur/serveur.css'

/** Couleur de la pastille : couleurs d'état réservées à l'encart (theme/variables.css). */
export const COULEUR_ETAT: Record<EtatEncart, string> = {
  ok: 'var(--etat-ok)',
  alerte: 'var(--etat-alerte)',
  hors_tension: 'var(--etat-hors-tension)',
  hors_reseau: 'var(--etat-inconnu)',
  jeton_refuse: 'var(--etat-inconnu)',
  attente: 'var(--etat-inconnu)',
  inconnu: 'var(--etat-inconnu)'
}

/** Libellé complet, utilisé comme info-bulle et pour les lecteurs d'écran. */
export function libelleServeur(instantane: Pick<InstantaneServeur, 'etat' | 'donnees'> & Partial<Pick<InstantaneServeur, 'codeErreur'>>): string {
  const l = libelleEncart(instantane)
  return `${l.titre} : ${l.detail.charAt(0).toLowerCase()}${l.detail.slice(1)} (${codeEncart(instantane)})`
}

interface Props {
  instantane: InstantaneServeur
  deplie: boolean
  /** Le panneau de détail est ouvert. */
  ouvert: boolean
  surClic: () => void
}

/** Encart serveur (haut de la barre latérale) : pastille + libellé. Clic : panneau de détail (ou Paramètres). */
export function ServerBadge({ instantane, deplie, ouvert, surClic }: Props): React.JSX.Element {
  const { etat } = instantane
  const l = libelleEncart(instantane)
  const pulse = etat === 'alerte' || etat === 'hors_tension'
  const configurer = etat === 'inconnu'
  return (
    <button
      type="button"
      className={`serveur serveur-bouton${ouvert ? ' ouvert' : ''}`}
      title={deplie ? undefined : libelleServeur(instantane)}
      aria-label={configurer ? 'Configurer le serveur dans les Paramètres' : `${libelleServeur(instantane)}. Ouvrir le détail`}
      aria-expanded={configurer ? undefined : ouvert}
      aria-haspopup={configurer ? undefined : 'dialog'}
      data-etat={etat}
      onClick={surClic}
    >
      <span className="serveur-pastille-zone" aria-hidden>
        {etat === 'hors_reseau' ? (
          <img className="serveur-icone" src={iconeHorsReseau} alt="" />
        ) : (
          <span
            className={`serveur-pastille${pulse ? ' pulse-douce' : ''}${etat === 'attente' ? ' attente' : ''}`}
            style={{ ['--couleur-etat' as string]: COULEUR_ETAT[etat] }}
          />
        )}
      </span>
      <motion.span
        className="serveur-textes"
        initial={false}
        animate={{ opacity: deplie ? 1 : 0, x: deplie ? 0 : -6 }}
        transition={{ duration: 0.18, delay: deplie ? 0.05 : 0 }}
        role="status"
        aria-live="polite"
      >
        <span className="serveur-titre">{l.titre}</span>
        <span className={`serveur-detail${configurer ? ' accent' : ''}`}>
          {l.detail}
          {/* Le code (J5c) : étiquette seule ici (on est déjà dans un bouton) ; cliquable dans le panneau. Pas en vert. */}
          {etat !== 'ok' && <CodeErreur code={codeEncart(instantane)} interactif={false} className="serveur-code" />}
        </span>
      </motion.span>
    </button>
  )
}
