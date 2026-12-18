import { memo, useMemo } from 'react'
import katex from 'katex'

/**
 * Formule LaTeX rendue par KaTeX (polices embarquées, aucun réseau). `throwOnError: false` : une formule fautive
 * s'affiche en rouge au lieu de casser l'interface. Rendu mémorisé : recalculé seulement si le LaTeX change.
 */
export const Tex = memo(function Tex({ tex, bloc = false, className = '' }: { tex: string; bloc?: boolean; className?: string }): React.JSX.Element {
  const html = useMemo(() => {
    try {
      return katex.renderToString(tex, { throwOnError: false, displayMode: bloc, strict: 'ignore', trust: false, output: 'htmlAndMathml' })
    } catch {
      return null
    }
  }, [tex, bloc])
  if (html === null) return <code className={`fx-tex-brut ${className}`}>{tex}</code>
  return <span className={`fx-tex ${className}`} dangerouslySetInnerHTML={{ __html: html }} />
})
