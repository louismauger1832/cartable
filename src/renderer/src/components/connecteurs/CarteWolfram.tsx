import { Sigma } from 'lucide-react'
import { EclatCarte } from '../EclatCarte'

/**
 * Carte « Wolfram|Alpha » des Connecteurs (jalon J5a) : point d'accroche, à écrire par le travailleur « Wolfram »
 * (statut, clé masquée + Enregistrer, Tester, Oublier, compteur du mois, lien d'inscription). API : window.cartable.wolfram.
 */
export function CarteWolfram(): React.JSX.Element {
  return (
    <section className="carte bloc cx-carte">
      <EclatCarte />
      <div className="bloc-entete">
        <div className="bloc-icone">
          <Sigma size={17} />
        </div>
        <div className="cx-entete-texte">
          <h2 className="bloc-titre">Wolfram|Alpha</h2>
          <p className="bloc-sous-titre">Secours de la calculatrice quand le calcul local ne suffit pas</p>
        </div>
      </div>
    </section>
  )
}
