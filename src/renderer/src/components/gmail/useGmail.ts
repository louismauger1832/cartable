import { useEffect, useState } from 'react'
import type { ArbreGmail, EtatGmail, ListeFils } from '../../../../shared/gmail'

/** État du module Gmail (connexion, dernier rafraîchissement, erreur), poussé par le principal. */
export function useEtatGmail(): EtatGmail | null {
  const [etat, setEtat] = useState<EtatGmail | null>(null)
  useEffect(() => {
    let actif = true
    void window.cartable.gmail.etat().then((e) => {
      if (actif && e) setEtat(e)
    })
    const desabonner = window.cartable.gmail.surEtat(setEtat)
    return () => {
      actif = false
      desabonner()
    }
  }, [])
  return etat
}

export function useArbreGmail(): ArbreGmail | null {
  const [arbre, setArbre] = useState<ArbreGmail | null>(null)
  useEffect(() => {
    let actif = true
    void window.cartable.gmail.dossiers().then((a) => {
      if (actif && a) setArbre(a)
    })
    const desabonner = window.cartable.gmail.surDossiers(setArbre)
    return () => {
      actif = false
      desabonner()
    }
  }, [])
  return arbre
}

/** Fils d'un dossier : le cache tout de suite, puis la version fraîche quand le principal l'a chargée. */
export function useFils(dossierId: string): ListeFils | null {
  const [liste, setListe] = useState<ListeFils | null>(null)
  useEffect(() => {
    let actif = true
    setListe(null)
    void window.cartable.gmail.fils(dossierId).then((l) => {
      // Une version fraîche a pu arriver avant la réponse : on garde la plus récente.
      if (actif && l) setListe((avant) => (avant && avant.dossierId === dossierId && (avant.majA ?? 0) > (l.majA ?? 0) ? avant : l))
    })
    const desabonner = window.cartable.gmail.surFils((l) => {
      if (actif && l.dossierId === dossierId) setListe(l)
    })
    return () => {
      actif = false
      desabonner()
    }
  }, [dossierId])
  return liste
}

/**
 * Fils non lus de la boîte de réception (null = inconnu : pas connecté ou pas encore chargé).
 * Pastille de l'onglet Gmail de la barre latérale (remplace celui de components/pdf/useGoogle.ts).
 */
export function useNonLusGmail(): number | null {
  const [n, setN] = useState<number | null>(null)
  useEffect(() => {
    let actif = true
    void window.cartable.gmail.nonLus().then((v) => {
      if (actif) setN(v)
    })
    const desabonner = window.cartable.gmail.surNonLus(setN)
    return () => {
      actif = false
      desabonner()
    }
  }, [])
  return n
}
