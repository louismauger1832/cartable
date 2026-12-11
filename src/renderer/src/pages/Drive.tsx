import { HardDrive } from 'lucide-react'
import { PageAttente } from '../components/PageAttente'

/** Onglet Drive : remplacé par le travailleur J3b-2. */
export function Drive(): React.JSX.Element {
  return (
    <PageAttente
      icone={HardDrive}
      titre="Drive"
      jalon="J3b"
      description="Tes fichiers Drive, ouverts dans le lecteur de Cartable."
      aVenir={[
        'Mon Drive',
        ' Partagés avec moi',
        ' Récents',
        'PDF et documents Google dans le lecteur',
      ]}
    />
  )
}
