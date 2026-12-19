import { CircleAlert, SquareFunction, Info, Sigma, TableProperties, TriangleAlert } from 'lucide-react'
import { EclatCarte } from '../../../components/EclatCarte'
import type { Echec, Etude as EtudeMoteur, Expression, Point } from '../logique/fonctions/contrat'
import { formaterNombre, limites, texNombre, texRacine } from './affichage'
import type { CalculIntegrale } from './bornes'
import { TableauVariations } from './TableauVariations'
import { Tex } from './Tex'
import { BoutonWolfram } from './Wolfram'

export function Entete({ icone: Icone, titre, sousTitre }: { icone: typeof Info; titre: string; sousTitre?: string }): React.JSX.Element {
  return (
    <div className="ip-entete">
      <span className="ip-entete-icone">
        <Icone size={16} strokeWidth={1.8} />
      </span>
      <div>
        <h2 className="ip-entete-titre">{titre}</h2>
        {sousTitre && <p className="ip-entete-sous-titre">{sousTitre}</p>}
      </div>
    </div>
  )
}

export function Note({ genre = 'info', children }: { genre?: 'info' | 'erreur' | 'doute'; children: React.ReactNode }): React.JSX.Element {
  const Icone = genre === 'erreur' ? CircleAlert : genre === 'doute' ? TriangleAlert : Info
  return (
    <p className={`fx-note ${genre}`} role={genre === 'erreur' ? 'alert' : undefined}>
      <Icone size={14} strokeWidth={1.9} />
      <span>{children}</span>
    </p>
  )
}

/** Une rubrique de l'étude : libellé à gauche, contenu (LaTeX) à droite. */
function Rubrique({ libelle, children }: { libelle: string; children: React.ReactNode }): React.JSX.Element {
  return (
    <div className="fx-rubrique">
      <span className="fx-rubrique-libelle">{libelle}</span>
      <div className="fx-rubrique-contenu">{children}</div>
    </div>
  )
}

/** Échecs d'un point donné : raison + bouton Wolfram (seul endroit où il apparaît). */
export function Echecs({ echecs, point }: { echecs: Echec[]; point: Point }): React.JSX.Element | null {
  const liste = echecs.filter((e) => e.point === point)
  if (liste.length === 0) return null
  return (
    <div className="fx-echecs">
      {liste.map((e, i) => (
        <div className="fx-echec" key={`${e.point}-${i}`}>
          <Note genre="doute">{e.raison}</Note>
          <BoutonWolfram question={e.questionWolfram} />
        </div>
      ))}
    </div>
  )
}

export interface ReglageIntegrale {
  active: boolean
  a: string
  b: string
}

export type { CalculIntegrale }

/** Panneau d'étude de la fonction choisie. `etude` : résultat du moteur, ou message si le moteur a levé une erreur. */
export function PanneauEtude({
  nom,
  couleur,
  f,
  etude,
  integrale,
  calcul,
  surIntegrale
}: {
  nom: string
  couleur: string
  f: Expression
  etude: { ok: true; e: EtudeMoteur } | { ok: false; message: string }
  integrale: ReglageIntegrale
  calcul: CalculIntegrale
  surIntegrale: (r: ReglageIntegrale) => void
}): React.JSX.Element {
  const style = { ['--fx-couleur' as string]: couleur } as React.CSSProperties
  return (
    <div className="fx-etude" style={style}>
      <section className="carte fx-carte">
        <EclatCarte />
        <Entete icone={SquareFunction} titre={`Étude de ${nom}`} />
        <div className="fx-formule">
          <Tex tex={`${nom}(x) = ${f.tex}`} bloc />
        </div>
        {!etude.ok ? (
          <Note genre="erreur">{etude.message}</Note>
        ) : (
          <ContenuEtude nom={nom} e={etude.e} />
        )}
      </section>

      {etude.ok && (
        <section className="carte fx-carte">
          <EclatCarte />
          <Entete icone={TableProperties} titre="Tableau de variations" />
          <TableauVariations noeuds={etude.e.variations.noeuds} troncons={etude.e.variations.troncons} derivee={etude.e.derivee} nom={nom} couleur={couleur} />
          <Echecs echecs={etude.e.echecs} point="variations" />
        </section>
      )}

      <section className="carte fx-carte">
        <EclatCarte />
        <BlocIntegrale nom={nom} reglage={integrale} calcul={calcul} surChange={surIntegrale} echecs={etude.ok ? etude.e.echecs : []} />
      </section>
    </div>
  )
}

function LigneRacine({ i, tex, v }: { i: number; tex: string | undefined; v: number }): React.JSX.Element {
  const r = texRacine(i, tex, v)
  return (
    <>
      <Tex tex={r.tex} />
      {r.approx && <span className="fx-approx">≈ {r.approx}</span>}
    </>
  )
}

function ContenuEtude({ nom, e }: { nom: string; e: EtudeMoteur }): React.JSX.Element {
  const lim = limites(e.variations.noeuds, nom, e.variations.troncons)
  return (
    <div className="fx-rubriques">
      <Rubrique libelle="Ensemble de définition">
        <Tex tex={`D_{${nom}} = ${e.definition.tex}`} />
        {!e.definition.certain && <Note genre="doute">Établi par le calcul numérique : à confirmer.</Note>}
        <Echecs echecs={e.echecs} point="definition" />
      </Rubrique>

      <Rubrique libelle="Dérivée">
        {e.derivee ? <Tex tex={`${nom}'(x) = ${e.derivee.tex}`} /> : <span className="fx-vide">Pas de dérivée exacte.</span>}
        <Echecs echecs={e.echecs} point="derivee" />
      </Rubrique>

      <Rubrique libelle="Racines">
        {e.racines.valeurs.length === 0 ? (
          <span className="fx-vide">{e.racines.complet ? `${nom}(x) = 0 n’a pas de solution.` : 'Aucune racine trouvée.'}</span>
        ) : (
          <div className="fx-liste-tex">
            {e.racines.valeurs.map((v, i) => (
              <span key={i} className="fx-racine" title={formaterNombre(v, 10)}>
                <LigneRacine i={i} tex={e.racines.tex[i]} v={v} />
              </span>
            ))}
          </div>
        )}
        {!e.racines.complet && e.racines.valeurs.length > 0 && <Note genre="doute">Liste peut-être incomplète.</Note>}
        <Echecs echecs={e.echecs} point="racines" />
      </Rubrique>

      <Rubrique libelle="Limites">
        {lim.length === 0 ? (
          <span className="fx-vide">Aucune limite aux bornes de l’intervalle étudié.</span>
        ) : (
          <div className="fx-liste-tex">
            {lim.map((t, i) => (
              <Tex key={i} tex={t} />
            ))}
          </div>
        )}
        <Echecs echecs={e.echecs} point="limites" />
      </Rubrique>
    </div>
  )
}

function BlocIntegrale({
  nom,
  reglage,
  calcul,
  surChange,
  echecs
}: {
  nom: string
  reglage: ReglageIntegrale
  calcul: CalculIntegrale
  surChange: (r: ReglageIntegrale) => void
  echecs: Echec[]
}): React.JSX.Element {
  return (
    <>
      <label className="fx-case">
        <input type="checkbox" checked={reglage.active} onChange={(ev) => surChange({ ...reglage, active: ev.target.checked })} />
        <span className="fx-case-boite" aria-hidden />
        <Sigma size={15} strokeWidth={1.8} />
        Intégrale de a à b
      </label>
      {reglage.active && (
        <div className="fx-integrale">
          <div className="fx-bornes">
            <label className="ip-champ">
              <span className="ip-champ-libelle">a</span>
              <input className="ip-saisie" spellCheck={false} value={reglage.a} onChange={(ev) => surChange({ ...reglage, a: ev.target.value })} />
            </label>
            <label className="ip-champ">
              <span className="ip-champ-libelle">b</span>
              <input className="ip-saisie" spellCheck={false} value={reglage.b} onChange={(ev) => surChange({ ...reglage, b: ev.target.value })} />
            </label>
          </div>
          <p className="fx-bornes-aide">Nombre (« 2,5 », « pi/2 »), racine de {nom} (« x1 », « x2 »…), « -inf » ou « inf ».</p>
          {calcul.etat === 'bornes' && <Note genre="erreur">{calcul.message}</Note>}
          {calcul.etat === 'panne' && <Note genre="erreur">{calcul.message}</Note>}
          {calcul.etat === 'calcul' &&
            (calcul.r.ok ? (
              <div className="fx-integrale-resultat">
                <Tex tex={`\\int_{${calcul.texA}}^{${calcul.texB}} ${nom}(x)\\,\\mathrm{d}x \\approx ${texNombre(calcul.r.valeur)}`} bloc />
                {(calcul.texA.startsWith('x_') || calcul.texB.startsWith('x_')) && (
                  <span className="fx-erreur-estimee">
                    {[calcul.texA.startsWith('x_') ? `a ≈ ${formaterNombre(calcul.a)}` : '', calcul.texB.startsWith('x_') ? `b ≈ ${formaterNombre(calcul.b)}` : ''].filter(Boolean).join(' · ')}
                  </span>
                )}
                <span className="fx-erreur-estimee">erreur estimée ± {formaterNombre(calcul.r.erreur, 2)}</span>
              </div>
            ) : (
              <div className="fx-echec">
                <Note genre="doute">{calcul.r.raison}</Note>
                <BoutonWolfram question={calcul.r.questionWolfram} />
              </div>
            ))}
          <Echecs echecs={echecs} point="integrale" />
        </div>
      )}
    </>
  )
}
