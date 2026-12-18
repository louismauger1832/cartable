import { Fragment, useId } from 'react'
import type { Expression, NoeudVariation, Troncon } from '../logique/fonctions/contrat'
import { celluleNoeud, signeAuNoeud, signeTroncon, texAbscisse, type ValeurPlacee } from './affichage'
import { Tex } from './Tex'

function Valeur({ v, cote }: { v?: ValeurPlacee; cote?: 'gauche' | 'droite' }): React.JSX.Element {
  if (!v) return <span className={`fx-tv-val vide ${cote ?? ''}`} />
  return <span className={`fx-tv-val ${v.niveau} ${cote ?? ''}`}>{v.texte}</span>
}

/** Flèche d'un tronçon, en coordonnées relatives (pas de viewBox : la pointe ne se déforme pas). */
function Fleche({ sens, id }: { sens: Troncon['sens']; id: string }): React.JSX.Element {
  const [y1, y2] = sens === 'monte' ? ['80%', '20%'] : sens === 'descend' ? ['20%', '80%'] : ['50%', '50%']
  const libelle = sens === 'monte' ? 'croissante' : sens === 'descend' ? 'décroissante' : 'constante'
  return (
    <svg className="fx-tv-fleche" aria-label={libelle} role="img">
      <defs>
        <marker id={id} markerWidth="8" markerHeight="8" refX="6.5" refY="4" orient="auto" markerUnits="userSpaceOnUse">
          <path d="M1,1 L7,4 L1,7" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </marker>
      </defs>
      <line x1="10%" y1={y1} x2="90%" y2={y2} stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" markerEnd={`url(#${id})`} />
    </svg>
  )
}

/** Signe de f' sur un tronçon : hachuré (sans signe) dans un trou de Df, « 0 » pour une constante. */
function CelluleSigne({ t }: { t: Troncon }): React.JSX.Element {
  const s = signeTroncon(t)
  if (t.horsDf) return <div className="fx-tv-cellule ligne-signe hors-df" title="Hors de l’ensemble de définition" />
  return <div className={`fx-tv-cellule ligne-signe signe ${s === '+' ? 'plus' : s === '0' ? 'nul' : 'moins'}`}>{s}</div>
}

/**
 * Tableau de variations en grille HTML : ligne des x, signe de f', variations de f.
 * Colonnes alternées nœud / tronçon ; doubles barres aux valeurs interdites.
 */
export function TableauVariations({
  noeuds,
  troncons,
  derivee,
  nom,
  couleur
}: {
  noeuds: NoeudVariation[]
  troncons: Troncon[]
  derivee: Expression | null
  nom: string
  couleur: string
}): React.JSX.Element {
  const base = useId().replace(/:/g, '')
  if (noeuds.length === 0) return <p className="fx-note">Pas de tableau : aucun intervalle d’étude n’a été trouvé.</p>
  const coherent = troncons.length === noeuds.length - 1
  const colonnes = ['auto', ...noeuds.slice(1).flatMap(() => ['minmax(34px, 1fr)', 'auto'])].join(' ')
  const evaluerDerivee = derivee ? (x: number): number => derivee.evaluer(x) : undefined

  return (
    <div className="fx-tv-zone">
      <div className="fx-tv" style={{ gridTemplateColumns: `max-content ${colonnes}`, ['--fx-couleur' as string]: couleur }} role="group" aria-label={`Tableau de variations de ${nom}`}>
        {/* Ligne des x */}
        <div className="fx-tv-entete">
          <Tex tex="x" />
        </div>
        {noeuds.map((n, i) => (
          <Fragment key={`x${i}`}>
            {i > 0 && <div className="fx-tv-cellule ligne-x" />}
            <div className={`fx-tv-cellule ligne-x noeud${n.interdit ? ' interdit' : ''}`}>
              <Tex tex={n.xTex || texAbscisse(n.x)} />
            </div>
          </Fragment>
        ))}

        {/* Signe de f' */}
        {coherent && (
          <>
            <div className="fx-tv-entete">
              <Tex tex={`${nom}'(x)`} />
            </div>
            {noeuds.map((n, i) => {
              const s = signeAuNoeud(n, evaluerDerivee)
              return (
                <Fragment key={`s${i}`}>
                  {i > 0 && <CelluleSigne t={troncons[i - 1]} />}
                  <div className={`fx-tv-cellule ligne-signe noeud${s === '‖' ? ' interdit' : ''}${i > 0 && i < noeuds.length - 1 && s !== '‖' ? ' trait' : ''}`}>
                    {s === '0' ? <span className="fx-tv-zero">0</span> : null}
                  </div>
                </Fragment>
              )
            })}
          </>
        )}

        {/* Variations de f */}
        {coherent && (
          <>
            <div className="fx-tv-entete fx-tv-entete-var">
              <Tex tex={nom} />
            </div>
            {noeuds.map((_, i) => {
              const c = celluleNoeud(noeuds, troncons, i)
              return (
                <Fragment key={`v${i}`}>
                  {i > 0 &&
                    (troncons[i - 1].horsDf ? (
                      <div className="fx-tv-cellule ligne-var troncon hors-df" title="Hors de l’ensemble de définition" />
                    ) : (
                      <div className="fx-tv-cellule ligne-var troncon">
                        <Fleche sens={troncons[i - 1].sens} id={`${base}-f${i}`} />
                      </div>
                    ))}
                  <div className={`fx-tv-cellule ligne-var noeud${c.interdit ? ' interdit' : ''}`}>
                    {c.interdit ? (
                      <>
                        <Valeur v={c.gauche} cote="gauche" />
                        <span className="fx-tv-barres" aria-label="valeur interdite" />
                        <Valeur v={c.droite} cote="droite" />
                      </>
                    ) : (
                      <Valeur v={c.unique} />
                    )}
                  </div>
                </Fragment>
              )
            })}
          </>
        )}
      </div>
      {!coherent && <p className="fx-note erreur">Le moteur a rendu un tableau incomplet ({troncons.length} tronçons pour {noeuds.length} nœuds).</p>}
    </div>
  )
}
