import { Mail } from 'lucide-react'
import { PageAttente } from '../components/PageAttente'

export function Gmail(): React.JSX.Element {
  return (
    <PageAttente
      icone={Mail}
      titre="Gmail"
      jalon="J3"
      description="Ta boîte Gmail dans l’appli, avec le même compte Google que Classroom."
      aVenir={[
        'Gmail web intégré, une seule connexion Google',
        'Pastille du nombre de non-lus sur l’onglet',
        'Aucun tri dans l’appli : ton script Google s’en charge'
      ]}
    />
  )
}
