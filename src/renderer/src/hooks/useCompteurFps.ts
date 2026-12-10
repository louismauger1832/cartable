import { useEffect, useState } from 'react'

/** Vrai si le compteur de fréquence de dev doit s'afficher (CARTABLE_FPS=1 au lancement). */
export function useCompteurFps(): boolean {
  const [actif, setActif] = useState(false)
  useEffect(() => {
    void window.cartable.app.infos().then((i) => setActif(Boolean(i?.compteurFps)))
  }, [])
  return actif
}
