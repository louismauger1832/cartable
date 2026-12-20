import { useMemo } from 'react'
import { BookOpenCheck, CalendarClock, ClipboardCheck, Plus } from 'lucide-react'
import { construireASuivre, dateCourte, dateLongue, JOURS_A_SUIVRE, salutation } from '../../../shared/agenda'
import { BadgeEcheance, EtatConnexion, IndicateurMaj } from '../components/agenda/Commun'
import { useAgenda, useHorloge } from '../components/agenda/useAgenda'
import { aller } from '../components/agenda/aller'
import { Tuile, TuileActualites, TuileAujourdhui, TuileDrive, TuileGmail, TuileServeur } from '../components/agenda/TuilesAccueil'
import '../components/agenda/agenda.css'

/**
 * Accueil (page affichée au lancement) en tableau de bord (T1) : bonjour et date, puis des tuiles qui mènent chacune
 * à sa page : la journée (cours, évaluations, devoirs du jour), « À suivre » (évaluations des 14 prochains jours +
 * devoirs Classroom à rendre), Gmail, Drive, Actualités (J6 : remplace le Cloud) et serveur.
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
    <div className="page ac-page">
      <header className="ac-entete">
        <div>
          <h1 className="ag-bonjour">{salutation(maintenant)}</h1>
          <p className="ag-date-jour">{dateLongue(aujourdhui)}</p>
        </div>
        {etat && <IndicateurMaj etat={etat} maintenant={maintenant} />}
      </header>

      <div className="ac-grille">
        <TuileAujourdhui etat={etat} maintenant={maintenant} aujourdhui={aujourdhui} />

        <Tuile
          rubrique="accueil"
          icone={CalendarClock}
          titre="À suivre"
          note={`${avecDevoirs ? 'Évaluations et devoirs' : 'Évaluations'} · ${JOURS_A_SUIVRE} jours`}
          destination="agenda"
          ouvrir="Ouvrir l’Agenda"
          className="ac-a-suivre ag-a-suivre"
        >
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
                        onClick={() => aller(e.type === 'evaluation' ? 'agenda' : 'cours')}
                      >
                        <span className="ag-ligne-date">
                          {dateCourte(e.date)}
                          {e.type === 'devoir' && e.heure ? ` · ${e.heure}` : ''}
                        </span>
                        <span
                          className={`pastille petite ag-type ${e.type} ${e.type === 'evaluation' ? 'rub-agenda' : 'rub-cours'}`}
                          aria-label={e.type === 'evaluation' ? 'Évaluation' : 'Devoir'}
                        >
                          {e.type === 'evaluation' ? <ClipboardCheck size={14} strokeWidth={2} /> : <BookOpenCheck size={14} strokeWidth={2} />}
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
        </Tuile>

        <TuileGmail />
        <TuileDrive />
        <TuileActualites />
        <TuileServeur />
      </div>
    </div>
  )
}
