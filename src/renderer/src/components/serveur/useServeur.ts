import { useEffect, useState } from 'react'
import { INSTANTANE_VIDE, type InstantaneServeur } from '../../../../shared/serveur'

/** État de l'encart serveur, poussé par le processus principal à chaque changement (jamais par image). */
export function useServeur(): InstantaneServeur {
  const [instantane, setInstantane] = useState<InstantaneServeur>({ ...INSTANTANE_VIDE, etat: 'attente' })
  useEffect(() => {
    let vivant = true
    void window.cartable.serveur.instantane().then((i) => {
      if (vivant && i) setInstantane(i)
    })
    const desabonner = window.cartable.serveur.surChangement(setInstantane)
    return () => {
      vivant = false
      desabonner()
    }
  }, [])
  return instantane
}
