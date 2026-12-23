import { useEffect, useMemo, useRef, useState } from 'react'
import { ChartSpline, Plus } from 'lucide-react'
import 'katex/dist/katex.min.css'
import { EclatCarte } from '../../../components/EclatCarte'
import type { Etude, Expression } from '../logique/fonctions/contrat'
import { comparer, etudier, integrer, lire } from '../logique/fonctions/moteur'
import { messageErreur } from './affichage'
import { calculerIntegrale } from './bornes'
import { ChampFonction, type LectureVue } from './ChampFonction'
import { PanneauEquation, SelecteurEquation } from './Equation'
import { SELECTION_VIDE, cibleEquation, marquesDe, memeCible, normaliser, oublier, proposeesDe, resoudre, type CibleEquation, type FonctionEquation, type Selection } from './selectionEquation'
import { PanneauEtude, type CalculIntegrale, type ReglageIntegrale } from './Etude'
import { Graphe, type Aire, type Courbe, type MarquesEquation } from './Graphe'
import { LISTE_DEPART, ajouter, changerTexte, couleurDe, exempleDe, rangEtudie, supprimable, supprimer, voisin, type FonctionSaisie } from './liste'
import { lireNombre } from './vue'
import { FournisseurWolfram } from './Wolfram'
import { DemanderClaude } from '../../claude-code/DemanderClaude'
import './fonctions.css'

/** Teinte des solutions (bandes, points d'intersection) : sable, distincte des courbes et des couleurs d'état. */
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

/** Expression constante lue par le moteur (« pi/2 », « ln(2) ») ; null si ce n'en est pas une. */
function constante(texte: string): number | null {
  const n = lireNombre(texte)
  if (n !== null) return n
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

/** Garde l'objet précédent tant que `egal` le juge identique au nouveau (identité stable pour les mémos et la pause). */
function useStable<T>(valeur: T, egal: (a: T, b: T) => boolean): T {
  const ref = useRef(valeur)
  if (!egal(ref.current, valeur)) ref.current = valeur
  return ref.current
}

/**
 * Onglet « Fonctions » (J5a, liste dynamique depuis J5c) : au départ f seule, « Ajouter une fonction » en ajoute
 * d'autres (g, h, p…), toutes tracées ensemble ; étude complète de la fonction choisie (Df, f', racines, limites,
 * tableau de variations, intégrale) ; équation / inéquation entre fonctions ; Wolfram|Alpha proposé pour ce que le
 * calcul local n'a pas su établir.
 */
export function Fonctions(): React.JSX.Element {
  const [liste, setListe] = useState<readonly FonctionSaisie[]>(LISTE_DEPART)
  const [choix, setChoix] = useState('f')
  /** Dernière fonction ajoutée : son champ prend le curseur à son apparition. */
  const [nouvelle, setNouvelle] = useState<string | null>(null)
  /** Champ à focaliser après une suppression (lu par l'effet ci-dessous, aucun rendu). */
  const aFocaliser = useRef<string | null>(null)
  const listeRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const nom = aFocaliser.current
    if (!nom) return
    aFocaliser.current = null
    const champ = listeRef.current?.querySelector<HTMLInputElement>(`input[data-nom="${CSS.escape(nom)}"]`)
    champ?.focus({ preventScroll: false })
  }, [liste])
  const [reglage, setReglage] = useState<ReglageIntegrale>({ active: false, a: '0', b: '1' })

  const lus = useMemo(() => liste.map((d) => lireMemo(d.texte)), [liste])

  // Fonction étudiée : celle choisie si elle est lisible, sinon la première lisible.
  const rang = rangEtudie(
    liste,
    lus.map((l) => l.f !== null),
    choix
  )
  const nomChoisi = rang >= 0 ? liste[rang].nom : null
  const fChoisie = rang >= 0 ? lus[rang].f : null

  // L'étude (plus lourde que le tracé) attend 150 ms sans frappe : la saisie reste fluide. La fonction et son nom sont
  // différés ensemble pour que le titre, la couleur et la formule du panneau restent d'accord.
  const cible = useMemo(() => ({ nom: nomChoisi, f: fChoisie }), [nomChoisi, fChoisie])
  const etudiee = useApresPause(cible, 150)
  const fEtudiee = etudiee.f
  const nomEtudie = etudiee.nom
  const etude = useMemo(() => (fEtudiee ? etudierSur(fEtudiee) : null), [fEtudiee])
  // Racines affichées (x₁, x₂… de l'étude) : bornes « x1 », « r1 »… de l'intégrale.
  const racines = etude?.ok ? etude.e.racines.valeurs : null
  const calcul = useMemo<CalculIntegrale>(
    () =>
      reglage.active && fEtudiee && nomEtudie
        ? calculerIntegrale(reglage.a, reglage.b, racines, constante, nomEtudie, (a, b) => integrer(fEtudiee, a, b), messageErreur)
        : { etat: 'inactive' },
    [fEtudiee, nomEtudie, reglage, racines]
  )

  const courbes = useMemo<Courbe[]>(
    () => liste.flatMap((d, i) => (lus[i].f ? [{ nom: d.nom, couleur: couleurDe(d.nom), f: lus[i].f! }] : [])),
    [liste, lus]
  )
  const suivie = nomChoisi ? courbes.findIndex((c) => c.nom === nomChoisi) : -1
  const aire = useMemo<Aire | null>(
    () =>
      fEtudiee && nomEtudie && calcul.etat === 'calcul' && calcul.r.ok
        ? { f: fEtudiee, a: calcul.a, b: calcul.b, couleur: couleurDe(nomEtudie) }
        : null,
    [fEtudiee, nomEtudie, calcul]
  )

  // Équation / inéquation : rien par défaut ; calcul après la même pause de 150 ms que l'étude.
  const [selection, setSelection] = useState<Selection>(SELECTION_VIDE)
  const fonctionsEq = useMemo<FonctionEquation[]>(() => liste.map((d, i) => ({ nom: d.nom, etat: lus[i].vue.etat, f: lus[i].f })), [liste, lus])
  const proposees = useMemo(() => proposeesDe(fonctionsEq), [fonctionsEq])
  // Inéquation devenue à 3 membres ou plus (une fonction ressaisie) : retour à « = », corrigé pendant le rendu
  // (ajustement d'état recommandé par React, un seul rendu de plus, seulement quand la sélection change de sens).
  const selectionCoherente = normaliser(selection, proposees)
  if (selectionCoherente !== selection) setSelection(selectionCoherente)
  // Les expressions sont stables (lireMemo) : la cible garde la même identité (et le calcul n'est pas relancé) tant
  // que la sélection, un membre ou son état ne change pas, même si une autre fonction est modifiée.
  const cibleEq = useStable<CibleEquation | null>(
    useMemo(() => cibleEquation(selection, fonctionsEq), [selection, fonctionsEq]),
    memeCible
  )
  const eqStable = useApresPause(cibleEq, 150)
  const resultatEq = useMemo(() => (eqStable ? resoudre(eqStable, comparer, messageErreur) : null), [eqStable])
  const marques = useMemo<MarquesEquation | null>(
    () =>
      // Comme l'étude, le dernier résultat reste affiché pendant la pause ; retirer l'équation l'efface aussitôt.
      cibleEq && resultatEq?.etat === 'ok' ? { ...marquesDe(resultatEq.c), couleur: COULEUR_SOLUTIONS } : null,
    [cibleEq, resultatEq]
  )

  const changerSaisie = (nom: string, texte: string): void => setListe((l) => changerTexte(l, nom, texte))
  const ajouterFonction = (): void => {
    const suivante = ajouter(liste)
    setListe(suivante)
    setNouvelle(suivante[suivante.length - 1].nom)
  }
  const supprimerFonction = (nom: string): void => {
    // Le focus part sur le champ voisin (suivant, sinon précédent) une fois la liste mise à jour.
    aFocaliser.current = voisin(liste, nom)
    setListe((l) => supprimer(l, nom))
    setSelection((s) => oublier(s, nom))
    if (nouvelle === nom) setNouvelle(null)
  }

  const peutSupprimer = supprimable(liste)

  return (
    <FournisseurWolfram>
      <div className="fx">
        <div className="fx-gauche">
          <section className="carte fx-carte fx-saisies">
            <EclatCarte />
            <div className="fx-liste-champs" ref={listeRef}>
              {liste.map((d, i) => (
                <ChampFonction
                  key={d.nom}
                  nom={d.nom}
                  couleur={couleurDe(d.nom)}
                  valeur={d.texte}
                  lecture={lus[i].vue}
                  choisie={i === rang}
                  placeholder={`ex. ${exempleDe(d.nom)}`}
                  surSaisie={(t) => changerSaisie(d.nom, t)}
                  surChoix={() => setChoix(d.nom)}
                  surSuppression={peutSupprimer ? () => supprimerFonction(d.nom) : undefined}
                  focusAuMontage={d.nom === nouvelle}
                />
              ))}
            </div>
            <div className="fx-actions-saisie">
              <button type="button" className="fx-ajouter" onClick={ajouterFonction}>
                <Plus size={14} strokeWidth={2} />
                Ajouter une fonction
              </button>
              <DemanderClaude
                titre={`Fonctions · ${liste.map((d) => d.nom).join(', ')}`}
                desactive={!liste.some((d) => d.texte.trim())}
                texte={() =>
                  [
                    'Voici mes fonctions (calculatrice de Cartable) :',
                    ...liste.filter((d) => d.texte.trim()).map((d) => `- ${d.nom}(x) = ${d.texte}`),
                    reglage.active ? `Intégrale demandée de ${reglage.a} à ${reglage.b}.` : '',
                    'Fais l’étude complète : domaine, dérivée, variations, limites, extremums, et ce qui est intéressant à remarquer.'
                  ]
                    .filter(Boolean)
                    .join('\n')
                }
              />
            </div>
            <SelecteurEquation selection={selection} surChange={setSelection} noms={proposees} couleurs={proposees.map(couleurDe)} />
          </section>
          <section className="carte fx-carte fx-graphe">
            <EclatCarte />
            <Graphe courbes={courbes} aire={aire} suivie={suivie} equation={marques} />
            <p className="fx-aide">Molette : zoom (Maj : horizontal, Alt : vertical) · glisser : déplacer · double-clic : recentrer</p>
          </section>
        </div>

        <div className="fx-droite">
          {cibleEq && eqStable && resultatEq && <PanneauEquation membres={eqStable.membres} relation={eqStable.relation} resultat={resultatEq} />}
          {fEtudiee && etude && nomEtudie ? (
            <PanneauEtude
              nom={nomEtudie}
              couleur={couleurDe(nomEtudie)}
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
