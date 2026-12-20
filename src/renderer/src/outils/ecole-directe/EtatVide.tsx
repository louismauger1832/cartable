import { Plug, RefreshCw, School } from 'lucide-react'
import type { ErreurED, EtatED } from '../../../../shared/ecoledirecte'
import { CodeErreur } from '../../components/CodeErreur'
import { EclatCarte } from '../../components/EclatCarte'
import { messageNonConnecte, type VueED } from './logique'
import { ouvrirConnecteurs } from './api'

interface Props {
  vue: Exclude<VueED, 'donnees'>
  etat: EtatED | null
  erreur: ErreurED | null
  enCours: boolean
  surReessayer: () => void
  surActualiser: () => void
}

/** Écran quand il n'y a rien à montrer : chargement, module indisponible, non connecté, pas encore de données. */
export function EtatVide({ vue, etat, erreur, enCours, surReessayer, surActualiser }: Props): React.JSX.Element {
  if (vue === 'chargement') {
    return (
      <div className="ed-vide" aria-busy>
        <div className="ed-vide-carte carte">
          <EclatCarte />
          <div className="ed-vide-icone">
            <RefreshCw size={24} strokeWidth={1.7} className="ed-tourne actif" />
          </div>
          <div className="ed-vide-titre">Connexion à École Directe…</div>
        </div>
      </div>
    )
  }

  if (vue === 'indisponible') {
    return (
      <div className="ed-vide">
        <div className="ed-vide-carte carte">
          <EclatCarte />
          <div className="ed-vide-icone">
            <School size={26} strokeWidth={1.7} />
          </div>
          <div className="ed-vide-titre">École Directe ne répond pas</div>
          <p className="ed-vide-detail">Le module École Directe de Cartable n’est pas encore prêt. Réessaie dans un instant.</p>
          <button type="button" className="bouton" onClick={surReessayer}>
            <RefreshCw size={15} strokeWidth={1.9} /> Réessayer
          </button>
        </div>
      </div>
    )
  }

  if (vue === 'non_connecte') {
    const m = messageNonConnecte(etat)
    const code = etat?.erreur?.code || null
    return (
      <div className="ed-vide">
        <div className="ed-vide-carte carte">
          <EclatCarte />
          <div className="ed-vide-icone">
            <Plug size={26} strokeWidth={1.7} />
          </div>
          <div className="ed-vide-titre">
            {m.titre}
            <CodeErreur code={code} />
          </div>
          <p className="ed-vide-detail">{etat?.erreur?.detail ?? m.detail}</p>
          <button type="button" className="bouton principal" onClick={ouvrirConnecteurs}>
            Ouvrir les Connecteurs
          </button>
          <p className="ed-vide-chemin">Paramètres → Connecteurs → École Directe (fenêtre principale)</p>
        </div>
      </div>
    )
  }

  // Connecté, pas encore de données : première actualisation en cours, ou ratée.
  return (
    <div className="ed-vide">
      <div className="ed-vide-carte carte">
        <EclatCarte />
        <div className="ed-vide-icone">
          <RefreshCw size={24} strokeWidth={1.7} className={`ed-tourne${enCours ? ' actif' : ''}`} />
        </div>
        {enCours || !erreur ? (
          <>
            <div className="ed-vide-titre">Récupération de tes données…</div>
            <p className="ed-vide-detail">Notes, emploi du temps et vie scolaire arrivent d’École Directe.</p>
          </>
        ) : (
          <>
            <div className="ed-vide-titre">
              {erreur.titre}
              <CodeErreur code={erreur.code || null} />
            </div>
            <p className="ed-vide-detail">{erreur.detail ?? 'Aucune donnée n’a encore pu être récupérée.'}</p>
            <button type="button" className="bouton" onClick={surActualiser}>
              <RefreshCw size={15} strokeWidth={1.9} /> Réessayer
            </button>
          </>
        )}
      </div>
    </div>
  )
}
