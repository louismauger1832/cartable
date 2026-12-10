import { useEffect, useState } from 'react'
import { Copy, Minus, Square, X } from 'lucide-react'
import { Logo } from './Logo'

interface Props {
  /** Texte affiché après « Cartable » (page ou outil courant). */
  sousTitre?: string
  /** Fenêtre principale : bouton agrandir en plus. */
  agrandissable?: boolean
}

/** Barre de titre maison : zone de glisser + boutons réduire / agrandir / fermer. */
export function BarreTitre({ sousTitre, agrandissable = false }: Props): React.JSX.Element {
  const [agrandie, setAgrandie] = useState(false)

  useEffect(() => {
    if (!agrandissable) return
    void window.cartable.fenetre.estAgrandie().then(setAgrandie)
    return window.cartable.fenetre.surChangementAgrandie(setAgrandie)
  }, [agrandissable])

  return (
    // Le double-clic sur la zone de glisser (agrandir / restaurer) est géré par Windows lui-même.
    <header className="barre-titre">
      <div className="barre-titre-gauche">
        <Logo className="barre-titre-logo" />
        <span className="barre-titre-nom">Cartable</span>
        {sousTitre && (
          <>
            <span className="barre-titre-sep">/</span>
            <span className="barre-titre-page">{sousTitre}</span>
          </>
        )}
      </div>
      <div className="barre-titre-boutons">
        <button className="bouton-fenetre" title="Réduire" aria-label="Réduire" onClick={() => window.cartable.fenetre.reduire()}>
          <Minus size={16} strokeWidth={1.6} />
        </button>
        {agrandissable && (
          <button
            className="bouton-fenetre"
            title={agrandie ? 'Restaurer' : 'Agrandir'}
            aria-label={agrandie ? 'Restaurer' : 'Agrandir'}
            onClick={() => window.cartable.fenetre.basculerAgrandir()}
          >
            {agrandie ? <Copy size={13} strokeWidth={1.6} style={{ transform: 'scaleX(-1)' }} /> : <Square size={13} strokeWidth={1.6} />}
          </button>
        )}
        <button className="bouton-fenetre fermer" title="Fermer" aria-label="Fermer" onClick={() => window.cartable.fenetre.fermer()}>
          <X size={17} strokeWidth={1.6} />
        </button>
      </div>
    </header>
  )
}
