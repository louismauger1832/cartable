import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { motion } from 'motion/react'
import { Check, Copy } from 'lucide-react'

/** Ressort des indicateurs qui glissent (même réglage que l'onglet actif de la barre latérale). */
export const RESSORT_INDICATEUR = { type: 'spring', stiffness: 500, damping: 38 } as const

/** Copie dans le presse-papiers ; `copie` reste vrai 1,2 s pour le retour visuel (un seul setState par clic). */
export function useCopie(): [boolean, (texte: string) => void] {
  const [copie, setCopie] = useState(false)
  const minuterie = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(minuterie.current), [])
  const lancer = useCallback((texte: string) => {
    void navigator.clipboard
      .writeText(texte)
      .then(() => {
        setCopie(true)
        window.clearTimeout(minuterie.current)
        minuterie.current = window.setTimeout(() => setCopie(false), 1200)
      })
      .catch(() => undefined)
  }, [])
  return [copie, lancer]
}

/** Petit bouton « copier » (icône), qui passe à une coche une fois la copie faite. */
export function BoutonCopier({ texte, titre = 'Copier' }: { texte: string; titre?: string }): React.JSX.Element {
  const [copie, copier] = useCopie()
  return (
    <button
      type="button"
      className={`calc-copier${copie ? ' copie' : ''}`}
      title={copie ? 'Copié' : titre}
      aria-label={titre}
      onClick={(e) => {
        e.stopPropagation()
        copier(texte)
      }}
    >
      <Copy className="calc-copier-icone" size={14} strokeWidth={1.8} />
      <Check className="calc-copier-coche" size={14} strokeWidth={2.2} />
    </button>
  )
}

/** Valeur cliquable : un clic la copie (`texte`, ou le contenu affiché s'il est une chaîne). */
export function Copiable({ texte, children, className = '' }: { texte: string; children?: ReactNode; className?: string }): React.JSX.Element {
  const [copie, copier] = useCopie()
  return (
    <button type="button" className={`calc-copiable${copie ? ' copie' : ''} ${className}`} title={copie ? 'Copié' : 'Cliquer pour copier'} onClick={() => copier(texte)}>
      {children ?? texte}
      <Check className="calc-copiable-coche" size={12} strokeWidth={2.4} aria-hidden />
    </button>
  )
}

export interface OptionSegment<T extends string> {
  id: T
  libelle: ReactNode
  titre?: string
  desactive?: boolean
}

/** Choix segmenté : le fond de l'option active glisse (layoutId, en transform). */
export function Segmente<T extends string>({
  options,
  valeur,
  surChoix,
  groupe,
  className = ''
}: {
  options: ReadonlyArray<OptionSegment<T>>
  valeur: T
  surChoix: (v: T) => void
  /** Identifiant unique du groupe (pour l'indicateur). */
  groupe: string
  className?: string
}): React.JSX.Element {
  return (
    <div className={`calc-seg ${className}`} role="tablist">
      {options.map((o) => {
        const actif = o.id === valeur
        return (
          <button
            key={o.id}
            type="button"
            role="tab"
            aria-selected={actif}
            className={`calc-seg-option${actif ? ' actif' : ''}`}
            title={o.titre}
            disabled={o.desactive}
            onClick={() => surChoix(o.id)}
          >
            {actif && <motion.span layoutId={`calc-seg-${groupe}`} className="calc-seg-fond" transition={RESSORT_INDICATEUR} />}
            <span className="calc-seg-texte">{o.libelle}</span>
          </button>
        )
      })}
    </div>
  )
}
