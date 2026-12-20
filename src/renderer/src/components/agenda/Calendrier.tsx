import { useEffect, useMemo, useState } from 'react'
import { motion } from 'motion/react'
import { CalendarRange, ChevronLeft, ChevronRight } from 'lucide-react'
import {
  nomJourCourt,
  titreMois,
  titreSemaine,
  type EtatAgenda,
  type EvenementAgenda,
  type Evaluation,
  type PeriodeAgenda
} from '../../../../shared/agenda'
import { codeGoogle } from '../../../../shared/codes'
import { EclatCarte } from '../EclatCarte'
import { CodeErreur } from '../CodeErreur'
import { construireJours, deplacer, enSemaines, horaire, periodeVue, type ElementJour, type Vue } from './grille'
import { useCoursPeriode, useEtatEcoleDirecte } from './useEcoleDirecte'

interface Props {
  etat: EtatAgenda
  aujourdhui: string
  surChoixEvaluation: (e: Evaluation) => void
}

/** Cases du mois : au plus 3 éléments, puis « +n ». */
const MAX_CASE = 3
const AUCUN: EvenementAgenda[] = []
const AUCUN_COURS: never[] = []
/** Couche « Emploi du temps » affichée ou non : retenue le temps de la session (changement d'onglet compris). */
const memoireCouche = { edt: true }

function Element({
  e,
  compact,
  surEvaluation
}: {
  e: ElementJour
  compact: boolean
  surEvaluation: (id: string) => void
}): React.JSX.Element {
  const h = horaire(e)
  const etatCours = e.annule ? 'Annulé' : e.modifie ? 'Modifié' : null
  const classe = `ag-el${e.type === 'evaluation' ? ' evaluation' : e.type === 'cours' ? ' cours' : e.journeeEntiere ? ' journee' : ''}${e.suite ? ' suite' : ''}${e.annule ? ' annule' : ''}${e.modifie ? ' modifie' : ''}`
  const titre = e.type === 'evaluation' && e.matiere ? `[${e.matiere}] ${e.titre}` : e.titre
  const bulle = [h, titre, e.lieu, e.detail, etatCours, e.type === 'cours' ? 'École Directe' : null].filter(Boolean).join(' · ')
  const style = e.couleur ? { ['--matiere' as string]: e.couleur } : undefined
  if (compact) {
    const texte = h && !e.journeeEntiere ? `${e.heureDebut ?? ''} ${titre}`.trim() : titre
    return e.type === 'evaluation' && e.evaluationId ? (
      <button type="button" className={classe} title={`${bulle} (modifier)`} onClick={() => surEvaluation(e.evaluationId!)}>
        {texte}
      </button>
    ) : (
      <div className={classe} title={bulle} style={style}>
        {texte}
      </div>
    )
  }
  const contenu = (
    <>
      {h && <span className="ag-el-heure">{h}</span>}
      {e.type === 'evaluation' && e.matiere && <span className="ag-el-matiere">{e.matiere}</span>}
      <span className="ag-el-titre">{e.titre}</span>
      {e.type === 'cours' && e.detail && <span className="ag-el-detail">{e.detail}</span>}
      {etatCours && <span className={`ag-el-etat${e.annule ? ' annule' : ''}`}>{etatCours}</span>}
    </>
  )
  return e.type === 'evaluation' && e.evaluationId ? (
    <button type="button" className={classe} title={`${bulle} (modifier)`} onClick={() => surEvaluation(e.evaluationId!)}>
      {contenu}
    </button>
  ) : (
    <div className={classe} title={bulle} style={style}>
      {contenu}
    </div>
  )
}

/**
 * Vue semaine / mois de l'agenda principal (lecture) + évaluations. Les périodes couvertes par le cache du principal
 * s'affichent tout de suite ; au-delà, elles sont demandées au principal (qui interroge Google).
 */
export function Calendrier({ etat, aujourdhui, surChoixEvaluation }: Props): React.JSX.Element {
  const [vue, setVue] = useState<Vue>('semaine')
  const [reference, setReference] = useState(aujourdhui)
  const [horsCache, setHorsCache] = useState<PeriodeAgenda | null>(null)
  const { debut, fin } = periodeVue(vue, reference)
  const f = etat.fenetre
  const couvert = f !== null && debut >= f.debut && fin <= f.fin

  useEffect(() => {
    if (couvert || etat.connexion !== 'connecte') return
    let actif = true
    void window.cartable.agenda.periode(debut, fin).then((p) => {
      if (actif && p) setHorsCache(p)
    })
    return () => {
      actif = false
    }
  }, [debut, fin, couvert, etat.connexion])

  const periodeHors = horsCache && horsCache.debut === debut && horsCache.fin === fin ? horsCache : null
  const evenements = couvert ? etat.evenements : (periodeHors?.evenements ?? AUCUN)
  const chargement = !couvert && !periodeHors && etat.connexion === 'connecte'

  // Couche « Emploi du temps » École Directe (J6), calée sur la période affichée.
  const ed = useEtatEcoleDirecte()
  const edConnecte = ed?.phase === 'connecte'
  const [coucheEdt, setCoucheEdt] = useState(memoireCouche.edt)
  const basculerCouche = (): void => {
    memoireCouche.edt = !coucheEdt
    setCoucheEdt(!coucheEdt)
  }
  const { cours: coursED, chargement: chargementED } = useCoursPeriode(ed, debut, fin, coucheEdt)
  const coursAffiches = coucheEdt && coursED ? coursED : AUCUN_COURS

  const jours = useMemo(
    () => construireJours(vue, reference, evenements, etat.evaluations, coursAffiches),
    [vue, reference, evenements, etat.evaluations, coursAffiches]
  )
  const parId = useMemo(() => new Map(etat.evaluations.map((e) => [e.id, e])), [etat.evaluations])
  const surEvaluation = (id: string): void => {
    const e = parId.get(id)
    if (e) surChoixEvaluation(e)
  }

  return (
    <section className="carte ag-calendrier">
      <EclatCarte />
      <div className="ag-barre">
        <button type="button" className="ag-bouton-icone" aria-label="Précédent" onClick={() => setReference((r) => deplacer(vue, r, -1))}>
          <ChevronLeft size={16} />
        </button>
        <button type="button" className="ag-bouton-icone" aria-label="Suivant" onClick={() => setReference((r) => deplacer(vue, r, 1))}>
          <ChevronRight size={16} />
        </button>
        <button type="button" className="bouton ag-bouton-petit" onClick={() => setReference(aujourdhui)}>
          Aujourd’hui
        </button>
        {edConnecte && (
          <button
            type="button"
            className="bouton ag-bouton-petit ag-couche"
            aria-pressed={coucheEdt}
            onClick={basculerCouche}
            title={coucheEdt ? 'Masquer l’emploi du temps École Directe' : 'Afficher l’emploi du temps École Directe'}
          >
            <CalendarRange size={14} strokeWidth={2} />
            Emploi du temps
          </button>
        )}
        <h2 className="ag-barre-titre">{vue === 'semaine' ? titreSemaine(debut) : titreMois(reference)}</h2>
        <div className="ag-bascule" role="group" aria-label="Affichage">
          <button type="button" aria-pressed={vue === 'semaine'} onClick={() => setVue('semaine')}>
            Semaine
          </button>
          <button type="button" aria-pressed={vue === 'mois'} onClick={() => setVue('mois')}>
            Mois
          </button>
        </div>
      </div>
      {chargement && <p className="ag-hors-ligne ag-chargement">Chargement de la période…</p>}
      {chargementED && !chargement && <p className="ag-hors-ligne ag-chargement">Lecture de l’emploi du temps…</p>}
      {edConnecte && coucheEdt && !chargementED && coursED === null && (
        <p className="ag-hors-ligne">
          Emploi du temps École Directe indisponible pour cette période.
          <CodeErreur code="CAR-652" className="ag-code" />
        </p>
      )}
      {periodeHors?.horsLigne && (
        <p className="ag-hors-ligne">
          {periodeHors.erreur?.titre ?? 'Hors ligne'} : cette période n’est peut-être pas complète.
          <CodeErreur code={periodeHors.erreur ? codeGoogle(periodeHors.erreur.code) : 'CAR-500'} className="ag-code" />
        </p>
      )}

      <motion.div
        key={`${vue}:${debut}`}
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
      >
        {vue === 'semaine' ? (
          <div className="ag-semaine">
            {jours.map((j) => (
              <div key={j.date} className={`ag-jour${j.date === aujourdhui ? ' aujourdhui' : ''}`}>
                <div className="ag-jour-entete">
                  <span className="ag-jour-nom">{nomJourCourt(j.date)}</span>
                  <span className="ag-jour-num">{Number(j.date.slice(8, 10))}</span>
                </div>
                <div className="ag-jour-elements">
                  {j.elements.map((e) => (
                    <Element key={e.cle} e={e} compact={false} surEvaluation={surEvaluation} />
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <>
            <div className="ag-mois-entete">
              {jours.slice(0, 7).map((j) => (
                <span key={j.date}>{nomJourCourt(j.date)}</span>
              ))}
            </div>
            <div className="ag-mois">
              {enSemaines(jours).map((semaine) => (
                <div key={semaine[0]!.date} className="ag-mois-ligne">
                  {semaine.map((j) => (
                    <div
                      key={j.date}
                      className={`ag-case${j.horsMois ? ' hors-mois' : ''}${j.date === aujourdhui ? ' aujourdhui' : ''}`}
                    >
                      <span className="ag-case-num">{Number(j.date.slice(8, 10))}</span>
                      {j.elements.slice(0, MAX_CASE).map((e) => (
                        <Element key={e.cle} e={e} compact surEvaluation={surEvaluation} />
                      ))}
                      {j.elements.length > MAX_CASE && (
                        <span
                          className="ag-case-plus"
                          title={j.elements
                            .slice(MAX_CASE)
                            .map((e) => e.titre)
                            .join('\n')}
                        >
                          +{j.elements.length - MAX_CASE} de plus
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </>
        )}
      </motion.div>
    </section>
  )
}
