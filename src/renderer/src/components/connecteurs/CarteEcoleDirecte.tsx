import { BookOpen } from 'lucide-react'
import { EclatCarte } from '../EclatCarte'

/**
 * Carte « École Directe » des Connecteurs (jalon J6) : point d'accroche, à écrire par le travailleur « ED »
 * (statut avec code CAR, identifiant + mot de passe, question de double authentification, Tester, Déconnecter).
 */
export function CarteEcoleDirecte(): React.JSX.Element {
  return (
    <section className="carte bloc cx-carte">
      <EclatCarte />
      <div className="bloc-entete">
        <div className="bloc-icone">
          <BookOpen size={17} />
        </div>
        <div className="cx-entete-texte">
          <h2 className="bloc-titre">École Directe</h2>
          <p className="bloc-sous-titre">Notes, moyennes, emploi du temps et vie scolaire</p>
        </div>
      </div>
    </section>
  )
}
