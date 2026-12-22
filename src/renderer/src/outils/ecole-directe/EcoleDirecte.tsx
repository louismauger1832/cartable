import { useCallback, useEffect, useRef, useState } from 'react'
import { CalendarDays, ClipboardList, GraduationCap } from 'lucide-react'
import type { DonneesED, ErreurED, EtatED } from '../../../../shared/ecoledirecte'
import { Segmente } from '../calculatrice/communs'
import { apiED, sur } from './api'
import { Bandeau } from './Bandeau'
import { EtatVide } from './EtatVide'
import { OngletNotes } from './OngletNotes'
import { OngletEdt } from './OngletEdt'
import { OngletVieScolaire } from './OngletVieScolaire'
import { doitActualiserALOuverture, doitOublierDonnees, vueED } from './logique'
// Styles des choix segmentés (classes calc-seg*) réutilisés tels quels, puis ceux de la fenêtre.
import '../calculatrice/calculatrice.css'
import './ecoledirecte.css'

type Onglet = 'notes' | 'edt' | 'vie'

const ONGLETS = [
  { id: 'notes', libelle: <><GraduationCap size={15} strokeWidth={1.8} /> Notes</> },
  { id: 'edt', libelle: <><CalendarDays size={15} strokeWidth={1.8} /> Emploi du temps</> },
  { id: 'vie', libelle: <><ClipboardList size={15} strokeWidth={1.8} /> Vie scolaire</> }
] as const

/** Erreur locale quand le module principal ne répond pas (pas de code CAR : il n'en a pas donné). */
const ERREUR_SILENCE: ErreurED = { code: '', titre: 'École Directe ne répond pas', detail: 'Le module École Directe de Cartable n’a pas répondu. Réessaie dans un instant.' }

/**
 * Fenêtre « École Directe » (J6) : notes et moyennes, emploi du temps, vie scolaire.
 * À l'ouverture : état + cache (sans réseau), puis UNE actualisation si une session est possible ; ensuite seulement au
 * clic « Actualiser ». Les onglets restent montés (masqués par `hidden`) pour garder leur état.
 */
export function EcoleDirecte(): React.JSX.Element {
  const [apiDisponible, setApiDisponible] = useState(() => apiED() !== null)
  const [etat, setEtat] = useState<EtatED | null>(null)
  const [etatLu, setEtatLu] = useState(false)
  const [donnees, setDonnees] = useState<DonneesED | null>(null)
  const [erreur, setErreur] = useState<ErreurED | null>(null)
  const [occupe, setOccupe] = useState(false)
  const [onglet, setOnglet] = useState<Onglet>('notes')
  const actualisationOuvertureFaite = useRef(false)
  const enVol = useRef(false)
  const etatPrecedent = useRef<EtatED | null>(null)
  /** Incrémenté à chaque oubli (déconnexion, changement de compte) : une réponse plus ancienne est ignorée. */
  const generation = useRef(0)

  /** Applique un nouvel état ; déconnexion ou autre compte → oubli des données affichées (et réactualisation possible). */
  const appliquerEtat = useCallback((e: EtatED) => {
    if (doitOublierDonnees(etatPrecedent.current, e)) {
      generation.current++
      setDonnees(null)
      setErreur(null)
      actualisationOuvertureFaite.current = false
    }
    etatPrecedent.current = e
    setEtat(e)
  }, [])

  const actualiser = useCallback(async () => {
    const ed = apiED()
    if (!ed || enVol.current) return
    enVol.current = true
    const gen = generation.current
    setOccupe(true)
    const res = await sur(() => ed.actualiser())
    enVol.current = false
    setOccupe(false)
    if (gen === generation.current) {
      if (!res) setErreur(ERREUR_SILENCE)
      else if (res.ok) {
        setDonnees(res.donnees)
        setErreur(null)
      } else setErreur(res.erreur)
    }
    const e = await sur(() => ed.etat())
    if (e) appliquerEtat(e)
  }, [appliquerEtat])

  const charger = useCallback(async (estVivant: () => boolean) => {
    const ed = apiED()
    setApiDisponible(ed !== null)
    if (!ed) return
    const [e, d] = await Promise.all([sur(() => ed.etat()), sur(() => ed.donnees())])
    if (!estVivant()) return
    if (e) appliquerEtat(e)
    else setEtat(null)
    if (d && e?.phase !== 'non_configure') setDonnees(d)
    setErreur(e ? null : ERREUR_SILENCE)
    setEtatLu(true)
  }, [appliquerEtat])

  // Chargement initial (cache, sans réseau) et abonnement aux changements d'état.
  useEffect(() => {
    let vivant = true
    void charger(() => vivant)
    let desabonner: () => void = () => undefined
    try {
      const d = apiED()?.surChangement((e) => {
        if (vivant) appliquerEtat(e)
      })
      if (typeof d === 'function') desabonner = d
    } catch {
      /* pas d'abonnement : l'état sera relu à chaque actualisation */
    }
    return () => {
      vivant = false
      desabonner()
    }
  }, [charger, appliquerEtat])

  // Actualisation d'ouverture : une seule fois, dès qu'une session est possible (y compris si tu te connectes pendant
  // que la fenêtre est ouverte).
  // Le drapeau garantit l'appel unique même si l'état change souvent.
  const phase = etat?.phase
  useEffect(() => {
    if (!etatLu || !doitActualiserALOuverture(etat, actualisationOuvertureFaite.current)) return
    actualisationOuvertureFaite.current = true
    void actualiser()
  }, [etatLu, etat, actualiser])

  const vue = vueED(etat, donnees, apiDisponible, etatLu)
  const enCours = occupe || Boolean(etat?.enCours)
  const reessayer = (): void => {
    setEtatLu(false)
    void charger(() => true)
  }

  return (
    <div className="ed">
      <Bandeau
        etat={etat}
        donnees={donnees}
        erreur={erreur}
        enCours={enCours}
        peutActualiser={apiDisponible && (phase === 'connecte' || phase === 'erreur')}
        surActualiser={() => void actualiser()}
      />
      {vue !== 'donnees' ? (
        <EtatVide vue={vue} etat={etat} erreur={erreur} enCours={enCours} surReessayer={reessayer} surActualiser={() => void actualiser()} />
      ) : (
        donnees && (
        <>
          <div className="ed-onglets">
            <Segmente groupe="ed-onglet" className="calc-seg-onglets" valeur={onglet} surChoix={setOnglet} options={ONGLETS} />
          </div>
          <div className="ed-vue" hidden={onglet !== 'notes'}>
            <OngletNotes donnees={donnees} />
          </div>
          <div className="ed-vue" hidden={onglet !== 'edt'}>
            <OngletEdt donnees={donnees} />
          </div>
          <div className="ed-vue" hidden={onglet !== 'vie'}>
            <OngletVieScolaire evenements={donnees.vieScolaire} />
          </div>
        </>
        )
      )}
    </div>
  )
}
