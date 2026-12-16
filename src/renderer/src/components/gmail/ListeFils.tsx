import { useState } from 'react'
import { Inbox, LoaderCircle, Paperclip } from 'lucide-react'
import type { ListeFils as Liste } from '../../../../shared/gmail'
import { formaterDateComplete, formaterDateListe, initiale, teinteDe } from './format'

/** Premier expéditeur (« Mme Martin, moi » → « Mme Martin ») : pastille et couleur de la ligne. */
function premier(expediteurs: string): string {
  return expediteurs.split(',')[0] ?? expediteurs
}

interface Props {
  liste: Liste | null
  filId: string | null
  surChoix: (id: string) => void
}

/** Liste des fils d'un dossier : expéditeurs, objet, extrait, date, pièce jointe ; « Charger plus » en bas. */
export function ListeFils({ liste, filId, surChoix }: Props): React.JSX.Element {
  const [chargementPlus, setChargementPlus] = useState(false)

  if (!liste || (liste.fils.length === 0 && liste.majA === null)) {
    return (
      <div className="gm-squelette" aria-busy>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="gm-squelette-fil">
            <div className="gm-squelette-ligne" style={{ width: `${55 - i * 4}%` }} />
            <div className="gm-squelette-ligne fine" style={{ width: `${85 - i * 6}%` }} />
          </div>
        ))}
      </div>
    )
  }

  if (liste.fils.length === 0) {
    return (
      <div className="gm-etat-vide">
        <Inbox size={26} strokeWidth={1.6} />
        <p className="gm-etat-titre">Aucun mail ici</p>
      </div>
    )
  }

  const plus = async (): Promise<void> => {
    setChargementPlus(true)
    await window.cartable.gmail.plus(liste.dossierId)
    setChargementPlus(false)
  }

  const maintenant = Date.now()
  return (
    <ul className="gm-fils" role="listbox" aria-label="Mails">
      {liste.fils.map((f) => (
        <li key={f.id} role="option" aria-selected={f.id === filId}>
          <button
            type="button"
            className={`gm-fil${f.id === filId ? ' actif' : ''}${f.nonLu ? ' non-lu' : ''}`}
            onClick={() => surChoix(f.id)}
            style={{ ['--teinte' as string]: teinteDe(premier(f.expediteurs)) }}
          >
            <span className="pastille gm-fil-avatar" aria-hidden>
              {initiale(premier(f.expediteurs))}
            </span>
            <span className="gm-fil-corps">
              <span className="gm-fil-ligne">
                <span className="gm-fil-de">
                  {f.nonLu && <span className="gm-point" aria-label="Non lu" />}
                  {f.expediteurs}
                  {f.nbMessages > 1 && <span className="gm-fil-nombre">{f.nbMessages}</span>}
                </span>
                <span className="gm-fil-date" title={formaterDateComplete(f.date)}>
                  {f.pieceJointe && <Paperclip size={12} aria-label="Pièce jointe" />}
                  {formaterDateListe(f.date, maintenant)}
                </span>
              </span>
              <span className="gm-fil-objet">{f.objet}</span>
              {f.extrait && <span className="gm-fil-extrait">{f.extrait}</span>}
            </span>
          </button>
        </li>
      ))}
      {liste.suivante && (
        <li className="gm-fils-plus">
          <button type="button" className="bouton" onClick={() => void plus()} disabled={chargementPlus}>
            {chargementPlus && <LoaderCircle size={15} className="gm-tourne" />}
            Charger plus
          </button>
        </li>
      )}
    </ul>
  )
}
