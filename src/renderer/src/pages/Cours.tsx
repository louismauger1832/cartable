import { useEffect } from 'react'
import { LecteurIntegre } from '../components/pdf/LecteurIntegre'
import { fermerPdf } from '../components/pdf/magasin'
import { PageCours } from '../components/cours/PageCours'

/** Onglet Cours : Classroom natif (J3b-2 A). Les PDF des pièces jointes s'ouvrent dans le lecteur de la page. */
export function Cours(): React.JSX.Element {
  // Déconnexion ou changement de compte (données retirées par le principal) : le PDF ouvert de l'ancien compte se ferme.
  useEffect(() => window.cartable.cours.surDonnees((d) => d === null && fermerPdf('classroom')), [])

  return (
    <LecteurIntegre origine="classroom">
      <PageCours />
    </LecteurIntegre>
  )
}
