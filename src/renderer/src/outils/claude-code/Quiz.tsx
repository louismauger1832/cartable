import { useState } from 'react'
import { Check, X } from 'lucide-react'
import { enLigne } from './Markdown'

/** Une question du bloc ```quiz que Claude écrit pour un PDF entier. */
export interface QuestionQuiz {
  question: string
  choix: string[]
  bonne: number
  explication: string
}

/** JSON du bloc → questions valides ; null tant que le bloc est incomplet (réponse en cours) ou mal formé. */
export function lireQuiz(texte: string): QuestionQuiz[] | null {
  let brut: unknown
  try {
    brut = JSON.parse(texte)
  } catch {
    return null
  }
  if (!Array.isArray(brut)) return null
  const sortie: QuestionQuiz[] = []
  for (const q of brut) {
    const o = q as Partial<QuestionQuiz> | null
    if (!o || typeof o.question !== 'string' || !Array.isArray(o.choix) || o.choix.length < 2) continue
    const choix = o.choix.filter((c): c is string => typeof c === 'string')
    const bonne = typeof o.bonne === 'number' && o.bonne >= 0 && o.bonne < choix.length ? Math.floor(o.bonne) : -1
    if (bonne < 0) continue
    sortie.push({ question: o.question, choix, bonne, explication: typeof o.explication === 'string' ? o.explication : '' })
  }
  return sortie.length ? sortie : null
}

/**
 * Quiz cliquable : réponses cachées jusqu'au clic, explication affichée ensuite, score en bas. À l'impression (export
 * PDF), toutes les bonnes réponses et explications sont montrées (feuille d'impression de claude.css).
 */
export function Quiz({ source }: { source: string }): React.JSX.Element {
  const questions = lireQuiz(source)
  const [reponses, setReponses] = useState<Record<number, number>>({})
  if (!questions) return <div className="cl-quiz-attente">Quiz en préparation…</div>
  const faites = Object.keys(reponses).length
  const justes = questions.filter((q, i) => reponses[i] === q.bonne).length
  return (
    <div className="cl-quiz">
      {questions.map((q, i) => {
        const choisi = reponses[i]
        const repondu = choisi !== undefined
        return (
          <div key={i} className={`cl-quiz-question${repondu ? ' repondu' : ''}`}>
            <div className="cl-quiz-enonce">
              <span className="cl-quiz-numero">{i + 1}</span>
              <span>{enLigne(q.question, `q${i}`)}</span>
            </div>
            <div className="cl-quiz-choix">
              {q.choix.map((c, j) => {
                const etat = repondu ? (j === q.bonne ? ' bonne' : j === choisi ? ' fausse' : '') : ''
                return (
                  <button
                    key={j}
                    type="button"
                    className={`cl-quiz-reponse${etat}${j === q.bonne ? ' est-bonne' : ''}`}
                    disabled={repondu}
                    onClick={() => setReponses((r) => ({ ...r, [i]: j }))}
                  >
                    <span className="cl-quiz-lettre">{String.fromCharCode(65 + j)}</span>
                    <span>{enLigne(c, `q${i}c${j}`)}</span>
                    {repondu && j === q.bonne && <Check size={14} strokeWidth={2.2} className="cl-quiz-signe" />}
                    {repondu && j === choisi && j !== q.bonne && <X size={14} strokeWidth={2.2} className="cl-quiz-signe" />}
                  </button>
                )
              })}
            </div>
            {q.explication && <div className="cl-quiz-explication">{enLigne(q.explication, `q${i}e`)}</div>}
          </div>
        )
      })}
      <div className="cl-quiz-score">
        {faites === questions.length ? `Score : ${justes} / ${questions.length}` : `${faites} / ${questions.length} questions répondues`}
        {faites > 0 && (
          <button type="button" className="cl-quiz-recommencer" onClick={() => setReponses({})}>
            Recommencer
          </button>
        )}
      </div>
    </div>
  )
}
