import { X } from 'lucide-react'
import { Segmente } from '../communs'
import { Tex } from '../fonctions/Tex'
import { indice, lireRang, type Champ, type LectureVueSuite, type Mode, type Saisies } from './presentation'

const MODES = [
  { id: 'explicite', libelle: 'Explicite', titre: 'uₙ en fonction de n' },
  { id: 'recurrente', libelle: 'Récurrente', titre: 'uₙ₊₁ en fonction de uₙ (et de n)' }
] as const

/** Saisie avec le caractère fautif surligné (position du moteur, comptée à partir de 0). */
function SaisieSoulignee({ texte, position }: { texte: string; position: number }): React.JSX.Element {
  const p = Math.max(0, Math.min(texte.length, position))
  return (
    <code className="fx-saisie-fautive">
      {texte.slice(0, p)}
      <mark>{texte.slice(p, p + 1) || '\u00a0'}</mark>
      {texte.slice(p + 1)}
    </code>
  )
}

function Champ({
  libelle,
  valeur,
  invalide,
  placeholder,
  etiquette,
  etroit = false,
  surSaisie
}: {
  libelle: React.ReactNode
  valeur: string
  invalide: boolean
  placeholder: string
  etiquette: string
  etroit?: boolean
  surSaisie: (texte: string) => void
}): React.JSX.Element {
  return (
    <div className={`su-champ${etroit ? ' etroit' : ''}`}>
      <span className="su-champ-egal">{libelle}</span>
      <input
        className={`ip-saisie su-champ-saisie${invalide ? ' invalide' : ''}`}
        spellCheck={false}
        autoComplete="off"
        value={valeur}
        placeholder={placeholder}
        aria-label={etiquette}
        aria-invalid={invalide}
        onChange={(e) => surSaisie(e.target.value)}
      />
      {!etroit && valeur !== '' && (
        <button type="button" className="calc-bouton-icone petit" onClick={() => surSaisie('')} title="Effacer" aria-label={`Effacer : ${etiquette}`}>
          <X size={14} strokeWidth={1.9} />
        </button>
      )}
    </div>
  )
}

/**
 * Carte de saisie : Explicite / Récurrente, expression (uₙ = … ou uₙ₊₁ = …), premier terme et rang de départ n₀,
 * aperçu KaTeX ou erreur avec le caractère fautif surligné dans le champ concerné.
 */
export function ChampsSuite({
  mode,
  saisies,
  lecture,
  surMode,
  surSaisie
}: {
  mode: Mode
  saisies: Saisies
  lecture: LectureVueSuite
  surMode: (m: Mode) => void
  surSaisie: (champ: Champ, texte: string) => void
}): React.JSX.Element {
  const fautif = lecture.etat === 'erreur' ? lecture.champ : null
  const rang = lireRang(saisies.n0) ?? 0
  const valeurFautive = fautif ? saisies[fautif] : ''
  return (
    <>
      <div className="su-haut">
        <Segmente groupe="suites-type" valeur={mode} surChoix={surMode} options={MODES} />
        <span className="su-aide">
          {mode === 'explicite' ? 'Écris uₙ en fonction de n.' : 'Écris uₙ₊₁ en fonction de u (pour uₙ) et, si besoin, de n.'}
        </span>
      </div>

      <div className="su-champs">
        <Champ
          libelle={mode === 'explicite' ? 'uₙ =' : 'uₙ₊₁ ='}
          valeur={saisies.expression}
          invalide={fautif === 'expression'}
          placeholder={mode === 'explicite' ? 'ex. 3n + 2' : 'ex. 0,5u + 3'}
          etiquette={mode === 'explicite' ? 'Expression de uₙ' : 'Expression de uₙ₊₁'}
          surSaisie={(t) => surSaisie('expression', t)}
        />
        <div className="su-rangs">
          {mode === 'recurrente' && (
            <Champ
              libelle={`u${indice(rang)} =`}
              valeur={saisies.premier}
              invalide={fautif === 'premier'}
              placeholder="ex. 1"
              etiquette="Premier terme"
              surSaisie={(t) => surSaisie('premier', t)}
            />
          )}
          <Champ
            libelle="n₀ ="
            valeur={saisies.n0}
            invalide={fautif === 'n0'}
            placeholder="0"
            etiquette="Rang de départ n₀"
            etroit
            surSaisie={(t) => surSaisie('n0', t)}
          />
        </div>
      </div>

      <div className="fx-champ-apercu su-apercu">
        {lecture.etat === 'ok' && <Tex tex={lecture.tex} />}
        {/* Région annoncée toujours présente (une région insérée avec son texte n'est pas lue de façon fiable). */}
        <div className="fx-champ-annonce" aria-live="polite">
          {lecture.etat === 'erreur' && (
            <p className="fx-note erreur">
              <span>
                {lecture.message}
                {lecture.position !== undefined && fautif !== 'n0' && (
                  <>
                    {' '}
                    <SaisieSoulignee texte={valeurFautive} position={lecture.position} />
                  </>
                )}
              </span>
            </p>
          )}
        </div>
      </div>
    </>
  )
}
