import { useCallback, useEffect, useRef, useState } from 'react'
import { compteEnregistre, type EtatCopies, type EtatEnvoi, type EtatNextcloud } from '../../../../shared/nextcloud'
import { fermerPdf, useLecteur } from '../pdf/magasin'

/** Valeur suivie depuis le principal, gardée hors des composants : revenir sur la page l'affiche tout de suite. */
interface Source<T> {
  valeur: T | null
  lire(): Promise<T | null>
  abonner(rappel: (v: T) => void): () => void
}

const api = (): typeof window.cartable.nextcloud => window.cartable.nextcloud
const ETAT: Source<EtatNextcloud> = { valeur: null, lire: () => api().etat(), abonner: (r) => api().surEtat(r) }
const COPIES: Source<EtatCopies> = { valeur: null, lire: () => api().copies(), abonner: (r) => api().surCopies(r) }
const ENVOIS: Source<EtatEnvoi[]> = { valeur: null, lire: () => api().envois(), abonner: (r) => api().surEnvois(r) }
const AUCUN_ENVOI: EtatEnvoi[] = []

function useSource<T>(source: Source<T>): T | null {
  const [valeur, setValeur] = useState<T | null>(source.valeur)
  useEffect(() => {
    let vivant = true
    let recu = false
    const recevoir = (v: T): void => {
      source.valeur = v
      if (vivant) setValeur(v)
    }
    const fin = source.abonner((v) => {
      recu = true
      recevoir(v)
    })
    void source.lire().then((v) => {
      // Une diffusion arrivée entre-temps est plus récente que cette réponse.
      if (v !== null && !recu) recevoir(v)
    })
    return () => {
      vivant = false
      fin()
    }
  }, [source])
  return valeur
}

export const useEtatNextcloud = (): EtatNextcloud | null => useSource(ETAT)
export const useCopies = (): EtatCopies | null => useSource(COPIES)
export const useEnvois = (): EtatEnvoi[] => useSource(ENVOIS) ?? AUCUN_ENVOI

/** Nextcloud déconnecté : un PDF du Cloud encore ouvert dans la page Cours se ferme. */
export function useFermetureCloud(): void {
  const etat = useEtatNextcloud()
  const { pdf } = useLecteur('classroom')
  useEffect(() => {
    if (etat && !compteEnregistre(etat.phase) && pdf?.cle.startsWith('nextcloud:')) fermerPdf('classroom')
  }, [etat, pdf])
}

/** Seule la dernière demande compte (changements de dossier rapprochés), et plus aucune après le départ de la page. */
export function useDerniere(): <T>(promesse: Promise<T>, suite: (v: T) => void) => void {
  const numero = useRef(0)
  useEffect(
    () => () => {
      numero.current++
    },
    []
  )
  return useCallback((promesse, suite) => {
    const n = ++numero.current
    void promesse.then((v) => {
      if (n === numero.current) suite(v)
    })
  }, [])
}
