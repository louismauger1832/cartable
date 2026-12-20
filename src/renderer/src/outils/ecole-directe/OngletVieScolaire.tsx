import { useMemo, useState, type ComponentType } from 'react'
import { AlarmClock, Award, ClipboardList, Gavel, Info, UserX, type LucideProps } from 'lucide-react'
import type { EvenementVieScolaireED } from '../../../../shared/ecoledirecte'
import { Segmente } from '../calculatrice/communs'
import { EclatCarte } from '../../components/EclatCarte'
import { compteursVie, dateLongue, evenementsFiltres, libelleJustification, NOMS_TYPES_VIE, type FiltreVie } from './logique'

const ICONES: Record<EvenementVieScolaireED['type'], ComponentType<LucideProps>> = {
  absence: UserX,
  retard: AlarmClock,
  sanction: Gavel,
  encouragement: Award,
  autre: Info
}

function Compteur({ libelle, valeur, detail, type }: { libelle: string; valeur: number; detail?: string; type: EvenementVieScolaireED['type'] }): React.JSX.Element {
  const Icone = ICONES[type]
  return (
    <div className={`carte ed-compteur ${type}`}>
      <EclatCarte />
      <span className="ed-compteur-icone">
        <Icone size={17} strokeWidth={1.8} />
      </span>
      <span className="ed-compteur-texte">
        <strong className="ed-compteur-valeur">{valeur}</strong>
        <span className="ed-compteur-libelle">{libelle}</span>
        {detail && <span className="ed-compteur-detail">{detail}</span>}
      </span>
    </div>
  )
}

/** Onglet Vie scolaire : compteurs, filtre par type, liste du plus récent au plus ancien. */
export function OngletVieScolaire({ evenements }: { evenements: EvenementVieScolaireED[] }): React.JSX.Element {
  const [filtre, setFiltre] = useState<FiltreVie>('tout')
  const c = useMemo(() => compteursVie(evenements), [evenements])
  const liste = useMemo(() => evenementsFiltres(evenements, filtre), [evenements, filtre])

  const options = [
    { id: 'tout', libelle: 'Tout' },
    { id: 'absence', libelle: `Absences (${c.absences})`, desactive: c.absences === 0 },
    { id: 'retard', libelle: `Retards (${c.retards})`, desactive: c.retards === 0 },
    { id: 'sanction', libelle: `Sanctions (${c.sanctions})`, desactive: c.sanctions === 0 },
    { id: 'encouragement', libelle: `Encouragements (${c.encouragements})`, desactive: c.encouragements === 0 }
  ] as const

  return (
    <div className="ed-vie">
      <div className="ed-compteurs">
        <Compteur type="absence" libelle={c.absences > 1 ? 'absences' : 'absence'} valeur={c.absences} detail={c.absencesNonJustifiees > 0 ? `dont ${c.absencesNonJustifiees} non justifiée${c.absencesNonJustifiees > 1 ? 's' : ''}` : undefined} />
        <Compteur type="retard" libelle={c.retards > 1 ? 'retards' : 'retard'} valeur={c.retards} detail={c.retardsNonJustifies > 0 ? `dont ${c.retardsNonJustifies} non justifié${c.retardsNonJustifies > 1 ? 's' : ''}` : undefined} />
        <Compteur type="sanction" libelle={c.sanctions > 1 ? 'sanctions' : 'sanction'} valeur={c.sanctions} />
        <Compteur type="encouragement" libelle={c.encouragements > 1 ? 'encouragements' : 'encouragement'} valeur={c.encouragements} />
      </div>
      <div className="ed-barre">
        <Segmente groupe="ed-vie" valeur={filtre} surChoix={setFiltre} options={options} />
      </div>
      <div className="ed-defile">
        {liste.length === 0 ? (
          <div className="ed-onglet-vide">
            <ClipboardList size={22} strokeWidth={1.7} />
            <span>{evenements.length === 0 ? 'Rien à signaler en vie scolaire.' : 'Rien dans cette catégorie.'}</span>
          </div>
        ) : (
          <ul className="carte ed-evenements">
            <EclatCarte />
            {liste.map((e) => {
              const Icone = ICONES[e.type]
              const j = libelleJustification(e)
              return (
                <li key={e.id} className={`ed-evenement ${e.type}`}>
                  <span className="ed-evenement-icone" title={NOMS_TYPES_VIE[e.type]}>
                    <Icone size={16} strokeWidth={1.8} />
                  </span>
                  <span className="ed-evenement-texte">
                    <span className="ed-evenement-titre">{e.libelle || NOMS_TYPES_VIE[e.type]}</span>
                    <span className="ed-evenement-sous">
                      {dateLongue(e.date)}
                      {e.duree && <> · {e.duree}</>}
                      {e.motif && <> · {e.motif}</>}
                    </span>
                  </span>
                  {j && <span className={`ed-justif${j.justifie ? ' oui' : ' non'}`}>{j.texte}</span>}
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
}
