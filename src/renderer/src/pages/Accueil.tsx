import { useMemo } from 'react'
import { BookOpenCheck, CalendarClock, ClipboardCheck, Plus } from 'lucide-react'
import { construireASuivre, dateCourte, dateLongue, JOURS_A_SUIVRE, salutation } from '../../../shared/agenda'
import { EclatCarte } from '../components/EclatCarte'
import { BadgeEcheance, EtatConnexion, IndicateurMaj } from '../components/agenda/Commun'
import { useAgenda, useHorloge } from '../components/agenda/useAgenda'
import '../components/agenda/agenda.css'

/**
 * Accueil (page affichée au lancement, J3b-2 C) : bonjour, date du jour, cadre « À suivre » = évaluations des
 * 14 prochains jours + devoirs Classroom à rendre (si le cache du module Cours est disponible).
 */
export function Accueil(): React.JSX.Element {
  const etat = useAgenda()
  const { maintenant, aujourdhui } = useHorloge()
  const elements = useMemo(
    () => (etat ? construireASuivre(etat.evaluations, etat.devoirs, aujourdhui) : []),
    [etat, aujourdhui]
  )
  const avecDevoirs = etat?.devoirs != null
  const api = window.cartable.agenda

  return (
    <div className="page">
      <div className="ag-accueil">
        <header className="ag-entete">
          <div>
            <h1 className="ag-bonjour">{salutation(maintenant)}</h1>
            <p className="ag-date-jour">{dateLongue(aujourdhui)}</p>
          </div>
          {etat && <IndicateurMaj etat={etat} maintenant={maintenant} />}
        </header>

        <section className="carte ag-carte ag-a-suivre">
          <EclatCarte />
          <h2 className="ag-carte-titre">
            <CalendarClock size={18} />À suivre
            <span className="ag-compte">
              {avecDevoirs ? 'Évaluations et devoirs' : 'Évaluations'} des {JOURS_A_SUIVRE} prochains jours
            </span>
          </h2>

          {etat && etat.connexion !== 'connecte' ? (
            <EtatConnexion connexion={etat.connexion} />
          ) : (
            <>
              {etat && elements.length === 0 && (
                <p className="ag-vide">
                  {etat.majLe === null && !etat.erreur
                    ? 'Lecture de ton agenda Google…'
                    : `Rien de prévu dans les ${JOURS_A_SUIVRE} prochains jours.`}
                </p>
              )}
              {elements.length > 0 && (
                <ul className="ag-liste">
                  {elements.map((e) => (
                    <li key={`${e.type}:${e.id}`}>
                      <button
                        type="button"
                        className="ag-ligne"
                        title={e.type === 'evaluation' ? 'Voir dans l’Agenda' : 'Voir dans Cours'}
                        onClick={() => void api.ouvrirPage(e.type === 'evaluation' ? 'agenda' : 'cours')}
                      >
                        <span className="ag-ligne-date">
                          {dateCourte(e.date)}
                          {e.type === 'devoir' && e.heure ? ` · ${e.heure}` : ''}
                        </span>
                        <span className={`ag-type ${e.type}`} aria-label={e.type === 'evaluation' ? 'Évaluation' : 'Devoir'}>
                          {e.type === 'evaluation' ? <ClipboardCheck size={16} /> : <BookOpenCheck size={16} />}
                        </span>
                        <span className="ag-ligne-texte">
                          {e.matiere && <span className="ag-ligne-matiere">{e.matiere}</span>}
                          <span className="ag-ligne-intitule">{e.intitule}</span>
                        </span>
                        <BadgeEcheance date={e.date} aujourdhui={aujourdhui} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <div className="ag-pied">
                <button type="button" className="bouton" onClick={() => void api.ouvrirPage('agenda')}>
                  <Plus size={15} />
                  Nouvelle évaluation
                </button>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  )
}
