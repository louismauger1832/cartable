import { House } from 'lucide-react'
import { PageAttente } from '../components/PageAttente'

/** Onglet Accueil : remplacé par le travailleur J3b-2. */
export function Accueil(): React.JSX.Element {
  return (
    <PageAttente
      icone={House}
      titre="Accueil"
      jalon="J3b"
      description="Ton cadre « À suivre » : évaluations et devoirs des prochains jours."
      aVenir={[
        'Évaluations des 14 prochains jours',
        'Devoirs Classroom à rendre bientôt',
      ]}
    />
  )
}
