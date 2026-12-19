import { Equal, X } from 'lucide-react'
import { EclatCarte } from '../../../components/EclatCarte'
import type { Comparaison, Point, Relation } from '../logique/fonctions/contrat'
import { Echecs, Entete, Note } from './Etude'
import {
  RELATIONS,
  SELECTION_VIDE,
  aideSelecteur,
  approxIntersection,
  basculer,
  choisirRelation,
  membresDe,
  relationPermise,
  selectionActive,
  symbole,
  texEquation,
  texIntersection,
  texteSansPoint,
  type ResultatEquation,
  type Selection
} from './selectionEquation'
import { Tex } from './Tex'

/**
 * Sélecteur « Équation / inéquation » sous les saisies (v4, J5c) : un bouton à bascule par fonction définie (pastille
 * de sa couleur), puis la relation (=, <, ≤, >, ≥ ; seul « = » dès trois fonctions) et ✕. Rien d'allumé par défaut ;
 * un second clic sur la relation la retire.
 */
export function SelecteurEquation({
  selection,
  surChange,
  noms,
  couleurs
}: {
  selection: Selection
  surChange: (s: Selection) => void
  /** Fonctions définies (saisie non vide), dans l'ordre de la liste. */
  noms: readonly string[]
  couleurs: readonly string[]
}): React.JSX.Element {
  const nbMembres = membresDe(selection, noms)?.length ?? 0
  const aide = aideSelecteur(selection, noms)
  return (
    <div className="fx-selecteur" role="group" aria-label="Équation ou inéquation entre fonctions">
      <span className="fx-selecteur-titre">
        <Equal size={14} strokeWidth={1.9} />
        Équation / inéquation
      </span>
      <div className="fx-choix-groupe" role="group" aria-label="Fonctions comparées">
        {noms.map((nom, i) => {
          const allumee = selection.allumees.includes(nom)
          return (
            <button
              key={nom}
              type="button"
              className={`fx-choix fx-choix-fonction${allumee ? ' actif' : ''}`}
              style={{ ['--fx-couleur' as string]: couleurs[i] } as React.CSSProperties}
              aria-pressed={allumee}
              aria-label={`Comparer ${nom}`}
              onClick={() => surChange(basculer(selection, nom, noms))}
            >
              <span className="fx-choix-pastille" aria-hidden />
              {nom}
            </button>
          )
        })}
      </div>
      <div className="fx-choix-groupe" role="group" aria-label="Relation">
        {RELATIONS.map((r) => {
          const permise = relationPermise(nbMembres, r)
          return (
            <button
              key={r}
              type="button"
              className={`fx-choix fx-choix-relation${selection.relation === r ? ' actif' : ''}`}
              aria-pressed={selection.relation === r}
              disabled={!permise}
              title={permise ? undefined : 'Dès trois fonctions, seule l’égalité est possible'}
              onClick={() => surChange(choisirRelation(selection, r, noms))}
            >
              {symbole(r)}
            </button>
          )
        })}
      </div>
      {selectionActive(selection, noms) && (
        <button type="button" className="calc-bouton-icone petit" onClick={() => surChange(SELECTION_VIDE)} title="Retirer l’équation" aria-label="Retirer l’équation">
          <X size={14} strokeWidth={1.9} />
        </button>
      )}
      {aide && <span className="fx-selecteur-aide">{aide}</span>}
    </div>
  )
}


/** Panneau « Équation » : S en KaTeX, points d'intersection, Wolfram|Alpha sur les échecs. */
export function PanneauEquation({
  membres,
  relation,
  resultat
}: {
  /** Noms des membres, dans l'ordre. */
  membres: readonly string[]
  relation: Relation
  resultat: ResultatEquation
}): React.JSX.Element {
  const inequation = relation !== '='
  return (
    <section className="carte fx-carte fx-equation">
      <EclatCarte />
      <Entete icone={Equal} titre={inequation ? 'Inéquation' : 'Équation'} />
      <div className="fx-formule">
        <Tex tex={texEquation(membres, relation)} bloc />
      </div>
      {resultat.etat === 'incomplet' && <Note>Calcul en cours…</Note>}
      {resultat.etat === 'membres' && <Note genre="erreur">{resultat.message}</Note>}
      {resultat.etat === 'panne' && <Note genre="erreur">{resultat.message}</Note>}
      {resultat.etat === 'ok' && <ContenuEquation c={resultat.c} inequation={inequation} />}
    </section>
  )
}

function ContenuEquation({ c, inequation }: { c: Comparaison; inequation: boolean }): React.JSX.Element {
  const points = c.egalites.points
  const pointsEchecs = [...new Set(c.echecs.map((e) => e.point))] as Point[]
  return (
    <div className="fx-rubriques">
      <div className="fx-rubrique">
        <span className="fx-rubrique-libelle">Solutions</span>
        <div className="fx-rubrique-contenu">
          <Tex tex={c.tex} />
          {!c.certain && <Note genre="doute">Établi en partie par le calcul numérique : à confirmer.</Note>}
        </div>
      </div>
      <div className="fx-rubrique">
        <span className="fx-rubrique-libelle">{inequation ? 'Points d’égalité' : 'Points d’intersection'}</span>
        <div className="fx-rubrique-contenu">
          {points.length === 0 ? (
            <span className="fx-vide">{texteSansPoint(c)}</span>
          ) : (
            <div className="fx-liste-tex">
              {points.map((p, i) => {
                const approx = approxIntersection(p)
                return (
                  <span key={i} className="fx-racine">
                    <Tex tex={texIntersection(p)} />
                    {approx && <span className="fx-approx">x ≈ {approx}</span>}
                  </span>
                )
              })}
            </div>
          )}
          {!c.egalites.complet && points.length > 0 && <Note genre="doute">Liste peut-être incomplète.</Note>}
        </div>
      </div>
      {pointsEchecs.map((p) => (
        <Echecs key={p} echecs={c.echecs} point={p} />
      ))}
    </div>
  )
}
