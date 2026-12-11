import { CalendarDays } from 'lucide-react'
import { PageAttente } from '../components/PageAttente'

/** Onglet Agenda : remplacé par le travailleur J3b-2. */
export function Agenda(): React.JSX.Element {
  return (
    <PageAttente
      icone={CalendarDays}
      titre="Agenda"
      jalon="J3b"
      description="Tes évaluations dans Google Agenda, en un clic."
      aVenir={[
        'Nouvelle évaluation : matière',
        ' date',
        ' intitulé',
        'Agenda dédié « Évaluations (Cartable) »',
        'Vue semaine et mois',
      ]}
    />
  )
}
