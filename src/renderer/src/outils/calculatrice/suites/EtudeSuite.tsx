import { ListOrdered, Sigma, TableProperties } from 'lucide-react'
import { EclatCarte } from '../../../components/EclatCarte'
import type { EchecSuite, EtudeSuite, Suite, Terme } from '../logique/suites/contrat'
import { BoutonCopier } from '../communs'
import { formaterNombre } from '../fonctions/affichage'
import { Entete, Note } from '../fonctions/Etude'
import { Tex } from '../fonctions/Tex'
import { BoutonWolfram } from '../fonctions/Wolfram'
import {
  echecsDe,
  estArrondi,
  formaterTerme,
  indice,
  texLimite,
  texPointFixe,
  texRaison,
  texteNature,
  texteSansLimite,
  texteSens,
  texteTable,
  TERMES_MAX
} from './presentation'

/** Échecs d'un point de l'étude : raison + bouton Wolfram|Alpha (même composant que l'onglet Fonctions). */
function Echecs({ echecs }: { echecs: EchecSuite[] }): React.JSX.Element | null {
  if (echecs.length === 0) return null
  return (
    <div className="fx-echecs">
      {echecs.map((e, i) => (
        <div className="fx-echec" key={`${e.point}-${i}`}>
          <Note genre="doute">{e.raison}</Note>
          <BoutonWolfram question={e.questionWolfram} />
        </div>
      ))}
    </div>
  )
}

function Rubrique({ libelle, children }: { libelle: string; children: React.ReactNode }): React.JSX.Element {
  return (
    <div className="fx-rubrique">
      <span className="fx-rubrique-libelle">{libelle}</span>
      <div className="fx-rubrique-contenu">{children}</div>
    </div>
  )
}

/** Pastille « estimé » : résultat tiré des termes calculés, pas démontré. */
function Estime({ titre }: { titre: string }): React.JSX.Element {
  return (
    <span className="su-estime" title={titre}>
      estimé
    </span>
  )
}

/** Panneau d'étude : nature (raison), sens de variation, limite, points fixes (récurrente). */
export function PanneauEtudeSuite({ s, etude }: { s: Suite; etude: { ok: true; e: EtudeSuite } | { ok: false; message: string } }): React.JSX.Element {
  return (
    <section className="carte fx-carte su-etude">
      <EclatCarte />
      <Entete icone={Sigma} titre="Étude de la suite" />
      <div className="fx-formule">
        <Tex tex={s.tex} bloc />
      </div>
      {!etude.ok ? <Note genre="erreur">{etude.message}</Note> : <ContenuEtude s={s} e={etude.e} />}
    </section>
  )
}

function ContenuEtude({ s, e }: { s: Suite; e: EtudeSuite }): React.JSX.Element {
  const limite = texLimite(e.limite)
  const sansLimite = texteSansLimite(e.limite.valeur)
  return (
    <div className="fx-rubriques">
      <Rubrique libelle="Nature">
        <div className="su-ligne">
          <span>{texteNature(e.nature)}</span>
          {e.nature.type === 'arithmetique' && <Tex tex={texRaison('r', e.nature.raisonTex, e.nature.raison)} />}
          {e.nature.type === 'geometrique' && <Tex tex={texRaison('q', e.nature.raisonTex, e.nature.raison)} />}
        </div>
        <Echecs echecs={echecsDe(e, 'nature')} />
      </Rubrique>

      <Rubrique libelle="Sens de variation">
        <div className="su-ligne">
          <span>{texteSens(e.sens, s.n0)}</span>
          {!e.sens.certain && e.sens.valeur !== 'inconnu' && <Estime titre="Établi sur les termes calculés seulement : à démontrer." />}
        </div>
        <Echecs echecs={echecsDe(e, 'sens')} />
      </Rubrique>

      <Rubrique libelle="Limite">
        <div className="su-ligne">
          {limite ? <Tex tex={limite} /> : <span>{sansLimite}</span>}
          {!e.limite.certain && e.limite.valeur !== 'inconnue' && <Estime titre="Estimée sur les termes calculés : à démontrer." />}
        </div>
        <Echecs echecs={echecsDe(e, 'limite')} />
      </Rubrique>

      {s.type === 'recurrente' && (
        <Rubrique libelle="Points fixes">
          {!s.f ? (
            <span className="fx-vide">uₙ₊₁ dépend aussi de n : pas de fonction f fixe, donc pas de point fixe.</span>
          ) : e.pointsFixes.valeurs.length === 0 ? (
            <span className="fx-vide">Aucune solution trouvée à f(x) = x.</span>
          ) : (
            <>
              <span className="su-sous-libelle">Solutions de f(x) = x, limites possibles :</span>
              <div className="fx-liste-tex">
                {e.pointsFixes.valeurs.map((v, i) => {
                  const p = texPointFixe(i, e.pointsFixes.valeurs.length, e.pointsFixes.tex[i], v)
                  return (
                    <span key={i} className="fx-racine" title={formaterNombre(v, 10)}>
                      <Tex tex={p.tex} />
                      {p.approx && <span className="fx-approx">≈ {p.approx}</span>}
                    </span>
                  )
                })}
              </div>
            </>
          )}
        </Rubrique>
      )}
    </div>
  )
}

/** Table des termes (n, uₙ), nombre réglable (1 à 100), bouton copier (colonnes séparées par des tabulations). */
export function TableTermes({
  termes,
  nombre,
  erreurNombre,
  surNombre,
  echecs
}: {
  termes: Terme[]
  nombre: string
  erreurNombre?: string
  surNombre: (texte: string) => void
  echecs: EchecSuite[]
}): React.JSX.Element {
  const texte = texteTable(termes)
  return (
    <section className="carte fx-carte su-table-carte">
      <EclatCarte />
      <div className="su-table-haut">
        <Entete icone={TableProperties} titre="Termes" />
        <label className="su-nombre">
          <span>Nombre</span>
          <input
            className={`ip-saisie su-nombre-saisie${erreurNombre ? ' invalide' : ''}`}
            type="number"
            min={1}
            max={TERMES_MAX}
            step={1}
            value={nombre}
            aria-label={`Nombre de termes (1 à ${TERMES_MAX})`}
            aria-invalid={erreurNombre !== undefined}
            onChange={(e) => surNombre(e.target.value)}
          />
        </label>
        <BoutonCopier texte={texte} titre="Copier la table (n et uₙ)" />
      </div>
      {erreurNombre && <Note genre="erreur">{erreurNombre}</Note>}
      {termes.length === 0 ? (
        <p className="fx-vide su-table-vide">
          <ListOrdered size={14} strokeWidth={1.8} /> Aucun terme à afficher.
        </p>
      ) : (
        <div className="su-table-zone">
          <table className="ip-table su-table">
            <thead>
              <tr>
                <th scope="col">n</th>
                <th scope="col">uₙ</th>
              </tr>
            </thead>
            <tbody>
              {termes.map((t) => {
                const existe = Number.isFinite(t.valeur)
                const arrondi = estArrondi(t.valeur)
                return (
                  <tr key={t.n}>
                    <td className="ip-table-rang">{t.n}</td>
                    <td className={existe ? (arrondi ? 'su-arrondi' : '') : 'su-inexistant'} title={existe ? `u${indice(t.n)} = ${formaterNombre(t.valeur, 15)}` : `u${indice(t.n)} n’existe pas`}>
                      {arrondi && <span className="su-environ">≈ </span>}
                      {formaterTerme(t.valeur)}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      <Echecs echecs={echecs} />
    </section>
  )
}
