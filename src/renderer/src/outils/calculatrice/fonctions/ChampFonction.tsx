import { Trash2, X } from 'lucide-react'
import { Tex } from './Tex'

/** Résultat de la lecture d'une saisie, vu par l'interface. */
export type LectureVue = { etat: 'vide' } | { etat: 'ok'; tex: string } | { etat: 'erreur'; message: string; position?: number }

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

/**
 * Une ligne de saisie : pastille de couleur (clic = choisir la fonction étudiée), « f(x) = », champ texte,
 * aperçu KaTeX dessous ou erreur avec la position.
 */
export function ChampFonction({
  nom,
  couleur,
  valeur,
  lecture,
  choisie,
  surSaisie,
  surChoix,
  surSuppression,
  placeholder,
  focusAuMontage = false
}: {
  nom: string
  couleur: string
  valeur: string
  lecture: LectureVue
  choisie: boolean
  surSaisie: (texte: string) => void
  surChoix: () => void
  /** Absent : la fonction ne peut pas être supprimée (dernière restante). */
  surSuppression?: () => void
  placeholder: string
  /** Fonction tout juste ajoutée : le curseur va dans son champ. */
  focusAuMontage?: boolean
}): React.JSX.Element {
  const style = { ['--fx-couleur' as string]: couleur } as React.CSSProperties
  return (
    <div className={`fx-champ${choisie ? ' choisie' : ''}${lecture.etat === 'erreur' ? ' invalide' : ''}`} style={style}>
      <div className="fx-champ-ligne">
        <button
          type="button"
          className="fx-pastille"
          onClick={surChoix}
          disabled={lecture.etat !== 'ok'}
          aria-pressed={choisie}
          title={lecture.etat === 'ok' ? `Étudier ${nom}` : `Saisis ${nom} pour l’étudier`}
        >
          <span className="fx-pastille-nom">{nom}</span>
        </button>
        <span className="fx-champ-egal">
          {nom}(x) =
        </span>
        <input
          className="ip-saisie fx-champ-saisie"
          spellCheck={false}
          autoComplete="off"
          value={valeur}
          placeholder={placeholder}
          aria-label={`Expression de ${nom}(x)`}
          aria-invalid={lecture.etat === 'erreur'}
          onChange={(e) => surSaisie(e.target.value)}
          onFocus={() => lecture.etat === 'ok' && surChoix()}
          autoFocus={focusAuMontage}
          data-nom={nom}
        />
        {/* Place toujours réservée : le champ ne change pas de largeur quand le bouton apparaît. */}
        <span className={`fx-champ-actions${surSuppression ? ' supprimable' : ''}`}>
          {valeur !== '' && (
            <button type="button" className="calc-bouton-icone petit" onClick={() => surSaisie('')} title={`Effacer ${nom}`} aria-label={`Effacer ${nom}`}>
              <X size={14} strokeWidth={1.9} />
            </button>
          )}
          {surSuppression && (
            <button type="button" className="calc-bouton-icone petit fx-supprimer" onClick={surSuppression} title={`Supprimer ${nom}`} aria-label={`Supprimer la fonction ${nom}`}>
              <Trash2 size={14} strokeWidth={1.8} />
            </button>
          )}
        </span>
      </div>
      <div className="fx-champ-apercu">
        {lecture.etat === 'ok' && <Tex tex={`${nom}(x) = ${lecture.tex}`} />}
        {/* Région annoncée toujours présente (une région insérée avec son texte n'est pas lue de façon fiable). */}
        <div className="fx-champ-annonce" aria-live="polite">
          {lecture.etat === 'erreur' && (
            <p className="fx-note erreur">
              <span>
                {lecture.message}
                {lecture.position !== undefined && (
                  <>
                    {' '}
                    <SaisieSoulignee texte={valeur} position={lecture.position} />
                  </>
                )}
              </span>
            </p>
          )}
        </div>
      </div>
    </div>
  )
}
