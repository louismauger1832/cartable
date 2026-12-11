import { useEffect, useRef, useState } from 'react'
import type { EtatCompte, EtatVue, VueGoogle } from '../../../../shared/google'

const etatVide = (vue: VueGoogle): EtatVue => ({
  vue,
  phase: 'inactive',
  url: '',
  titre: '',
  enCours: false,
  peutReculer: false,
  peutAvancer: false
})

/** État de la vue web (phase, titre, navigation possible), mis à jour par événements du principal. */
export function useEtatVue(vue: VueGoogle): EtatVue {
  const [etat, setEtat] = useState<EtatVue>(() => etatVide(vue))
  useEffect(() => {
    let actif = true
    void window.cartable.google.etats().then((e) => {
      if (actif && e) setEtat(e[vue])
    })
    const desabonner = window.cartable.google.surEtat((e) => {
      if (e.vue === vue) setEtat(e)
    })
    return () => {
      actif = false
      desabonner()
    }
  }, [vue])
  return etat
}

/**
 * Nombre de non-lus Gmail (null = inconnu : pas encore chargé ou pas connecté).
 * À utiliser aussi pour la pastille de l'onglet Gmail de la barre latérale (branchement décrit dans la demande).
 */
export function useNonLusGmail(): number | null {
  const [n, setN] = useState<number | null>(null)
  useEffect(() => {
    let actif = true
    void window.cartable.google.nonLus().then((v) => {
      if (actif) setN(v)
    })
    const desabonner = window.cartable.google.surNonLus(setN)
    return () => {
      actif = false
      desabonner()
    }
  }, [])
  return n
}

export function useCompteGoogle(): EtatCompte | null {
  const [c, setC] = useState<EtatCompte | null>(null)
  useEffect(() => {
    let actif = true
    void window.cartable.google.compte().then((v) => {
      if (actif) setC(v)
    })
    const desabonner = window.cartable.google.surCompte(setC)
    return () => {
      actif = false
      desabonner()
    }
  }, [])
  return c
}

/** Délai avant de rendre la vue quand la barre latérale se replie : le fond de la barre finit de glisser. */
const DELAI_REPLI_MS = 220

/**
 * Suit la barre latérale (composant de J2, lu sans le modifier) : vrai tant qu'elle est dépliée (classe `.deplie`).
 * `surApproche` est appelé dès que le pointeur entre dans la barre, ~60 ms avant le dépliement : on en profite pour
 * capturer l'image de la vue.
 */
export function useBarreDepliee(surApproche: () => void): boolean {
  const [depliee, setDepliee] = useState(false)
  const approche = useRef(surApproche)
  approche.current = surApproche

  useEffect(() => {
    const nav = document.querySelector<HTMLElement>('.barre-laterale')
    if (!nav) return
    let minuterie: number | undefined
    const lire = (): void => {
      const d = nav.classList.contains('deplie')
      window.clearTimeout(minuterie)
      if (d) setDepliee(true)
      else minuterie = window.setTimeout(() => setDepliee(false), DELAI_REPLI_MS)
    }
    const observateur = new MutationObserver(lire)
    observateur.observe(nav, { attributes: true, attributeFilter: ['class'] })
    const entrer = (): void => approche.current()
    nav.addEventListener('pointerenter', entrer)
    lire()
    return () => {
      observateur.disconnect()
      nav.removeEventListener('pointerenter', entrer)
      window.clearTimeout(minuterie)
    }
  }, [])
  return depliee
}
