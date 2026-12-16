import type { Dossier, Personne } from '../../../../shared/gmail'

/** Mise en forme des dates, tailles et expéditeurs de l'onglet Gmail (logique pure, testée). Heure locale. */

const JOUR_MS = 86_400_000
const JOUR_COURT = new Intl.DateTimeFormat('fr-FR', { weekday: 'short' })
const JOUR_MOIS = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' })
const DATE_NUMERIQUE = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' })
const DATE_LONGUE = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })

function debutJour(ms: number): number {
  const d = new Date(ms)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
}

export function heure(ms: number): string {
  const d = new Date(ms)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** Date courte de la liste : « 14:05 », « hier », « lun. », « 3 déc. », « 03/12/2025 ». */
export function formaterDateListe(ms: number, maintenant = Date.now()): string {
  if (!ms) return ''
  const ecart = Math.round((debutJour(maintenant) - debutJour(ms)) / JOUR_MS)
  if (ecart <= 0) return heure(ms)
  if (ecart === 1) return 'hier'
  if (ecart < 7) return JOUR_COURT.format(ms)
  if (new Date(ms).getFullYear() === new Date(maintenant).getFullYear()) return JOUR_MOIS.format(ms)
  return DATE_NUMERIQUE.format(ms)
}

/** « jeudi 10 décembre 2026 à 08:00 ». */
export function formaterDateComplete(ms: number): string {
  if (!ms) return ''
  return `${DATE_LONGUE.format(ms)} à ${heure(ms)}`
}

/** Indicateur discret du dernier rafraîchissement : « à l’instant », « il y a 5 min »… */
export function ilYA(ms: number | null, maintenant = Date.now()): string {
  if (ms === null) return 'jamais mis à jour'
  const s = Math.max(0, Math.round((maintenant - ms) / 1000))
  if (s < 45) return 'mis à jour à l’instant'
  const min = Math.round(s / 60)
  if (min < 60) return `mis à jour il y a ${min} min`
  const h = Math.round(min / 60)
  if (h < 24) return `mis à jour il y a ${h} h`
  return `mis à jour le ${JOUR_MOIS.format(ms)}`
}

export function formaterTaille(octets: number): string {
  if (!Number.isFinite(octets) || octets <= 0) return ''
  if (octets < 1024) return `${octets} o`
  if (octets < 1024 * 1024) return `${Math.round(octets / 1024)} Ko`
  return `${(octets / (1024 * 1024)).toFixed(1).replace('.', ',')} Mo`
}

/** Initiale de l'avatar (première lettre du nom, « ? » sinon). */
export function initiale(nom: string): string {
  const m = /\p{L}|\p{N}/u.exec(nom)
  return m ? m[0].toLocaleUpperCase('fr-FR') : '?'
}

/**
 * Couleur stable d'une personne ou d'un dossier (T1 : pastilles des expéditeurs et des dossiers de professeurs).
 * Teintes du thème, sans rouge, orange ni vert (réservés à l'état). Empreinte FNV-1a du texte normalisé.
 */
export const TEINTES_PERSONNES: readonly string[] = ['#6b8fd6', '#4fa3a5', '#a070c8', '#5aa0d0', '#b5799e', '#8a96a8', '#7566c4', '#bf5d8c']

export function teinteDe(texte: string): string {
  const t = texte.trim().toLocaleLowerCase('fr-FR')
  let h = 0x811c9dc5
  for (let i = 0; i < t.length; i++) {
    h ^= t.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return TEINTES_PERSONNES[(h >>> 0) % TEINTES_PERSONNES.length]
}

/** « Louis, Parents et 2 autres ». */
export function listePersonnes(personnes: Personne[], max = 3): string {
  const noms = personnes.map((p) => p.nom || p.adresse)
  if (noms.length <= max) return noms.join(', ')
  const reste = noms.length - max
  return `${noms.slice(0, max).join(', ')} et ${reste} autre${reste > 1 ? 's' : ''}`
}

/** Dossier d'identifiant donné dans l'arbre (pour le titre de la liste). */
export function trouverDossier(dossiers: Dossier[], id: string): Dossier | null {
  for (const d of dossiers) {
    if (d.id === id) return d
    const t = trouverDossier(d.enfants, id)
    if (t) return t
  }
  return null
}

/** Chemins des parents d'un dossier (pour le déplier quand il est choisi). */
export function cheminsParents(chemin: string): string[] {
  const segments = chemin.split('/')
  return segments.slice(0, -1).map((_, i) => segments.slice(0, i + 1).join('/'))
}

/** Empreinte courte et stable d'un chemin de libellé (FNV-1a, deux passes) : mémorise un dossier déplié sans écrire son nom. */
export function empreinteChemin(chemin: string): string {
  const passe = (graine: number): string => {
    let h = graine
    for (let i = 0; i < chemin.length; i++) h = Math.imul(h ^ chemin.charCodeAt(i), 0x01000193) >>> 0
    return h.toString(16).padStart(8, '0')
  }
  return passe(0x811c9dc5) + passe(0x1b873593)
}
