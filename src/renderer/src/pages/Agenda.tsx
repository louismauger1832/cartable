import { useEffect, useState } from 'react'
import type { Evaluation } from '../../../shared/agenda'
import { EclatCarte } from '../components/EclatCarte'
import { BoiteEvaluation } from '../components/agenda/BoiteEvaluation'
import { Calendrier } from '../components/agenda/Calendrier'
import { EtatConnexion, IndicateurMaj } from '../components/agenda/Commun'
import { ListeEvaluations } from '../components/agenda/ListeEvaluations'
import { useAgenda, useHorloge } from '../components/agenda/useAgenda'
import '../components/agenda/agenda.css'

/** Onglet Agenda (J3b-2 C) : nouvelle évaluation, « Mes évaluations », semaine / mois de l'agenda principal. */
export function Agenda(): React.JSX.Element {
  const etat = useAgenda()
  const { maintenant, aujourdhui } = useHorloge()
  const [enEdition, setEnEdition] = useState<Evaluation | null>(null)
  const connexion = etat?.connexion

  // Déconnexion ou autre compte : la modification en cours (donnée de l'ancien compte) est oubliée.
  useEffect(() => {
    if (connexion !== 'connecte') setEnEdition(null)
  }, [connexion])

  return (
    <div className="page">
      <header className="ag-entete">
        <div>
          <h1 className="page-titre">Agenda</h1>
          <p className="page-sous-titre">Tes évaluations, ajoutées directement dans Google Agenda.</p>
        </div>
        {etat && <IndicateurMaj etat={etat} maintenant={maintenant} />}
      </header>

      {etat && etat.connexion !== 'connecte' && (
        <section className="carte ag-carte-connexion">
          <EclatCarte />
          <EtatConnexion connexion={etat.connexion} />
        </section>
      )}

      {etat?.connexion === 'connecte' && (
        <div className="ag-grille">
          <div className="ag-colonne">
            <BoiteEvaluation
              matieres={etat.matieres}
              aujourdhui={aujourdhui}
              enEdition={enEdition}
              surFinEdition={() => setEnEdition(null)}
            />
            <ListeEvaluations
              evaluations={etat.evaluations}
              aujourdhui={aujourdhui}
              choisie={enEdition?.id ?? null}
              surChoix={setEnEdition}
            />
          </div>
          <Calendrier etat={etat} aujourdhui={aujourdhui} surChoixEvaluation={setEnEdition} />
        </div>
      )}
    </div>
  )
}
