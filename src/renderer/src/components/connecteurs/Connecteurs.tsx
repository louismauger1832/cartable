import { BookOpen, SquareTerminal } from 'lucide-react'
import { EclatCarte } from '../EclatCarte'
import { ParametresServeur } from '../ParametresServeur'
import { CarteNextcloud } from '../nextcloud/CarteNextcloud'
import { CarteGoogle } from './CarteGoogle'
import { CarteWolfram } from './CarteWolfram'
import './connecteurs.css'

function CarteBientot({ icone, titre, sousTitre, jalon }: { icone: React.JSX.Element; titre: string; sousTitre: string; jalon: string }): React.JSX.Element {
  return (
    <section className="carte bloc cx-carte cx-bientot" aria-disabled="true">
      <EclatCarte />
      <div className="bloc-entete">
        <div className="bloc-icone">{icone}</div>
        <div className="cx-entete-texte">
          <h2 className="bloc-titre">{titre}</h2>
          <p className="bloc-sous-titre">{sousTitre}</p>
        </div>
        <span className="cx-statut bientot">Arrive au jalon {jalon}</span>
      </div>
      <div className="cx-actions">
        <button className="bouton" disabled>
          Connecter
        </button>
      </div>
    </section>
  )
}

/**
 * Section « Connecteurs » en tête des Paramètres (jalon J3b-1) : une carte par compte. Les cartes sont des enfants
 * directs de `.parametres-grille` (fragment), comme les autres blocs de la page.
 */
export function Connecteurs(): React.JSX.Element {
  return (
    <>
      <div className="cx-section parametres-pleine">
        <h2 className="cx-section-titre">Connecteurs</h2>
        <p className="cx-section-sous-titre">Tous tes comptes, connectés une fois depuis Cartable.</p>
      </div>
      <CarteGoogle />
      <CarteNextcloud />
      <ParametresServeur />
      <CarteWolfram />
      <CarteBientot
        icone={<BookOpen size={17} />}
        titre="École Directe"
        sousTitre="Notes, moyennes et emploi du temps"
        jalon="J6"
      />
      <CarteBientot
        icone={<SquareTerminal size={17} />}
        titre="Claude Code"
        sousTitre="Assistant de code intégré"
        jalon="J7"
      />
      <div className="cx-section parametres-pleine">
        <h2 className="cx-section-titre">Application</h2>
      </div>
    </>
  )
}
