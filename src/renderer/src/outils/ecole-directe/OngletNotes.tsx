import { useMemo, useState } from 'react'
import { ChevronDown, GraduationCap, Minus, TrendingDown, TrendingUp } from 'lucide-react'
import type { DonneesED } from '../../../../shared/ecoledirecte'
import { Segmente } from '../calculatrice/communs'
import { EclatCarte } from '../../components/EclatCarte'
import {
  couleurNotes,
  dateCourte,
  formaterNombre,
  matieresDePeriode,
  periodeParDefaut,
  positionJauge,
  resumePeriode,
  traceCourbe,
  type LigneMatiere,
  type Tendance
} from './logique'

const LIBELLE_TENDANCE: Record<Tendance, string> = {
  hausse: 'En hausse',
  baisse: 'En baisse',
  stable: 'Stable',
  aucune: 'Pas assez de notes pour une évolution'
}

export function IconeTendance({ tendance }: { tendance: Tendance }): React.JSX.Element | null {
  if (tendance === 'aucune') return null
  const Icone = tendance === 'hausse' ? TrendingUp : tendance === 'baisse' ? TrendingDown : Minus
  return (
    <span className={`ed-tendance ${tendance}`} title={LIBELLE_TENDANCE[tendance]} aria-label={LIBELLE_TENDANCE[tendance]}>
      <Icone size={14} strokeWidth={2} />
    </span>
  )
}

/** Petite courbe statique (échelle 0 → 20, ligne pointillée à 10). Peinte une fois : rien d'animé. */
export function Courbe({ points, largeur = 72, hauteur = 24, couleur }: { points: number[]; largeur?: number; hauteur?: number; couleur: string }): React.JSX.Element {
  const d = traceCourbe(points, largeur, hauteur)
  return (
    <svg className="ed-courbe" width={largeur} height={hauteur} viewBox={`0 0 ${largeur} ${hauteur}`} aria-hidden>
      <line x1={0} x2={largeur} y1={hauteur / 2} y2={hauteur / 2} className="ed-courbe-dix" />
      {d && <path d={d} fill="none" stroke={couleur} strokeWidth={1.6} strokeLinejoin="round" strokeLinecap="round" />}
    </svg>
  )
}

/** Jauge 0 → 20 : plage min–max de la classe, trait de la moyenne de classe, point de l'élève (positions fixes). */
function Jauge({ ligne, couleur }: { ligne: LigneMatiere; couleur: string }): React.JSX.Element {
  const min = positionJauge(ligne.min)
  const max = positionJauge(ligne.max)
  const classe = positionJauge(ligne.classe)
  const eleve = positionJauge(ligne.eleve)
  return (
    <div className="ed-jauge" aria-hidden style={{ ['--ed-couleur' as string]: couleur }}>
      {min !== null && max !== null && <span className="ed-jauge-plage" style={{ left: `${min * 100}%`, width: `${Math.max(0, max - min) * 100}%` }} />}
      {classe !== null && <span className="ed-jauge-classe" style={{ left: `${classe * 100}%` }} />}
      {eleve !== null && <span className="ed-jauge-eleve" style={{ left: `${eleve * 100}%` }} />}
    </div>
  )
}

function Matiere({ ligne, couleur, ouverte, surBasculer }: { ligne: LigneMatiere; couleur: string; ouverte: boolean; surBasculer: () => void }): React.JSX.Element {
  const resumeClasse = `Classe ${formaterNombre(ligne.classe)} · min ${formaterNombre(ligne.min)} · max ${formaterNombre(ligne.max)}`
  return (
    <div className={`carte ed-matiere${ouverte ? ' ouverte' : ''}`} style={{ ['--ed-couleur' as string]: couleur }}>
      <EclatCarte />
      <button type="button" className="ed-matiere-ligne" aria-expanded={ouverte} onClick={surBasculer}>
        <span className="ed-matiere-pastille" aria-hidden />
        <span className="ed-matiere-nom">
          <span className="ed-matiere-titre">{ligne.matiere}</span>
          <span className="ed-matiere-profs">
            {ligne.professeurs.join(', ') || `${ligne.notes.length} note${ligne.notes.length > 1 ? 's' : ''}`}
            {ligne.coef > 0 && ligne.coef !== 1 && <> · coef {formaterNombre(ligne.coef)}</>}
          </span>
        </span>
        <span className="ed-matiere-evolution">
          <Courbe points={ligne.points} couleur={couleur} />
          <IconeTendance tendance={ligne.tendance} />
        </span>
        <span className="ed-matiere-jauge" title={resumeClasse}>
          <Jauge ligne={ligne} couleur={couleur} />
          <span className="ed-matiere-classe">{resumeClasse}</span>
        </span>
        <span className="ed-matiere-moyenne" title={ligne.eleveCalculee ? 'Moyenne calculée par Cartable à partir de tes notes' : 'Ta moyenne'}>
          {ligne.eleveCalculee && <span className="ed-approx">≈</span>}
          {formaterNombre(ligne.eleve)}
        </span>
        <ChevronDown size={16} strokeWidth={1.9} className="ed-chevron" aria-hidden />
      </button>
      {ouverte && (
        <div className="ed-notes">
          {ligne.notes.length === 0 ? (
            <p className="ed-notes-vide">Aucune note dans cette matière pour la période.</p>
          ) : (
            <table className="ed-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Évaluation</th>
                  <th className="num">Note</th>
                  <th className="num">Coef</th>
                  <th className="num">Classe</th>
                  <th className="num">Min – max</th>
                </tr>
              </thead>
              <tbody>
                {ligne.notes.map((n) => (
                  <tr key={n.id} className={n.nonSignificative ? 'non-significative' : undefined}>
                    <td className="ed-table-date">{dateCourte(n.date)}</td>
                    <td className="ed-table-devoir">
                      {n.devoir || '—'}
                      {n.nonSignificative && <span className="ed-etiquette">non significative</span>}
                    </td>
                    <td className="num ed-table-note">
                      <strong>{n.texte || formaterNombre(n.valeur)}</strong>
                      {n.valeur !== null && <span className="ed-sur">/{formaterNombre(n.sur)}</span>}
                    </td>
                    <td className="num" title={n.coef > 0 ? undefined : 'Ne compte pas dans la moyenne'}>
                      {n.coef > 0 ? formaterNombre(n.coef) : '–'}
                    </td>
                    <td className="num">{formaterNombre(n.moyenneClasse)}</td>
                    <td className="num ed-faible">
                      {n.min === null && n.max === null ? '–' : `${formaterNombre(n.min)} – ${formaterNombre(n.max)}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  )
}

/** Onglet Notes : choix de la période, moyenne générale et son évolution, une carte par matière (dépliable). */
export function OngletNotes({ donnees }: { donnees: DonneesED }): React.JSX.Element {
  const [choix, setChoix] = useState<string | null>(null)
  const [ouvertes, setOuvertes] = useState<ReadonlySet<string>>(() => new Set())

  const defaut = useMemo(() => periodeParDefaut(donnees.periodes, new Date()), [donnees.periodes])
  const periode = choix && donnees.periodes.some((p) => p.id === choix) ? choix : defaut
  const lignes = useMemo(() => (periode ? matieresDePeriode(donnees, periode) : []), [donnees, periode])
  const resume = useMemo(() => (periode ? resumePeriode(donnees, periode) : null), [donnees, periode])

  const basculer = (code: string): void => {
    setOuvertes((avant) => {
      const apres = new Set(avant)
      if (apres.has(code)) apres.delete(code)
      else apres.add(code)
      return apres
    })
  }

  if (!periode) {
    return (
      <div className="ed-onglet-vide">
        <GraduationCap size={22} strokeWidth={1.7} />
        <span>Aucune période de notes pour le moment.</span>
      </div>
    )
  }

  const options = donnees.periodes.map((p) => ({ id: p.id, libelle: p.nom, titre: p.cloturee ? `${p.nom} (clôturée)` : p.nom }))

  return (
    <div className="ed-notes-onglet">
      <div className="ed-barre">
        {options.length > 1 && <Segmente groupe="ed-periode" valeur={periode} surChoix={setChoix} options={options} />}
        {resume && (
          <div className="ed-generale">
            <span className="ed-generale-libelle">Moyenne générale</span>
            <strong className="ed-generale-valeur" title={resume.generaleCalculee ? 'Calculée par Cartable à partir des moyennes et des coefficients' : undefined}>
              {resume.generaleCalculee && <span className="ed-approx">≈</span>}
              {formaterNombre(resume.generale)}
            </strong>
            <span className="ed-generale-classe">classe {formaterNombre(resume.classe)}</span>
            <Courbe points={resume.points} largeur={96} hauteur={26} couleur="var(--accent-clair)" />
            <IconeTendance tendance={resume.tendance} />
          </div>
        )}
      </div>
      <div className="ed-defile">
        {lignes.length === 0 ? (
          <div className="ed-onglet-vide">
            <GraduationCap size={22} strokeWidth={1.7} />
            <span>Pas encore de notes sur cette période.</span>
          </div>
        ) : (
          <div className="ed-matieres">
            {lignes.map((l) => (
              <Matiere
                key={l.codeMatiere}
                ligne={l}
                couleur={couleurNotes(donnees.edt, l.codeMatiere, l.matiere)}
                ouverte={ouvertes.has(l.codeMatiere)} surBasculer={() => basculer(l.codeMatiere)} />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
