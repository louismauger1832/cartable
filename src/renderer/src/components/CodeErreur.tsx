import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { bulleCode, ficheCode } from '../../../shared/codes'
import './codeErreur.css'

/**
 * Code d'état ou d'erreur (`CAR-112`, ou `SRV-…` venu du relais, tel quel), commun à toutes les pastilles et à tous les
 * messages d'état de Cartable (J5c). Survol : info-bulle native avec la signification. Clic : petite bulle (titre,
 * explication, quoi faire), refermée par un clic ailleurs, Échap, un défilement ou un redimensionnement. Simple info :
 * pas de page d'erreurs. Position calculée une fois à l'ouverture (aucun setState par image ni par mouvement).
 *
 * `interactif={false}` : simple étiquette avec info-bulle, pour un code placé dans un autre bouton (encart serveur…).
 */
interface Props {
  code: string | null | undefined
  interactif?: boolean
  className?: string
}

type Position = { left: number; top?: number; bottom?: number }

const LARGEUR_BULLE = 300
const MARGE = 8

export function CodeErreur({ code, interactif = true, className }: Props): React.JSX.Element | null {
  const [position, setPosition] = useState<Position | null>(null)
  const bouton = useRef<HTMLButtonElement>(null)
  const bulle = useRef<HTMLDivElement>(null)
  const fermer = useCallback(() => setPosition(null), [])

  useEffect(() => {
    if (!position) return
    const dehors = (e: PointerEvent): void => {
      const cible = e.target as Node | null
      if (cible && (bulle.current?.contains(cible) || bouton.current?.contains(cible))) return
      fermer()
    }
    const clavier = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        fermer()
        bouton.current?.focus({ preventScroll: true })
      }
    }
    document.addEventListener('pointerdown', dehors, true)
    document.addEventListener('keydown', clavier)
    window.addEventListener('scroll', fermer, true)
    window.addEventListener('resize', fermer)
    return () => {
      document.removeEventListener('pointerdown', dehors, true)
      document.removeEventListener('keydown', clavier)
      window.removeEventListener('scroll', fermer, true)
      window.removeEventListener('resize', fermer)
    }
  }, [position, fermer])

  if (!code) return null
  const fiche = ficheCode(code)
  const gravite = fiche?.gravite ?? 'avertissement'
  const classe = `code-erreur ${gravite}${className ? ` ${className}` : ''}`

  if (!interactif || !fiche) {
    return (
      <span className={classe} title={bulleCode(code)}>
        {code}
      </span>
    )
  }

  const basculer = (e: React.MouseEvent): void => {
    // Le code vit souvent dans une tuile ou une carte cliquable : son clic ne doit rien déclencher d'autre.
    e.stopPropagation()
    if (position) return fermer()
    const r = bouton.current?.getBoundingClientRect()
    if (!r) return
    const left = Math.max(MARGE, Math.min(r.left, window.innerWidth - LARGEUR_BULLE - MARGE))
    const enBas = r.bottom + 190 < window.innerHeight
    setPosition(enBas ? { left, top: r.bottom + 6 } : { left, bottom: window.innerHeight - r.top + 6 })
  }

  return (
    <>
      <button
        ref={bouton}
        type="button"
        className={classe}
        title={position ? undefined : bulleCode(code)}
        aria-expanded={position !== null}
        aria-label={`Code ${code} : ${fiche.titre}. Afficher sa signification`}
        onClick={basculer}
      >
        {code}
      </button>
      {position &&
        createPortal(
          <div
            ref={bulle}
            className={`code-erreur-bulle ${gravite}`}
            role="dialog"
            aria-label={`Signification du code ${code}`}
            style={{ left: position.left, top: position.top, bottom: position.bottom }}
            // Portail : les événements remontent quand même l'arbre React (tuile, carte…) ; on les arrête ici.
            onClick={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div className="ce-entete">
              <span className={`code-erreur ${gravite}`}>{code}</span>
              <strong className="ce-titre">{fiche.titre}</strong>
            </div>
            <p className="ce-texte">{fiche.explication}</p>
            <p className="ce-texte ce-faire">
              <span className="ce-faire-cle">Quoi faire : </span>
              {fiche.quoiFaire}
            </p>
          </div>,
          document.body
        )}
    </>
  )
}
