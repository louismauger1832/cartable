import { ListChecks, Info } from 'lucide-react'
import { NOM_AGENDA_EVALUATIONS, dateCourte, type Evaluation } from '../../../../shared/agenda'
import { EclatCarte } from '../EclatCarte'
import { BadgeEcheance } from './Commun'

interface Props {
  evaluations: Evaluation[]
  aujourdhui: string
  choisie: string | null
  surChoix: (e: Evaluation) => void
}

function Ligne({ e, aujourdhui, choisie, surChoix }: { e: Evaluation } & Omit<Props, 'evaluations'>): React.JSX.Element {
  return (
    <li>
      <button
        type="button"
        className={`ag-ligne${choisie === e.id ? ' choisie' : ''}`}
        onClick={() => surChoix(e)}
        title="Modifier ou supprimer"
      >
        <span className="ag-ligne-date">{dateCourte(e.date)}</span>
        <span className="ag-ligne-texte">
          {e.matiere && <span className="ag-ligne-matiere">{e.matiere}</span>}
          <span className="ag-ligne-intitule">{e.intitule}</span>
        </span>
        <BadgeEcheance date={e.date} aujourdhui={aujourdhui} />
      </button>
    </li>
  )
}

/** Liste « Mes évaluations » (à venir, puis les passées repliées) et l'aide pour Google Agenda. */
export function ListeEvaluations({ evaluations, aujourdhui, choisie, surChoix }: Props): React.JSX.Element {
  const aVenir = evaluations.filter((e) => e.date >= aujourdhui)
  const passees = evaluations.filter((e) => e.date < aujourdhui).reverse()
  return (
    <section className="carte ag-carte">
      <EclatCarte />
      <h2 className="ag-carte-titre">
        <ListChecks size={18} />
        Mes évaluations
      </h2>
      {aVenir.length === 0 ? (
        <p className="ag-vide">Aucune évaluation à venir. Ajoute la prochaine juste au-dessus.</p>
      ) : (
        <ul className="ag-liste">
          {aVenir.map((e) => (
            <Ligne key={e.id} e={e} aujourdhui={aujourdhui} choisie={choisie} surChoix={surChoix} />
          ))}
        </ul>
      )}
      {passees.length > 0 && (
        <details className="ag-passees">
          <summary>
            {passees.length} évaluation{passees.length > 1 ? 's' : ''} passée{passees.length > 1 ? 's' : ''}
          </summary>
          <ul className="ag-liste">
            {passees.map((e) => (
              <Ligne key={e.id} e={e} aujourdhui={aujourdhui} choisie={choisie} surChoix={surChoix} />
            ))}
          </ul>
        </details>
      )}
      <p className="ag-aide">
        <Info size={14} />
        <span>
          Dans Google Agenda, n’affiche que l’agenda « {NOM_AGENDA_EVALUATIONS} » et passe en vue Planning : tu as la
          liste de tes évaluations.{' '}
          <button type="button" className="ag-lien" onClick={() => void window.cartable.agenda.ouvrirGoogleAgenda()}>
            Ouvrir Google Agenda
          </button>
        </span>
      </p>
    </section>
  )
}
