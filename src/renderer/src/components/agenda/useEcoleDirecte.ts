import { useEffect, useState } from 'react'
import type { Actualite } from '../../../../shared/actualites'
import type { CoursED, DonneesED, EtatED } from '../../../../shared/ecoledirecte'

/**
 * Lecture d'École Directe et des actualités pour l'Accueil et l'Agenda (J6). Aucun setState par image : seulement à
 * l'arrivée des réponses et des messages du principal. École Directe non connecté (ou module pas encore prêt) : null,
 * jamais d'erreur affichée.
 */

/** État École Directe, poussé par le principal. */
export function useEtatEcoleDirecte(): EtatED | null {
  const [etat, setEtat] = useState<EtatED | null>(null)
  useEffect(() => {
    let actif = true
    const api = window.cartable.ecoleDirecte
    api
      .etat()
      .then((e) => actif && e && setEtat(e))
      .catch(() => undefined)
    const fin = api.surChangement((e) => actif && setEtat(e))
    return () => {
      actif = false
      fin()
    }
  }, [])
  return etat
}

/** Dernières données en cache (sans réseau), relues à chaque actualisation réussie. */
export function useDonneesEcoleDirecte(etat: EtatED | null): DonneesED | null {
  const [donnees, setDonnees] = useState<DonneesED | null>(null)
  const phase = etat?.phase ?? null
  const maj = etat?.derniereMaj ?? null
  useEffect(() => {
    if (phase === null) return
    if (phase === 'non_configure') {
      setDonnees(null)
      return
    }
    let actif = true
    window.cartable.ecoleDirecte
      .donnees()
      .then((d) => actif && setDonnees(d ?? null))
      .catch(() => actif && setDonnees(null))
    return () => {
      actif = false
    }
  }, [phase, maj])
  return donnees
}

/**
 * Cours École Directe d'une période (Agenda) : demandés seulement si la couche est affichée et le compte connecté.
 * La réponse n'est gardée que pour la période demandée (une réponse en retard d'une autre semaine est ignorée).
 */
export function useCoursPeriode(etat: EtatED | null, debut: string, fin: string, actif: boolean): { cours: CoursED[] | null; chargement: boolean } {
  const [r, setR] = useState<{ cle: string; cours: CoursED[] | null } | null>(null)
  const connecte = etat?.phase === 'connecte'
  const maj = etat?.derniereMaj ?? null
  const cle = `${debut}:${fin}`
  useEffect(() => {
    if (!actif || !connecte) return
    let vivant = true
    window.cartable.ecoleDirecte
      .edt(debut, fin)
      .then((c) => vivant && setR({ cle, cours: c ?? null }))
      .catch(() => vivant && setR({ cle, cours: null }))
    return () => {
      vivant = false
    }
  }, [debut, fin, cle, actif, connecte, maj])
  const pret = r !== null && r.cle === cle
  return { cours: actif && connecte && pret ? r.cours : null, chargement: actif && connecte && !pret }
}

/** Actualités de l'Accueil (liste poussée par le principal à chaque changement). */
export function useActualites(): Actualite[] | null {
  const [liste, setListe] = useState<Actualite[] | null>(null)
  useEffect(() => {
    let actif = true
    const api = window.cartable.actualites
    api
      .lister()
      .then((l) => actif && setListe(Array.isArray(l) ? l : []))
      .catch(() => actif && setListe([]))
    const fin = api.surChangement((l) => actif && setListe(l))
    return () => {
      actif = false
      fin()
    }
  }, [])
  return liste
}
