import { motion } from 'motion/react'
import type { EtatServeur } from '../../../shared/types'
import iconeHorsReseau from '../assets/tailscale-hors-reseau.svg'

const LIBELLES: Record<EtatServeur, { titre: string; detail: string; couleur: string }> = {
  ok: { titre: 'Serveur', detail: 'Tout va bien', couleur: 'var(--etat-ok)' },
  alerte: { titre: 'Serveur', detail: 'Un problème à voir', couleur: 'var(--etat-alerte)' },
  hors_tension: { titre: 'Serveur', detail: 'Hors tension', couleur: 'var(--etat-hors-tension)' },
  hors_reseau: { titre: 'Hors du tailnet', detail: 'Ce PC n’est pas sur Tailscale', couleur: 'var(--etat-inconnu)' },
  inconnu: { titre: 'Serveur : arrive en J2', detail: 'Bientôt en direct', couleur: 'var(--etat-inconnu)' }
}

/** Libellé complet, utilisé comme info-bulle et pour les lecteurs d'écran. */
export function libelleServeur(etat: EtatServeur): string {
  if (etat === 'inconnu') return 'Serveur : arrive en J2'
  const l = LIBELLES[etat]
  return `${l.titre} : ${l.detail.toLowerCase()}`
}

/** Encart serveur (haut de la barre latérale). En J1 il reste à l'état « inconnu ». */
export function ServerBadge({ etat, deplie }: { etat: EtatServeur; deplie: boolean }): React.JSX.Element {
  const l = LIBELLES[etat]
  const pulse = etat === 'alerte' || etat === 'hors_tension'
  return (
    <div className="serveur" title={deplie ? undefined : libelleServeur(etat)} aria-label={libelleServeur(etat)} role="status">
      <div className="serveur-pastille-zone">
        {etat === 'hors_reseau' ? (
          <img className="serveur-icone" src={iconeHorsReseau} alt="" />
        ) : (
          <span className={`serveur-pastille${pulse ? ' pulse' : ''}`} style={{ ['--couleur-etat' as string]: l.couleur }} />
        )}
      </div>
      <motion.div
        className="serveur-textes"
        initial={false}
        animate={{ opacity: deplie ? 1 : 0, x: deplie ? 0 : -6 }}
        transition={{ duration: 0.18, delay: deplie ? 0.05 : 0 }}
      >
        <span className="serveur-titre">{l.titre}</span>
        <span className="serveur-detail">{l.detail}</span>
      </motion.div>
    </div>
  )
}
