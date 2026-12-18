import { useEffect, useMemo, useState } from 'react'
import { ChartSpline } from 'lucide-react'
import 'katex/dist/katex.min.css'
import { EclatCarte } from '../../../components/EclatCarte'
import type { Etude, Expression } from '../logique/fonctions/contrat'
import { comparer, etudier, integrer, lire } from '../logique/fonctions/moteur'
import { messageErreur } from './affichage'
import { ChampFonction, type LectureVue } from './ChampFonction'
import { PanneauEquation, SelecteurEquation } from './Equation'
import { SELECTION_VIDE, cibleEquation, resoudre, type CibleEquation, type EtatMembre, type Selection } from './selectionEquation'
import { PanneauEtude, type CalculIntegrale, type ReglageIntegrale } from './Etude'
import { Graphe, type Aire, type Courbe, type MarquesEquation } from './Graphe'
import { lireNombre } from './vue'
import { FournisseurWolfram } from './Wolfram'
import './fonctions.css'

/** f, g, h : une couleur chacune (teintes des rubriques, hors rouge/orange/vert réservés à l'état). */
const FONCTIONS = [
  { nom: 'f', couleur: '#8fa8d8', exemple: 'x^3 - 3x' },
  { nom: 'g', couleur: '#7ed4c9', exemple: 'ln(x)' },
  { nom: 'h', couleur: '#f0a3c6', exemple: 'x e^(-x)' }
] as const

const NOMS = FONCTIONS.map((d) => d.nom)
/** Teinte des solutions (bandes, points d'intersection) : sable, distincte de f, g, h et des couleurs d'état. */
const COULEUR_SOLUTIONS = '#c2a878'

type Lu = { vue: LectureVue; f: Expression | null }

/** Lecture protégée : le moteur peut lever (pas encore écrit, saisie exotique) ; on rend toujours un message propre. */
function lireSur(texte: string): Lu {
  if (texte.trim() === '') return { vue: { etat: 'vide' }, f: null }
  try {
    const l = lire(texte)
    if (l.ok) return { vue: { etat: 'ok', tex: l.f.tex }, f: l.f }
    return { vue: { etat: 'erreur', message: l.erreur, position: l.position }, f: null }
  } catch (e) {
    return { vue: { etat: 'erreur', message: messageErreur(e) }, f: null }
  }
}

/**
 * Lectures déjà faites, par texte : modifier g ne relit pas f, et f garde la même Expression (son étude, mémorisée
 * tant que l'objet ne change pas, n'est pas refaite). Les échecs ne sont pas gardés (le moteur peut arriver entre-temps).
 */
const lectures = new Map<string, Lu>()
function lireMemo(texte: string): Lu {
  const deja = lectures.get(texte)
  if (deja) return deja
  const lu = lireSur(texte)
  if (lu.f) {
    if (lectures.size >= 64) lectures.delete(lectures.keys().next().value as string)
    lectures.set(texte, lu)
  }
  return lu
}

function etudierSur(f: Expression): { ok: true; e: Etude } | { ok: false; message: string } {
  try {
    return { ok: true, e: etudier(f) }
  } catch (e) {
    return { ok: false, message: messageErreur(e) }
  }
}

/** Borne d'intégrale : nombre à la française, sinon expression constante lue par le moteur (« pi/2 », « ln(2) »). */
function lireBorne(texte: string): number | null {
  const n = lireNombre(texte)
  if (n !== null) return n
  if (texte.trim() === '') return null
  try {
    const l = lire(texte)
    if (!l.ok) return null
    const v0 = l.f.evaluer(0)
    const v1 = l.f.evaluer(1)
    return Number.isFinite(v0) && v0 === v1 ? v0 : null
  } catch {
    return null
  }
}

function calculerIntegrale(f: Expression | null, r: ReglageIntegrale): CalculIntegrale {
  if (!r.active || !f) return { etat: 'inactive' }
  const a = lireBorne(r.a)
  const b = lireBorne(r.b)
  if (a === null || b === null) return { etat: 'bornes', message: `Borne ${a === null ? 'a' : 'b'} illisible : saisis un nombre (« 2,5 », « pi/2 »…).` }
  try {
    return { etat: 'calcul', a, b, r: integrer(f, a, b) }
  } catch (e) {
    return { etat: 'panne', message: messageErreur(e) }
  }
}

/**
 * Valeur recopiée après `ms` sans changement : un seul setState par pause de frappe (aucun par touche), la minuterie
 * étant simplement relancée tant que la valeur change.
 */
function useApresPause<T>(valeur: T, ms: number): T {
  const [stable, setStable] = useState(valeur)
  useEffect(() => {
    if (Object.is(valeur, stable)) return
    const id = window.setTimeout(() => setStable(valeur), ms)
    return () => window.clearTimeout(id)
  }, [valeur, stable, ms])
  return stable
}

/**
 * Onglet « Fonctions » (J5a) : jusqu'à trois fonctions f, g, h tracées ensemble ; étude complète de la fonction
 * choisie (Df, f', racines, limites, tableau de variations, intégrale) ; Wolfram|Alpha proposé pour ce que le
 * calcul local n'a pas su établir.
 */
export function Fonctions(): React.JSX.Element {
  const [saisies, setSaisies] = useState<string[]>([FONCTIONS[0].exemple, '', ''])
  const [choix, setChoix] = useState(0)
  const [reglage, setReglage] = useState<ReglageIntegrale>({ active: false, a: '0', b: '1' })

  const lus = useMemo(() => saisies.map(lireMemo), [saisies])

  // Fonction étudiée : celle choisie si elle est lisible, sinon la première lisible.
  const choisie = lus[choix]?.f ? choix : lus.findIndex((l) => l.f !== null)
  const fChoisie = choisie >= 0 ? lus[choisie].f : null

  // L'étude (plus lourde que le tracé) attend 150 ms sans frappe : la saisie reste fluide. La fonction et son rang
  // sont différés ensemble pour que le titre, la couleur et la formule du panneau restent d'accord.
  const cible = useMemo(() => ({ rang: choisie, f: fChoisie }), [choisie, fChoisie])
  const etudiee = useApresPause(cible, 150)
  const fEtudiee = etudiee.f
  const etude = useMemo(() => (fEtudiee ? etudierSur(fEtudiee) : null), [fEtudiee])
  const calcul = useMemo(() => calculerIntegrale(fEtudiee, reglage), [fEtudiee, reglage])

  const courbes = useMemo<Courbe[]>(
    () => lus.flatMap((l, i) => (l.f ? [{ nom: FONCTIONS[i].nom, couleur: FONCTIONS[i].couleur, f: l.f }] : [])),
    [lus]
  )
  const suivie = choisie >= 0 ? courbes.findIndex((c) => c.nom === FONCTIONS[choisie].nom) : -1
  const aire = useMemo<Aire | null>(
    () =>
      fEtudiee && calcul.etat === 'calcul' && calcul.r.ok && etudiee.rang >= 0
        ? { f: fEtudiee, a: calcul.a, b: calcul.b, couleur: FONCTIONS[etudiee.rang].couleur }
        : null,
    [fEtudiee, calcul, etudiee.rang]
  )

  // Équation / inéquation : rien par défaut ; calcul après la même pause de 150 ms que l'étude.
  const [selection, setSelection] = useState<Selection>(SELECTION_VIDE)
  // Les expressions sont stables (lireMemo) et l'état de chaque saisie est une chaîne : la cible ne change (et le
  // calcul n'est relancé) que si la sélection, un membre ou son état change, pas à chaque rendu.
  const [e0, e1, e2] = lus.map<EtatMembre>((l) => l.vue.etat)
  const [f0, f1, f2] = lus.map((l) => l.f)
  const cibleEq = useMemo<CibleEquation | null>(
    () => cibleEquation(selection, [e0, e1, e2], [f0, f1, f2], NOMS),
    [selection, e0, e1, e2, f0, f1, f2]
  )
  const eqStable = useApresPause(cibleEq, 150)
  const resultatEq = useMemo(() => (eqStable ? resoudre(eqStable, comparer, messageErreur) : null), [eqStable])
  const marques = useMemo<MarquesEquation | null>(
    () =>
      // Comme l'étude, le dernier résultat reste affiché pendant la pause ; retirer l'équation l'efface aussitôt.
      cibleEq && resultatEq?.etat === 'ok'
        ? { points: resultatEq.c.egalites.points, intervalles: resultatEq.c.relation === '=' ? [] : resultatEq.c.intervalles, couleur: COULEUR_SOLUTIONS }
        : null,
    [cibleEq, resultatEq]
  )

  const changerSaisie = (i: number, texte: string): void => setSaisies((s) => s.map((v, j) => (j === i ? texte : v)))

  return (
    <FournisseurWolfram>
      <div className="fx">
        <div className="fx-gauche">
          <section className="carte fx-carte fx-saisies">
            <EclatCarte />
            {FONCTIONS.map((d, i) => (
              <ChampFonction
                key={d.nom}
                nom={d.nom}
                couleur={d.couleur}
                valeur={saisies[i]}
                lecture={lus[i].vue}
                choisie={i === choisie}
                placeholder={`ex. ${d.exemple}`}
                surSaisie={(t) => changerSaisie(i, t)}
                surChoix={() => setChoix(i)}
              />
            ))}
            <SelecteurEquation selection={selection} surChange={setSelection} noms={NOMS} />
          </section>
          <section className="carte fx-carte fx-graphe">
            <EclatCarte />
            <Graphe courbes={courbes} aire={aire} suivie={suivie} equation={marques} />
            <p className="fx-aide">Molette : zoom (Maj : horizontal, Alt : vertical) · glisser : déplacer · double-clic : recentrer</p>
          </section>
        </div>

        <div className="fx-droite">
          {cibleEq && eqStable && resultatEq && (
            <PanneauEquation
              membres={eqStable.membres}
              relation={eqStable.relation}
              noms={NOMS}
              resultat={resultatEq}
            />
          )}
          {fEtudiee && etude && etudiee.rang >= 0 ? (
            <PanneauEtude
              nom={FONCTIONS[etudiee.rang].nom}
              couleur={FONCTIONS[etudiee.rang].couleur}
              f={fEtudiee}
              etude={etude}
              integrale={reglage}
              calcul={calcul}
              surIntegrale={setReglage}
            />
          ) : (
            <section className="carte fx-carte fx-vide-carte">
              <EclatCarte />
              <ChartSpline size={22} strokeWidth={1.6} />
              <p>Saisis une fonction à gauche (par exemple « x^3 - 3x » ou « 2x e^(-x) ») pour voir son étude.</p>
            </section>
          )}
        </div>
      </div>
    </FournisseurWolfram>
  )
}
