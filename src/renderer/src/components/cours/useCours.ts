import { useEffect, useState } from 'react'
import type { DonneesCours, EtatCours } from '../../../../shared/cours'

/**
 * État et données de Cours, reçus du principal. Gardés en mémoire du module : revenir sur l'onglet affiche tout de
 * suite la dernière version, sans attendre l'IPC. À chaque ouverture de la page, une actualisation est demandée
 * (le principal ne fait rien si les données ont moins de 2 min).
 */
const memoire: { etat: EtatCours | null; donnees: DonneesCours | null } = { etat: null, donnees: null }

export function useCours(): { etat: EtatCours | null; donnees: DonneesCours | null } {
  const [etat, setEtat] = useState(memoire.etat)
  const [donnees, setDonnees] = useState(memoire.donnees)

  useEffect(() => {
    const api = window.cartable.cours
    let vivant = true
    let donneesRecues = false
    const recevoirEtat = (e: EtatCours): void => {
      memoire.etat = e
      if (vivant) setEtat(e)
    }
    const recevoirDonnees = (d: DonneesCours | null): void => {
      donneesRecues = true
      memoire.donnees = d
      if (vivant) setDonnees(d)
    }
    const fin1 = api.surEtat(recevoirEtat)
    const fin2 = api.surDonnees(recevoirDonnees)
    void api.etat().then((e) => e && recevoirEtat(e))
    void api.donnees().then((d) => {
      // Une diffusion arrivée entre-temps est plus récente que cette réponse.
      if (!donneesRecues) recevoirDonnees(d)
    })
    void api.actualiser(false)
    return () => {
      vivant = false
      fin1()
      fin2()
    }
  }, [])

  return { etat, donnees }
}

/** Heure courante, rafraîchie toutes les 30 s (états « en retard », « il y a … »). Aucun rendu par image. */
export function useMaintenant(): number {
  const [maintenant, setMaintenant] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setMaintenant(Date.now()), 30_000)
    return () => clearInterval(t)
  }, [])
  return maintenant
}
