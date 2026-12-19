import { createContext, useContext, useEffect, useState } from 'react'
import { ExternalLink, KeyRound, LoaderCircle, Sparkles } from 'lucide-react'
import type { EtatWolfram, ReponseWolfram } from '../../../../../shared/wolfram'
import { CodeErreur } from '../../../components/CodeErreur'

/** `null` : état pas encore connu (ou API absente). */
const ContexteWolfram = createContext<EtatWolfram | null>(null)

/** Fournit l'état Wolfram (clé enregistrée ou non) à tous les boutons, suivi en direct. */
export function FournisseurWolfram({ children }: { children: React.ReactNode }): React.JSX.Element {
  const [etat, setEtat] = useState<EtatWolfram | null>(null)
  useEffect(() => {
    const api = window.cartable?.wolfram
    if (!api) return
    let vivant = true
    api
      .etat()
      .then((e) => vivant && setEtat(e))
      .catch(() => undefined)
    let arreter: (() => void) | undefined
    try {
      arreter = api.surChangement((e) => setEtat(e))
    } catch {
      arreter = undefined
    }
    return () => {
      vivant = false
      arreter?.()
    }
  }, [])
  return <ContexteWolfram.Provider value={etat}>{children}</ContexteWolfram.Provider>
}

/** Réponses déjà reçues pendant la session : une même question ne consomme pas deux fois le quota. */
const cache = new Map<string, ReponseWolfram>()

type Etape = { type: 'repos' } | { type: 'attente' } | { type: 'sans-cle' } | { type: 'reponse'; r: ReponseWolfram }

const lienSur = (lien: string): string | null => (/^https:\/\//i.test(lien) ? lien : null)

/**
 * « Demander à Wolfram|Alpha » : affiché seulement pour ce que le moteur n'a pas su établir (`Echec`, intégrale
 * refusée). La question part du processus principal ; la réponse revient en pods (titre, texte, image data:).
 */
export function BoutonWolfram({ question }: { question: string }): React.JSX.Element {
  const etat = useContext(ContexteWolfram)
  const [etape, setEtape] = useState<Etape>(() => {
    const deja = cache.get(question)
    return deja ? { type: 'reponse', r: deja } : { type: 'repos' }
  })

  // Nouvelle question (autre fonction) : on repart de zéro, ou de la réponse déjà connue.
  const [questionVue, setQuestionVue] = useState(question)
  if (questionVue !== question) {
    setQuestionVue(question)
    const deja = cache.get(question)
    setEtape(deja ? { type: 'reponse', r: deja } : { type: 'repos' })
  }

  const demander = async (): Promise<void> => {
    const api = window.cartable?.wolfram
    if (!api) {
      setEtape({ type: 'reponse', r: { ok: false, erreur: 'Wolfram|Alpha n’est pas disponible dans cette fenêtre.', lien: '' } })
      return
    }
    setEtape({ type: 'attente' })
    try {
      const e = etat ?? (await api.etat())
      if (!e.configure) {
        setEtape({ type: 'sans-cle' })
        return
      }
      const r = await api.demander(question)
      if (r.ok) cache.set(question, r)
      setEtape({ type: 'reponse', r })
    } catch (err) {
      const detail = err instanceof Error && err.message ? ` (${err.message})` : ''
      setEtape({ type: 'reponse', r: { ok: false, erreur: `Wolfram|Alpha n’a pas pu répondre${detail}.`, lien: '' } })
    }
  }

  return (
    <div className="fx-wolfram">
      {(etape.type === 'repos' || etape.type === 'sans-cle' || (etape.type === 'reponse' && !etape.r.ok)) && (
        <button type="button" className="fx-bouton fx-bouton-wolfram" onClick={() => void demander()} title={`Question envoyée : ${question}`}>
          <Sparkles size={14} strokeWidth={1.9} />
          {etape.type === 'repos' ? 'Demander à Wolfram|Alpha' : 'Redemander à Wolfram|Alpha'}
        </button>
      )}
      {etape.type === 'attente' && (
        <p className="fx-wolfram-attente">
          <LoaderCircle className="fx-tourne" size={14} strokeWidth={2} />
          Wolfram|Alpha cherche…
        </p>
      )}
      {etape.type === 'sans-cle' && (
        <p className="fx-note">
          <KeyRound size={14} strokeWidth={1.9} />
          Ajoute ta clé Wolfram dans Paramètres → Connecteurs
        </p>
      )}
      {etape.type === 'reponse' && <ReponsePods r={etape.r} />}
    </div>
  )
}

function ReponsePods({ r }: { r: ReponseWolfram }): React.JSX.Element {
  const lien = lienSur(r.lien)
  return (
    <div className="fx-pods">
      {!r.ok ? (
        <p className="fx-note erreur">
          {/* Code stable de l'échec (CAR-4xx, J5c), cliquable pour lire sa signification ; absent : rien. */}
          <span>{r.erreur}</span>
          <CodeErreur code={r.code} />
        </p>
      ) : r.pods.length === 0 ? (
        <p className="fx-note">Wolfram|Alpha n’a rien renvoyé d’utile.</p>
      ) : (
        r.pods.map((p, i) => (
          <article className="fx-pod" key={i}>
            {p.titre && <h4 className="fx-pod-titre">{p.titre}</h4>}
            {p.texte && <p className="fx-pod-texte">{p.texte}</p>}
            {p.image && /^data:image\//i.test(p.image) && <img className="fx-pod-image" src={p.image} alt={p.texte || p.titre} draggable={false} />}
          </article>
        ))
      )}
      {lien && (
        <a className="fx-pod-lien" href={lien} target="_blank" rel="noreferrer">
          Voir sur Wolfram|Alpha <ExternalLink size={12} strokeWidth={1.9} />
        </a>
      )}
    </div>
  )
}
