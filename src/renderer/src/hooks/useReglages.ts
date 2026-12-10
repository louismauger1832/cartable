import { useEffect, useState } from 'react'
import { REGLAGES_DEFAUT, type Reglages } from '../../../shared/types'

/** Réglages persistés par le principal, synchronisés entre toutes les fenêtres. */
export function useReglages(): [Reglages, (partiel: Partial<Reglages>) => void] {
  const [reglages, setReglages] = useState<Reglages>(REGLAGES_DEFAUT)

  useEffect(() => {
    let actif = true
    void window.cartable.reglages.lire().then((r) => {
      if (actif && r) setReglages(r)
    })
    const desabonner = window.cartable.reglages.surChangement(setReglages)
    return () => {
      actif = false
      desabonner()
    }
  }, [])

  const ecrire = (partiel: Partial<Reglages>): void => {
    setReglages((r) => ({ ...r, ...partiel }))
    void window.cartable.reglages.ecrire(partiel)
  }

  return [reglages, ecrire]
}
