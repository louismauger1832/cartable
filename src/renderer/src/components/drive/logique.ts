/**
 * Explorateur Drive, côté rendu : fil d'Ariane, tri, filtre par nom, dates et tailles lisibles (logique pure, testée).
 */
import type { EspaceDrive, FichierDrive } from '../../../../shared/drive'

export const NOMS_ESPACES: Record<EspaceDrive, string> = {
  'mon-drive': 'Mon Drive',
  partages: 'Partagés avec moi',
  recents: 'Récents'
}

// ------------------------------------------------------------------------------------------------ Fil d'Ariane

/** Étape du fil : la racine de l'espace (id null) puis les dossiers traversés. */
export interface Etape {
  id: string | null
  nom: string
}

export function filInitial(espace: EspaceDrive): Etape[] {
  return [{ id: null, nom: NOMS_ESPACES[espace] }]
}

/** Entre dans un dossier ; s'il est déjà dans le fil (retour par un raccourci), on y remonte au lieu de boucler. */
export function entrerDossier(fil: Etape[], dossier: { id: string; nom: string }): Etape[] {
  const deja = fil.findIndex((e) => e.id === dossier.id)
  if (deja >= 0) return fil.slice(0, deja + 1)
  return [...fil, { id: dossier.id, nom: dossier.nom }]
}

/** Remonte à l'étape `index` (clic sur le fil). Index hors bornes : fil inchangé. */
export function remonterA(fil: Etape[], index: number): Etape[] {
  if (!Number.isInteger(index) || index < 0 || index >= fil.length) return fil
  return fil.slice(0, index + 1)
}

/** Dossier parent (bouton Retour / Retour arrière), ou le fil inchangé à la racine. */
export function remonterDUn(fil: Etape[]): Etape[] {
  return fil.length > 1 ? fil.slice(0, -1) : fil
}

export function dossierCourant(fil: Etape[]): string | null {
  return fil[fil.length - 1]?.id ?? null
}

// ------------------------------------------------------------------------------------------------ Fichiers

/** Dossier, ou raccourci vers un dossier : on y entre. */
export function idDossier(f: FichierDrive): string | null {
  if (f.type === 'dossier') return f.id
  return f.dossierCible
}

export type ActionFichier = 'dossier' | 'lecteur' | 'navigateur'

/** Ce que fait un clic : entrer (dossier), ouvrir dans le lecteur (PDF, Docs/Sheets/Slides), sinon le navigateur. */
export function actionFichier(f: FichierDrive): ActionFichier {
  if (idDossier(f)) return 'dossier'
  return f.lisible ? 'lecteur' : 'navigateur'
}

// ------------------------------------------------------------------------------------------------ Tri

export type CleTri = 'nom' | 'date' | 'taille'
export interface Tri {
  cle: CleTri
  sens: 'asc' | 'desc'
}

/** Tri par défaut : Récents du plus récent au plus ancien, ailleurs par nom. */
export function triParDefaut(espace: EspaceDrive): Tri {
  return espace === 'recents' ? { cle: 'date', sens: 'desc' } : { cle: 'nom', sens: 'asc' }
}

const comparateurNoms = new Intl.Collator('fr', { numeric: true, sensitivity: 'base' })

/**
 * Trie sans modifier l'entrée : dossiers toujours en premier, puis la clé choisie ; à égalité (ou valeur absente,
 * toujours en fin de liste), par nom. Tri stable.
 */
export function trierFichiers(fichiers: readonly FichierDrive[], tri: Tri): FichierDrive[] {
  const signe = tri.sens === 'asc' ? 1 : -1
  const valeur = (f: FichierDrive): number | null => {
    if (tri.cle === 'taille') return f.taille
    if (tri.cle === 'date') {
      const t = f.date ? Date.parse(f.date) : NaN
      return Number.isFinite(t) ? t : null
    }
    return null
  }
  return fichiers
    .map((f, i) => ({ f, i }))
    .sort((a, b) => {
      const da = idDossier(a.f) ? 0 : 1
      const db = idDossier(b.f) ? 0 : 1
      if (da !== db) return da - db
      if (tri.cle !== 'nom') {
        const va = valeur(a.f)
        const vb = valeur(b.f)
        if (va !== null && vb === null) return -1
        if (va === null && vb !== null) return 1
        if (va !== null && vb !== null && va !== vb) return (va - vb) * signe
      }
      const n = comparateurNoms.compare(a.f.nom, b.f.nom) * (tri.cle === 'nom' ? signe : 1)
      return n !== 0 ? n : a.i - b.i
    })
    .map((x) => x.f)
}

// ------------------------------------------------------------------------------------------------ Recherche

/** Minuscules sans accents ni espaces superflus (« Évaluation  Maths » → « evaluation maths »). */
export function normaliser(texte: string): string {
  return texte
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

/** Filtre instantané du dossier affiché : chaque mot doit apparaître dans le nom, sans tenir compte des accents. */
export function filtrerParNom(fichiers: readonly FichierDrive[], texte: string): FichierDrive[] {
  const mots = normaliser(texte).split(' ').filter(Boolean)
  if (mots.length === 0) return [...fichiers]
  return fichiers.filter((f) => {
    const nom = normaliser(f.nom)
    return mots.every((m) => nom.includes(m))
  })
}

// ------------------------------------------------------------------------------------------------ Affichage

/** « à l’instant », « il y a 5 min », « il y a 2 h », « hier », « il y a 3 j », puis la date. */
export function ilYA(iso: string | null, maintenant: number): string {
  const t = iso ? Date.parse(iso) : NaN
  if (!Number.isFinite(t)) return 'jamais'
  const s = Math.max(0, Math.round((maintenant - t) / 1000))
  if (s < 60) return 'à l’instant'
  const min = Math.floor(s / 60)
  if (min < 60) return `il y a ${min} min`
  const h = Math.floor(min / 60)
  if (h < 24) return `il y a ${h} h`
  const j = Math.floor(h / 24)
  if (j === 1) return 'hier'
  if (j < 7) return `il y a ${j} j`
  return formaterDate(iso, maintenant)
}

/** Date courte : « 14:05 » aujourd'hui, « 12 déc. » cette année, « 12 déc. 2025 » sinon. */
export function formaterDate(iso: string | null, maintenant: number): string {
  const t = iso ? Date.parse(iso) : NaN
  if (!Number.isFinite(t)) return '—'
  const d = new Date(t)
  const m = new Date(maintenant)
  if (d.toDateString() === m.toDateString()) {
    return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
  }
  const options: Intl.DateTimeFormatOptions =
    d.getFullYear() === m.getFullYear() ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' }
  return d.toLocaleDateString('fr-FR', options)
}

/** « 820 o », « 12 Ko », « 3,4 Mo », « 1,2 Go » ; « — » si inconnue (documents Google, dossiers). */
export function formaterTaille(octets: number | null): string {
  if (octets === null || !Number.isFinite(octets) || octets < 0) return '—'
  if (octets < 1024) return `${octets} o`
  const unites = ['Ko', 'Mo', 'Go', 'To']
  let v = octets / 1024
  let u = 0
  while (v >= 1024 && u < unites.length - 1) {
    v /= 1024
    u++
  }
  const arrondi = v < 10 ? Math.round(v * 10) / 10 : Math.round(v)
  return `${String(arrondi).replace('.', ',')} ${unites[u]}`
}
