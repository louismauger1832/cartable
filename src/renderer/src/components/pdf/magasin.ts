import { useSyncExternalStore } from 'react'
import type { EtatGoogle } from '../../../../shared/connecteurs'
import { VUES_GOOGLE, estVueGoogle, suivreCompte, type CompteSuivi, type PdfOuvert, type TelechargementPdf, type VueGoogle } from '../../../../shared/google'
import type { ModeLecteur } from './disposition'

/**
 * État du lecteur PDF, par page (Cours = classroom, Gmail = gmail, Drive = drive). Gardé hors des composants : changer de
 * page puis revenir retrouve le PDF ouvert. Les PDF arrivent du processus principal (ouvrirPdfOctets, ouvrirFichierDrive).
 */
export interface EtatLecteur {
  pdf: PdfOuvert | null
  mode: ModeLecteur
  pleinEcran: boolean
  /** Ouverture d'un PDF en cours (téléchargement par la session Google). */
  ouverture: boolean
  /** Message bref après un échec d'interception. */
  message: string | null
}

const CLE_MODE = 'cartable.pdf.mode'
const CLE_FRACTION = 'cartable.pdf.fraction'

function lireMode(): ModeLecteur {
  try {
    return localStorage.getItem(CLE_MODE) === 'plein' ? 'plein' : 'cote-a-cote'
  } catch {
    return 'cote-a-cote'
  }
}

const vide = (): EtatLecteur => ({ pdf: null, mode: lireMode(), pleinEcran: false, ouverture: false, message: null })
let etats: Record<VueGoogle, EtatLecteur> = { classroom: vide(), gmail: vide(), drive: vide() }
const abonnes = new Set<() => void>()
/** Effacement du message d'erreur : une minuterie par page. */
const minuteriesMessage = new Map<VueGoogle, number>()

const retraits = new Set<(id: string) => void>()

/** Prévient quand un PDF n'est plus ouvert nulle part (fermé ou remplacé) : son document pdf.js peut être libéré. */
export function surPdfRetire(rappel: (id: string) => void): () => void {
  retraits.add(rappel)
  return () => retraits.delete(rappel)
}

function changer(vue: VueGoogle, partiel: Partial<EtatLecteur>): void {
  const ancien = etats[vue].pdf
  etats = { ...etats, [vue]: { ...etats[vue], ...partiel } }
  for (const a of abonnes) a()
  if (ancien && etats[vue].pdf?.id !== ancien.id && !Object.values(etats).some((e) => e.pdf?.id === ancien.id)) {
    for (const r of retraits) r(ancien.id)
  }
}

let branche = false
/** Branche les événements du principal (une seule fois, au premier affichage d'une page avec lecteur). */
export function brancherMagasin(): void {
  if (branche) return
  branche = true
  const g = window.cartable.google
  g.surPdf((pdf) => {
    if (estVueGoogle(pdf.origine)) changer(pdf.origine, { pdf, mode: lireMode(), ouverture: false, message: null })
  })
  g.surTelechargementPdf((t: TelechargementPdf) => {
    if (!estVueGoogle(t.origine)) return
    if (t.etape === 'debut') changer(t.origine, { ouverture: true, message: null })
    else changer(t.origine, { ouverture: false, message: t.etape === 'erreur' ? (t.message ?? 'Ouverture impossible.') : null })
    if (t.etape === 'erreur') {
      window.clearTimeout(minuteriesMessage.get(t.origine))
      minuteriesMessage.set(t.origine, window.setTimeout(() => changer(t.origine, { message: null }), 6000))
    }
  })
  // Compte Google déconnecté ou remplacé : plus aucun de ses documents ne reste affiché (Cours, Gmail, Drive).
  let compte: CompteSuivi
  const suivre = (etat: EtatGoogle): void => {
    const suivi = suivreCompte(compte, etat)
    compte = suivi.compte
    if (!suivi.change) return
    for (const v of VUES_GOOGLE) {
      if (etats[v].pdf) fermerPdf(v)
      if (etats[v].ouverture) changer(v, { ouverture: false })
    }
  }
  const connecteur = window.cartable.connecteurs.google
  let recu = false
  connecteur.surChangement((etat) => {
    recu = true
    suivre(etat)
  })
  void connecteur.etat().then((etat) => {
    if (etat && !recu) suivre(etat)
  })
  g.surPleinEcran((actif) => {
    if (actif) return
    for (const v of VUES_GOOGLE) if (etats[v].pleinEcran) changer(v, { pleinEcran: false })
  })
}

export function useLecteur(vue: VueGoogle): EtatLecteur {
  return useSyncExternalStore(
    (r) => {
      abonnes.add(r)
      return () => abonnes.delete(r)
    },
    () => etats[vue]
  )
}

export function changerMode(vue: VueGoogle, mode: ModeLecteur): void {
  try {
    localStorage.setItem(CLE_MODE, mode)
  } catch {
    /* stockage indisponible : le choix vaut pour la session */
  }
  changer(vue, { mode })
}

export function changerPleinEcran(vue: VueGoogle, actif: boolean): void {
  if (etats[vue].pleinEcran === actif) return
  window.cartable.google.pleinEcran(actif)
  changer(vue, { pleinEcran: actif })
}

export function fermerPdf(vue: VueGoogle): void {
  if (etats[vue].pleinEcran) window.cartable.google.pleinEcran(false)
  changer(vue, { pdf: null, pleinEcran: false })
}

export function lireFraction(): number {
  try {
    const f = Number(localStorage.getItem(CLE_FRACTION))
    return f > 0 && f < 1 ? f : 0.5
  } catch {
    return 0.5
  }
}

export function ecrireFraction(f: number): void {
  try {
    localStorage.setItem(CLE_FRACTION, String(Math.round(f * 1000) / 1000))
  } catch {
    /* ignoré */
  }
}
