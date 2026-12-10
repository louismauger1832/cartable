import { BookOpen } from 'lucide-react'
import { PageAttente } from '../components/PageAttente'

export function Cours(): React.JSX.Element {
  return (
    <PageAttente
      icone={BookOpen}
      titre="Cours"
      jalon="J3"
      description="Google Classroom directement dans Cartable, avec un vrai lecteur PDF pour les supports de cours."
      aVenir={[
        'Classroom dans l’appli, session Google gardée',
        'Lecteur PDF maison : zoom, recherche, miniatures, surlignage',
        'Notification à chaque nouveau devoir ou support'
      ]}
    />
  )
}
