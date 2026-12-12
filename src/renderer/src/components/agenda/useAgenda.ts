import { useEffect, useState } from 'react'
import { aujourdhuiParis, type EtatAgenda } from '../../../../shared/agenda'

/**
 * État de l'onglet Agenda (cache du principal, puis mises à jour poussées). Au montage, demande un rafraîchissement
 * « doux » (rien si le cache a moins de 2 minutes). Aucun setState par image : seulement sur les messages du principal.
 */
export function useAgenda(): EtatAgenda | null {
  const [etat, setEtat] = useState<EtatAgenda | null>(null)
  useEffect(() => {
    let actif = true
    const api = window.cartable.agenda
    void api.etat().then((e) => {
      if (!actif || !e) return
      setEtat(e)
      if (e.connexion === 'connecte') void api.actualiser(false)
    })
    const desabonner = api.surChangement((e) => actif && setEtat(e))
    return () => {
      actif = false
      desabonner()
    }
  }, [])
  return etat
}

/**
 * Horloge lente (toutes les 30 s) : jour de Paris et instant courant, pour les « J-n », « mis à jour il y a … » et le
 * changement de jour à minuit. Un seul setState toutes les 30 s.
 */
export function useHorloge(): { maintenant: Date; aujourdhui: string } {
  const [maintenant, setMaintenant] = useState(() => new Date())
  useEffect(() => {
    const id = window.setInterval(() => setMaintenant(new Date()), 30_000)
    return () => window.clearInterval(id)
  }, [])
  return { maintenant, aujourdhui: aujourdhuiParis(maintenant) }
}
