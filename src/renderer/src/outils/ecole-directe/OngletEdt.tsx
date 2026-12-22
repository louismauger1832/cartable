import { useEffect, useMemo, useState } from 'react'
import { CalendarOff, ChevronLeft, ChevronRight } from 'lucide-react'
import type { CoursED, DonneesED } from '../../../../shared/ecoledirecte'
import { EclatCarte } from '../../components/EclatCarte'
import { apiED, sur } from './api'
import {
  ajouterJours,
  bornesSemaine,
  cleJour,
  etatCours,
  heure,
  jourCourt,
  libelleSemaine,
  lundiDe,
  semaine,
  semainesDuCache,
  type CoursPlace
} from './logique'

/** Semaines hors du cache, demandées à `ecoleDirecte.edt` au clic (aucun minuteur). */
type Lointaine = CoursED[] | 'chargement' | 'erreur'

function Cours({ p }: { p: CoursPlace }): React.JSX.Element {
  const c = p.cours
  const etat = etatCours(c)
  const largeur = 100 / p.colonnes
  const details = [c.salle, c.professeur].filter(Boolean).join(' · ')
  const titre = [
    `${c.matiere} — ${heure(p.debut)} à ${heure(p.fin)}`,
    c.salle && `Salle ${c.salle}`,
    c.professeur,
    etat === 'annule' ? 'Cours annulé' : etat === 'modifie' ? 'Cours modifié (horaire, salle ou professeur)' : null
  ]
    .filter(Boolean)
    .join('\n')
  return (
    <div
      className={`ed-cours ${etat}${c.type !== 'cours' ? ` ${c.type}` : ''}`}
      title={titre}
      style={{
        top: `${p.haut * 100}%`,
        height: `${p.hauteur * 100}%`,
        left: `${p.colonne * largeur}%`,
        width: `${largeur}%`,
        ['--ed-couleur' as string]: p.couleur
      }}
    >
      <div className="ed-cours-interieur">
        <div className="ed-cours-haut">
          <span className="ed-cours-heure">
            {heure(p.debut)} – {heure(p.fin)}
          </span>
          <span className="ed-cours-matiere">{c.matiere}</span>
          {etat === 'annule' && <span className="ed-cours-etat">Annulé</span>}
          {etat === 'modifie' && <span className="ed-cours-etat">Modifié</span>}
        </div>
        {details && <div className="ed-cours-details">{details}</div>}
      </div>
    </div>
  )
}

/** Onglet Emploi du temps : une semaine, navigation précédente / suivante, cours placés à l'heure. */
export function OngletEdt({ donnees }: { donnees: DonneesED }): React.JSX.Element {
  const [lundi, setLundi] = useState(() => lundiDe(new Date()))
  const [lointaines, setLointaines] = useState<ReadonlyMap<string, Lointaine>>(() => new Map())

  const cle = cleJour(lundi)
  const duCache = useMemo(() => semainesDuCache(donnees), [donnees])
  const dansLeCache = duCache.has(cle)
  const lointaine = dansLeCache ? undefined : lointaines.get(cle)

  // Semaine hors du cache : une seule demande par semaine affichée (au clic sur la navigation).
  useEffect(() => {
    if (dansLeCache || lointaines.has(cle)) return
    const ed = apiED()
    const { debut, fin } = bornesSemaine(lundi)
    setLointaines((m) => new Map(m).set(cle, ed ? 'chargement' : 'erreur'))
    if (!ed) return
    void sur(() => ed.edt(debut, fin)).then((cours) => {
      setLointaines((m) => new Map(m).set(cle, cours ?? 'erreur'))
    })
  }, [cle, dansLeCache, lointaines, lundi])

  const cours = dansLeCache ? donnees.edt : Array.isArray(lointaine) ? lointaine : []
  const s = useMemo(() => semaine(cours, lundi), [cours, lundi])
  const aujourdhui = cleJour(new Date())
  const cetteSemaine = cleJour(lundiDe(new Date())) === cle
  const heures = s.heures
  const duree = s.finMin - s.debutMin
  const nbAnnules = s.jours.reduce((n, j) => n + j.cours.filter((p) => p.cours.annule).length, 0)
  const nbModifies = s.jours.reduce((n, j) => n + j.cours.filter((p) => !p.cours.annule && p.cours.modifie).length, 0)

  const reessayer = (): void => {
    setLointaines((m) => {
      const n = new Map(m)
      n.delete(cle)
      return n
    })
  }

  return (
    <div className="ed-edt">
      <div className="ed-barre">
        <div className="ed-nav-semaine">
          <button type="button" className="calc-bouton-icone" title="Semaine précédente" aria-label="Semaine précédente" onClick={() => setLundi((l) => ajouterJours(l, -7))}>
            <ChevronLeft size={16} strokeWidth={1.9} />
          </button>
          <span className="ed-semaine-libelle">{libelleSemaine(s.lundi, s.jours.length)}</span>
          <button type="button" className="calc-bouton-icone" title="Semaine suivante" aria-label="Semaine suivante" onClick={() => setLundi((l) => ajouterJours(l, 7))}>
            <ChevronRight size={16} strokeWidth={1.9} />
          </button>
          <button type="button" className="bouton ed-bouton-petit" disabled={cetteSemaine} onClick={() => setLundi(lundiDe(new Date()))}>
            Cette semaine
          </button>
        </div>
        <div className="ed-legende">
          {nbAnnules > 0 && (
            <span className="ed-legende-item annule">
              {nbAnnules} annulé{nbAnnules > 1 ? 's' : ''}
            </span>
          )}
          {nbModifies > 0 && (
            <span className="ed-legende-item modifie">
              {nbModifies} modifié{nbModifies > 1 ? 's' : ''}
            </span>
          )}
        </div>
      </div>

      <div className="carte ed-grille-carte">
        <EclatCarte />
        {lointaine === 'chargement' ? (
          <div className="ed-onglet-vide">Récupération de la semaine auprès d’École Directe…</div>
        ) : lointaine === 'erreur' ? (
          <div className="ed-onglet-vide">
            <CalendarOff size={22} strokeWidth={1.7} />
            <span>Cette semaine n’a pas pu être récupérée.</span>
            <button type="button" className="bouton ed-bouton-petit" onClick={reessayer}>
              Réessayer
            </button>
          </div>
        ) : (
          <div className="ed-grille" style={{ ['--ed-jours' as string]: s.jours.length, ['--ed-heures' as string]: duree / 60, ['--ed-decalage' as string]: `${((Math.ceil(s.debutMin / 60) * 60 - s.debutMin) / duree) * 100}%` }}>
            <div className="ed-grille-coin" />
            {s.jours.map((j) => (
              <div key={j.cle} className={`ed-grille-jour${j.cle === aujourdhui ? ' aujourdhui' : ''}`}>
                {jourCourt(j.jour)}
              </div>
            ))}
            <div className="ed-grille-heures">
              {heures.map((h) => (
                <div key={h} className="ed-grille-heure" style={{ top: `${((h * 60 - s.debutMin) / duree) * 100}%` }}>
                  {h}h
                </div>
              ))}
            </div>
            {s.jours.map((j) => (
              <div key={j.cle} className={`ed-grille-colonne${j.cle === aujourdhui ? ' aujourdhui' : ''}`}>
                {j.cours.map((p) => (
                  <Cours key={p.cours.id} p={p} />
                ))}
              </div>
            ))}
            {s.vide && (
              <div className="ed-grille-vide">
                <CalendarOff size={20} strokeWidth={1.7} />
                Aucun cours cette semaine
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
