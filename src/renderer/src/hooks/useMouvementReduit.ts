import { useEffect, useState } from 'react'

const REQUETE = '(prefers-reduced-motion: reduce)'

/** Vrai si Windows demande de réduire les animations. */
export function useMouvementReduit(): boolean {
  const [reduit, setReduit] = useState(() => window.matchMedia(REQUETE).matches)
  useEffect(() => {
    const mq = window.matchMedia(REQUETE)
    const maj = (): void => setReduit(mq.matches)
    mq.addEventListener('change', maj)
    return () => mq.removeEventListener('change', maj)
  }, [])
  return reduit
}
