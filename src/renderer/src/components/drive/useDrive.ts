import { useCallback, useEffect, useRef, useState } from 'react'
import type { ErreurAffichee, EtatGoogle } from '../../../../shared/connecteurs'
import type { DemandeListe, EspaceDrive, ListeDrive } from '../../../../shared/drive'
import { suivreCompte, type CompteSuivi } from '../../../../shared/google'
import { filInitial, triParDefaut, type Etape, type Tri } from './logique'

/** État de la connexion Google (null tant qu'il n'est pas connu). */
export function useEtatGoogle(): EtatGoogle | null {
  const [etat, setEtat] = useState<EtatGoogle | null>(null)
  useEffect(() => {
    let actif = true
    brancherMemoire()
    const g = window.cartable.connecteurs.google
    void g.etat().then((e) => {
      if (actif && e) setEtat(e)
    })
    const desabonner = g.surChangement((e) => setEtat(e))
    return () => {
      actif = false
      desabonner()
    }
  }, [])
  return etat
}

export interface EtatExplorateur {
  liste: ListeDrive | null
  /** Rafraîchissement depuis Google en cours. */
  chargement: boolean
  /** Dernière erreur (la liste éventuelle vient alors du cache). */
  erreur: ErreurAffichee | null
}

/**
 * Liste d'un dossier : le cache local s'affiche tout de suite, puis la liste à jour la remplace. Une réponse qui
 * arrive après un changement de dossier est ignorée (compteur de demandes).
 */
export function useExplorateur(demande: DemandeListe): EtatExplorateur & { actualiser: () => void } {
  const [etat, setEtat] = useState<EtatExplorateur>({ liste: null, chargement: true, erreur: null })
  const numero = useRef(0)
  const cle = `${demande.espace}|${demande.dossier ?? ''}|${demande.recherche}`
  const demandeRef = useRef(demande)
  demandeRef.current = demande

  const rafraichir = useCallback((n: number) => {
    setEtat((e) => ({ ...e, chargement: true }))
    void window.cartable.drive.lister(demandeRef.current).then((r) => {
      if (n !== numero.current) return
      if (!r) setEtat((e) => ({ ...e, chargement: false }))
      else if (r.ok) setEtat({ liste: r.liste, chargement: false, erreur: null })
      else setEtat((e) => ({ ...e, chargement: false, erreur: r.erreur }))
    })
  }, [])

  useEffect(() => {
    const n = ++numero.current
    let frais = false
    setEtat({ liste: null, chargement: true, erreur: null })
    void window.cartable.drive.cache(demandeRef.current).then((l) => {
      if (l && !frais && n === numero.current) setEtat((e) => (e.liste ? e : { ...e, liste: l }))
    })
    rafraichir(n)
    return () => {
      frais = true
    }
  }, [cle, rafraichir])

  const actualiser = useCallback(() => rafraichir(numero.current), [rafraichir])
  return { ...etat, actualiser }
}

const filsInitiaux = (): Record<EspaceDrive, Etape[]> => ({
  'mon-drive': filInitial('mon-drive'),
  partages: filInitial('partages'),
  recents: filInitial('recents')
})

/** Position de l'explorateur, gardée hors des composants : revenir sur Drive retrouve le même dossier. */
export const memoireDrive: {
  /** Compte auquel appartiennent les fils (undefined : aucun encore). */
  compte: CompteSuivi
  espace: EspaceDrive
  fils: Record<EspaceDrive, Etape[]>
  tris: Record<EspaceDrive, Tri>
} = {
  compte: undefined,
  espace: 'mon-drive',
  fils: filsInitiaux(),
  tris: { 'mon-drive': triParDefaut('mon-drive'), partages: triParDefaut('partages'), recents: triParDefaut('recents') }
}

/**
 * Aligne la mémoire sur la connexion : déconnexion ou autre compte → fils d'Ariane à la racine (le principal a
 * vidé sa liste blanche : les anciens dossiers seraient refusés). Sans effet si rien n'a changé.
 */
export function alignerMemoire(etat: EtatGoogle): void {
  const suivi = suivreCompte(memoireDrive.compte, etat)
  memoireDrive.compte = suivi.compte
  if (suivi.change) memoireDrive.fils = filsInitiaux()
}

let memoireBranchee = false
/** Suivi permanent (une seule fois) : une reconnexion faite dans Paramètres, page Drive fermée, compte aussi. */
function brancherMemoire(): void {
  if (memoireBranchee) return
  memoireBranchee = true
  window.cartable.connecteurs.google.surChangement(alignerMemoire)
}

/** Horloge lente (30 s) pour « mis à jour il y a … » : aucun rendu par image. */
export function useMaintenant(periodeMs = 30_000): number {
  const [t, setT] = useState(() => Date.now())
  useEffect(() => {
    const id = window.setInterval(() => setT(Date.now()), periodeMs)
    return () => window.clearInterval(id)
  }, [periodeMs])
  return t
}
