import { useEffect, useRef } from 'react'

/**
 * Compteur de fréquence (outil de développement, visible seulement avec CARTABLE_FPS=1) :
 * images/s mesurées par requestAnimationFrame et durée de la plus longue image, sur des fenêtres de 500 ms.
 * Écrit directement le texte dans le DOM deux fois par seconde : aucun re-rendu React.
 */
export function CompteurFps(): React.JSX.Element {
  const texte = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let image = 0
    let debut = 0
    let precedent = 0
    let nombre = 0
    let plusLongue = 0
    const boucle = (t: number): void => {
      if (!debut) debut = t
      if (precedent) {
        plusLongue = Math.max(plusLongue, t - precedent)
        nombre++
      }
      precedent = t
      const ecoule = t - debut
      if (ecoule >= 500 && texte.current) {
        const fps = (nombre * 1000) / ecoule
        texte.current.textContent = `${Math.round(fps)} i/s · max ${plusLongue.toFixed(1).replace('.', ',')} ms`
        debut = t
        nombre = 0
        plusLongue = 0
      }
      image = requestAnimationFrame(boucle)
    }
    image = requestAnimationFrame(boucle)
    return () => cancelAnimationFrame(image)
  }, [])

  return (
    <div className="compteur-fps" ref={texte} aria-hidden>
      … i/s
    </div>
  )
}
