import { LecteurIntegre } from '../components/pdf/LecteurIntegre'
import { VueGmail } from '../components/gmail/VueGmail'

/** Onglet Gmail : Gmail natif dessiné par Cartable (API Gmail, J3b-2), PDF joints ouverts dans le lecteur intégré. */
export function Gmail(): React.JSX.Element {
  return (
    <LecteurIntegre origine="gmail">
      <VueGmail />
    </LecteurIntegre>
  )
}
