import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ClipboardPen, LoaderCircle, PencilLine, Trash2 } from 'lucide-react'
import {
  INTITULE_MAX,
  MATIERE_MAX,
  validerSaisie,
  type ErreursSaisie,
  type Evaluation,
  type ResultatAgenda
} from '../../../../shared/agenda'
import { codeGoogle } from '../../../../shared/codes'
import { EclatCarte } from '../EclatCarte'
import { Message } from './Commun'

const AUTRE = '__autre__'

interface Props {
  matieres: string[]
  aujourdhui: string
  /** Évaluation en cours de modification (null : nouvelle évaluation). */
  enEdition: Evaluation | null
  surFinEdition: () => void
}

type Retour = { ok: boolean; titre: string; detail?: string; code?: string } | null

/**
 * Boîte « Nouvelle évaluation » : matière (classes Classroom + « Autre… »), date, intitulé ; Entrée pour valider.
 * En modification : Enregistrer, Annuler (Échap), Supprimer (deux clics). Validée ici pour le retour immédiat, puis
 * de nouveau par le principal.
 */
export function BoiteEvaluation({ matieres, aujourdhui, enEdition, surFinEdition }: Props): React.JSX.Element {
  const [choix, setChoix] = useState('')
  const [autre, setAutre] = useState('')
  const [date, setDate] = useState('')
  const [intitule, setIntitule] = useState('')
  const [erreurs, setErreurs] = useState<ErreursSaisie>({})
  const [retour, setRetour] = useState<Retour>(null)
  const [occupe, setOccupe] = useState<'enregistrer' | 'supprimer' | null>(null)
  const [confirmer, setConfirmer] = useState(false)
  const refIntitule = useRef<HTMLInputElement>(null)
  const api = window.cartable.agenda

  // Remplit la boîte quand on choisit une évaluation à modifier.
  useEffect(() => {
    setErreurs({})
    setRetour(null)
    setConfirmer(false)
    if (!enEdition) return
    const connue = matieres.includes(enEdition.matiere)
    setChoix(connue ? enEdition.matiere : AUTRE)
    setAutre(connue ? '' : enEdition.matiere)
    setDate(enEdition.date)
    setIntitule(enEdition.intitule)
    refIntitule.current?.focus()
  }, [enEdition?.id]) // volontaire : seulement quand on change d'évaluation

  // Sans liste Classroom, la saisie libre est directement proposée.
  const choixEffectif = choix || (matieres.length === 0 ? AUTRE : '')
  const matiere = choixEffectif === AUTRE ? autre : choixEffectif

  const vider = (): void => {
    setIntitule('')
    setErreurs({})
    setConfirmer(false)
  }

  const appliquer = (r: ResultatAgenda | null, succes: string): boolean => {
    if (!r) return false
    if (r.champs) setErreurs(r.champs)
    if (r.erreur) setRetour({ ok: false, titre: r.erreur.titre, detail: r.erreur.detail, code: codeGoogle(r.erreur.code) })
    else if (r.ok) setRetour({ ok: true, titre: succes, detail: r.info })
    return r.ok
  }

  const enregistrer = async (): Promise<void> => {
    if (occupe) return
    const v = validerSaisie({ matiere, date, intitule }, aujourdhui)
    if (!v.ok) {
      setErreurs(v.erreurs)
      setRetour(null)
      return
    }
    setErreurs({})
    setRetour(null)
    setOccupe('enregistrer')
    try {
      if (enEdition) {
        if (appliquer(await api.modifier(enEdition.id, v.saisie), 'Évaluation modifiée dans Google Agenda')) {
          vider()
          surFinEdition()
        }
      } else if (appliquer(await api.ajouter(v.saisie), 'Ajoutée à Google Agenda')) {
        // Matière et date gardées : pratique pour en saisir plusieurs à la suite.
        setIntitule('')
        refIntitule.current?.focus()
      }
    } finally {
      setOccupe(null)
    }
  }

  const supprimer = async (): Promise<void> => {
    if (!enEdition || occupe) return
    if (!confirmer) {
      setConfirmer(true)
      return
    }
    setOccupe('supprimer')
    try {
      if (appliquer(await api.supprimer(enEdition.id), 'Évaluation supprimée')) {
        vider()
        surFinEdition()
      }
    } finally {
      setOccupe(null)
      setConfirmer(false)
    }
  }

  const annuler = (): void => {
    vider()
    setRetour(null)
    surFinEdition()
  }

  return (
    <section className="carte ag-carte">
      <EclatCarte />
      <h2 className="ag-carte-titre">
        {enEdition ? <PencilLine size={18} /> : <ClipboardPen size={18} />}
        {enEdition ? 'Modifier l’évaluation' : 'Nouvelle évaluation'}
      </h2>
      <form
        className="ag-formulaire"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          void enregistrer()
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && enEdition) {
            e.preventDefault()
            annuler()
          }
        }}
      >
        <label className="ag-champ">
          <span className="ag-libelle">Matière</span>
          <select
            className={`ag-saisie${erreurs.matiere && choixEffectif !== AUTRE ? ' invalide' : ''}`}
            value={choixEffectif}
            onChange={(e) => {
              setChoix(e.target.value)
              setErreurs((x) => ({ ...x, matiere: undefined }))
            }}
          >
            <option value="" disabled>
              Choisis la matière…
            </option>
            {matieres.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
            <option value={AUTRE}>Autre…</option>
          </select>
        </label>
        {choixEffectif === AUTRE && (
          <input
            className={`ag-saisie${erreurs.matiere ? ' invalide' : ''}`}
            type="text"
            aria-label="Autre matière"
            placeholder="Nom de la matière"
            maxLength={MATIERE_MAX}
            spellCheck={false}
            autoComplete="off"
            value={autre}
            onChange={(e) => {
              setAutre(e.target.value)
              setErreurs((x) => ({ ...x, matiere: undefined }))
            }}
          />
        )}
        {erreurs.matiere && <span className="ag-erreur-champ">{erreurs.matiere}</span>}

        <label className="ag-champ">
          <span className="ag-libelle">Date</span>
          <input
            className={`ag-saisie${erreurs.date ? ' invalide' : ''}`}
            type="date"
            value={date}
            onChange={(e) => {
              setDate(e.target.value)
              setErreurs((x) => ({ ...x, date: undefined }))
            }}
          />
          {erreurs.date && <span className="ag-erreur-champ">{erreurs.date}</span>}
        </label>

        <label className="ag-champ">
          <span className="ag-libelle">Intitulé</span>
          <input
            ref={refIntitule}
            className={`ag-saisie${erreurs.intitule ? ' invalide' : ''}`}
            type="text"
            placeholder="Contrôle chapitre 4, oral, DS…"
            maxLength={INTITULE_MAX}
            autoComplete="off"
            value={intitule}
            onChange={(e) => {
              setIntitule(e.target.value)
              setErreurs((x) => ({ ...x, intitule: undefined }))
            }}
          />
          {erreurs.intitule && <span className="ag-erreur-champ">{erreurs.intitule}</span>}
        </label>

        <div className="ag-actions">
          <button type="submit" className="bouton principal" disabled={occupe !== null}>
            {occupe === 'enregistrer' && <LoaderCircle size={15} className="ag-tourne" />}
            {enEdition ? 'Enregistrer' : 'Ajouter'}
          </button>
          {enEdition ? (
            <>
              <button type="button" className="bouton" onClick={annuler} disabled={occupe !== null}>
                Annuler
              </button>
              <span className="ag-espace" />
              <button
                type="button"
                className={`bouton ag-danger${confirmer ? ' confirmer' : ''}`}
                onClick={() => void supprimer()}
                onBlur={() => setConfirmer(false)}
                disabled={occupe !== null}
              >
                {occupe === 'supprimer' ? <LoaderCircle size={15} className="ag-tourne" /> : <Trash2 size={15} />}
                {confirmer ? 'Confirmer' : 'Supprimer'}
              </button>
            </>
          ) : (
            <span className="ag-indice">ou Entrée</span>
          )}
        </div>

        <AnimatePresence initial={false}>
          {retour && (
            <motion.div
              key={retour.titre}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            >
              <Message {...retour} />
            </motion.div>
          )}
        </AnimatePresence>
      </form>
    </section>
  )
}
