import { useEffect, useMemo, useState } from 'react'
import { ListOrdered } from 'lucide-react'
import 'katex/dist/katex.min.css'
import { EclatCarte } from '../../../components/EclatCarte'
import type { Definition, EtudeSuite, LectureSuite, Suite, Terme } from '../logique/suites/contrat'
import { etudierSuite, lireSuite, toile } from '../logique/suites/moteur'
import { Segmente, type OptionSegment } from '../communs'
import { messageErreur } from '../fonctions/affichage'
import { FournisseurWolfram } from '../fonctions/Wolfram'
import '../fonctions/fonctions.css'
import { toileSecours } from './cadrage'
import { ChampsSuite } from './ChampsSuite'
import { PanneauEtudeSuite, TableTermes } from './EtudeSuite'
import { COULEUR_ESCALIER, COULEUR_POINTS_FIXES, COULEUR_SUITE, GrapheSuite, type ModeGraphe } from './GrapheSuite'
import { echecsDe, limiteFinie, lireDefinition, lireNombreTermes, termesSecours, type Champ, type LectureVueSuite, type Mode, type Saisies } from './presentation'
import { DemanderClaude } from '../../claude-code/DemanderClaude'
import './suites.css'

/** Exemples de départ : une saisie par mode, gardée quand on bascule de l'un à l'autre. */
const DEPART: Record<Mode, Saisies> = {
  explicite: { expression: '3n + 2', premier: '', n0: '0' },
  recurrente: { expression: '0,5u + 3', premier: '1', n0: '0' }
}

/** Lecteur protégé du moteur (il peut lever tant qu'il n'est pas écrit). */
const lire = (d: Definition): LectureSuite => lireSuite(d)

/**
 * Lectures déjà faites, par saisie : la même suite garde le même objet (et son étude n'est pas refaite). Les échecs
 * ne sont pas gardés (le moteur peut arriver entre-temps).
 */
const lectures = new Map<string, LectureVueSuite>()
function lireMemo(mode: Mode, s: Saisies): LectureVueSuite {
  const cle = JSON.stringify([mode, s.expression, mode === 'recurrente' ? s.premier : '', s.n0])
  const deja = lectures.get(cle)
  if (deja) return deja
  const lu = lireDefinition(mode, s, lire)
  if (lu.etat === 'ok') {
    if (lectures.size >= 64) lectures.delete(lectures.keys().next().value as string)
    lectures.set(cle, lu)
  }
  return lu
}

interface Calcul {
  etude: { ok: true; e: EtudeSuite } | { ok: false; message: string }
  termes: Terme[]
  toile: ArrayLike<number> | null
}

/** Étude, termes et toile, chacun protégé : si l'étude lève, la table et le nuage restent calculés terme à terme. */
function calculer(s: Suite, nombre: number): Calcul {
  let etude: Calcul['etude']
  try {
    etude = { ok: true, e: etudierSuite(s, nombre) }
  } catch (e) {
    etude = { ok: false, message: messageErreur(e) }
  }
  const termes = etude.ok ? etude.e.termes : termesSecours(s, nombre)
  let escalier: ArrayLike<number> | null = null
  if (s.f) {
    try {
      escalier = toile(s, nombre)
    } catch {
      const f = s.f
      escalier = termes.length > 0 ? toileSecours(f, termes[0].valeur, nombre) : null
    }
  }
  return { etude, termes, toile: escalier }
}

/** Valeur recopiée après `ms` sans changement : un seul setState par pause de frappe. */
function useApresPause<T>(valeur: T, ms: number): T {
  const [stable, setStable] = useState(valeur)
  useEffect(() => {
    if (Object.is(valeur, stable)) return
    const id = window.setTimeout(() => setStable(valeur), ms)
    return () => window.clearTimeout(id)
  }, [valeur, stable, ms])
  return stable
}

function vuesGraphe(toileOk: boolean): ReadonlyArray<OptionSegment<ModeGraphe>> {
  return [
    { id: 'nuage', libelle: 'Nuage de points', titre: 'Points (n ; uₙ)' },
    {
      id: 'toile',
      libelle: 'Toile d’araignée',
      titre: toileOk ? 'Courbe de f, droite y = x et escalier des termes' : 'Seulement pour une récurrente uₙ₊₁ = f(uₙ) sans n',
      desactive: !toileOk
    }
  ]
}

/**
 * Onglet « Suites » (J5b) : suite explicite ou récurrente, table des termes, nuage de points ou toile d'araignée,
 * étude (nature, sens, limite, points fixes) avec Wolfram|Alpha pour ce que le calcul local n'établit pas.
 */
export function Suites(): React.JSX.Element {
  const [mode, setMode] = useState<Mode>('explicite')
  const [saisies, setSaisies] = useState<Record<Mode, Saisies>>(DEPART)
  const [nombreTexte, setNombreTexte] = useState('10')
  const [vueGraphe, setVueGraphe] = useState<ModeGraphe>('nuage')

  const courantes = saisies[mode]
  const lecture = useMemo(() => lireMemo(mode, courantes), [mode, courantes])
  const nombre = lireNombreTermes(nombreTexte)
  const suite = lecture.etat === 'ok' ? lecture.s : null

  // Le calcul (étude, termes, toile) attend 150 ms sans frappe : la saisie reste fluide.
  const cible = useMemo(() => ({ s: suite, nombre: nombre.valeur }), [suite, nombre.valeur])
  const stable = useApresPause(cible, 150)
  const calcul = useMemo(() => (stable.s ? calculer(stable.s, stable.nombre) : null), [stable])

  const s = stable.s
  const toileOk = s !== null && s.f !== null
  const modeGraphe: ModeGraphe = vueGraphe === 'toile' && toileOk ? 'toile' : 'nuage'
  const e = calcul?.etude.ok ? calcul.etude.e : null
  const termes = calcul?.termes ?? []
  const limite = e ? limiteFinie(e.limite.valeur) : null
  const pointsFixes = e?.pointsFixes.valeurs ?? []
  const cle = s ? `${s.tex}|${s.n0}|${stable.nombre}|${modeGraphe}` : `vide|${modeGraphe}`

  const changerSaisie = (champ: Champ, texte: string): void => setSaisies((t) => ({ ...t, [mode]: { ...t[mode], [champ]: texte } }))

  return (
    <FournisseurWolfram>
      <div className="fx su">
        <div className="fx-gauche">
          <section className="carte fx-carte su-saisies">
            <EclatCarte />
            <ChampsSuite mode={mode} saisies={courantes} lecture={lecture} surMode={setMode} surSaisie={changerSaisie} />
            <div className="fx-actions-saisie">
              <DemanderClaude
                titre="Suite"
                desactive={!courantes.expression.trim()}
                texte={() =>
                  mode === 'explicite'
                    ? `Voici ma suite (calculatrice de Cartable) : u(n) = ${courantes.expression}, pour n ≥ ${courantes.n0 || '0'}.\nÉtudie-la : premiers termes, sens de variation, limite, nature (arithmétique, géométrique ou autre).`
                    : `Voici ma suite récurrente (calculatrice de Cartable) : u(n+1) = ${courantes.expression} (u est le terme précédent), avec u(${courantes.n0 || '0'}) = ${courantes.premier}.\nÉtudie-la : premiers termes, sens de variation, convergence, points fixes.`
                }
              />
            </div>
          </section>
          <section className="carte fx-carte fx-graphe">
            <EclatCarte />
            <div className="su-graphe-haut">
              <Segmente groupe="suites-graphe" valeur={modeGraphe} surChoix={setVueGraphe} options={vuesGraphe(toileOk)} />
              <span className="su-legende" style={{ ['--su-suite' as string]: COULEUR_SUITE, ['--su-escalier' as string]: COULEUR_ESCALIER, ['--su-fixes' as string]: COULEUR_POINTS_FIXES } as React.CSSProperties}>
                {modeGraphe === 'nuage' ? (
                  <>
                    <span className="su-legende-item suite">uₙ</span>
                    {limite !== null && <span className="su-legende-item limite">limite</span>}
                  </>
                ) : (
                  <>
                    <span className="su-legende-item suite">f</span>
                    <span className="su-legende-item diagonale">y = x</span>
                    <span className="su-legende-item escalier">termes</span>
                    {pointsFixes.length > 0 && <span className="su-legende-item fixes">points fixes</span>}
                  </>
                )}
              </span>
            </div>
            <GrapheSuite mode={modeGraphe} termes={termes} limite={limite} f={s?.f ?? null} toile={calcul?.toile ?? null} pointsFixes={pointsFixes} cle={cle} />
            <p className="fx-aide">Molette : zoom (Maj : horizontal, Alt : vertical) · glisser : déplacer · double-clic : recentrer</p>
          </section>
        </div>

        <div className="fx-droite">
          {s && calcul ? (
            <>
              <PanneauEtudeSuite s={s} etude={calcul.etude} />
              <TableTermes termes={termes} nombre={nombreTexte} erreurNombre={nombre.erreur} surNombre={setNombreTexte} echecs={echecsDe(e, 'termes')} />
            </>
          ) : (
            <section className="carte fx-carte fx-vide-carte">
              <EclatCarte />
              <ListOrdered size={22} strokeWidth={1.6} />
              <p>Saisis une suite à gauche (par exemple « 3n + 2 », ou en récurrente « 0,5u + 3 » avec u₀ = 1) pour voir ses termes et son étude.</p>
            </section>
          )}
        </div>
      </div>
    </FournisseurWolfram>
  )
}
