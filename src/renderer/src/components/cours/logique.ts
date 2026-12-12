import {
  etatDuRendu,
  type Devoir,
  type DonneesCours,
  type EtatRendu,
  type Matiere,
  type PieceJointe,
  type Support,
  type Theme
} from '../../../../shared/cours'

/**
 * Logique pure de l'onglet Cours (testée) : recherche sans accents, surlignage, tri des devoirs, regroupement des
 * supports par thème, formats de date. Aucune dépendance au DOM.
 */

// ---------- Normalisation et recherche ----------

const LIGATURES: Record<string, string> = { œ: 'oe', Œ: 'oe', æ: 'ae', Æ: 'ae', ß: 'ss', '’': "'", 'ʼ': "'" }

/**
 * Texte normalisé pour la recherche (minuscules, sans accents ni ligatures), avec pour chaque caractère normalisé sa
 * position dans le texte d'origine (pour surligner au bon endroit).
 */
export function normaliserAvecIndex(texte: string): { texte: string; index: number[] } {
  let sortie = ''
  const index: number[] = []
  let i = 0
  for (const c of texte) {
    const remplacement =
      LIGATURES[c] ??
      c
        .normalize('NFD')
        .replace(/\p{M}/gu, '')
        .toLowerCase()
    for (const r of remplacement) {
      sortie += r
      index.push(i)
    }
    i += c.length
  }
  return { texte: sortie, index }
}

export function normaliser(texte: string): string {
  return normaliserAvecIndex(texte).texte
}

/** Termes de recherche normalisés (sans doublons ni vides). */
export function termesDe(requete: string): string[] {
  return [...new Set(normaliser(requete).split(/\s+/).filter(Boolean))]
}

export interface EntreeIndex {
  type: 'devoir' | 'support'
  element: Devoir | Support
  matiere: Matiere | undefined
  titre: string
  /** Description, titres des pièces jointes, nom du thème et de la matière, normalisés. */
  corps: string
  date: number
}

export function indexerRecherche(d: DonneesCours): EntreeIndex[] {
  const matieres = new Map(d.matieres.map((m) => [m.id, m]))
  const themes = new Map(d.themes.map((t) => [`${t.matiereId}/${t.id}`, t.nom]))
  const entree = (type: EntreeIndex['type'], e: Devoir | Support, date: number): EntreeIndex => {
    const m = matieres.get(e.matiereId)
    const theme = e.themeId ? (themes.get(`${e.matiereId}/${e.themeId}`) ?? '') : ''
    return {
      type,
      element: e,
      matiere: m,
      titre: normaliser(e.titre),
      corps: normaliser([e.description, ...e.piecesJointes.map((p) => p.titre), theme, m?.nom ?? '', m?.section ?? ''].join('\n')),
      date
    }
  }
  return [
    ...d.devoirs.map((dv) => entree('devoir', dv, dv.echeance ?? dv.creation)),
    ...d.supports.map((s) => entree('support', s, s.creation))
  ]
}

export interface ResultatRecherche {
  entree: EntreeIndex
  score: number
}

/**
 * Tous les termes doivent apparaître (titre, description, pièces jointes, thème ou matière). Les résultats dont le
 * titre contient les termes passent devant ; à score égal, les plus récents d'abord.
 */
export function rechercher(index: readonly EntreeIndex[], requete: string, max = 200): ResultatRecherche[] {
  const termes = termesDe(requete)
  if (termes.length === 0) return []
  const resultats: ResultatRecherche[] = []
  for (const e of index) {
    let score = 0
    let ok = true
    for (const t of termes) {
      const posTitre = e.titre.indexOf(t)
      if (posTitre >= 0) {
        score += 3
        if (posTitre === 0 || e.titre[posTitre - 1] === ' ') score += 1
      } else if (e.corps.includes(t)) {
        score += 1
      } else {
        ok = false
        break
      }
    }
    if (ok) resultats.push({ entree: e, score })
  }
  resultats.sort((a, b) => b.score - a.score || b.entree.date - a.entree.date)
  return resultats.slice(0, max)
}

export interface Segment {
  texte: string
  surligne: boolean
}

/** Découpe `texte` en segments, les passages qui correspondent à un terme (sans accents) étant surlignés. */
export function segmentsSurlignes(texte: string, termes: readonly string[]): Segment[] {
  if (termes.length === 0 || !texte) return [{ texte, surligne: false }]
  const { texte: n, index } = normaliserAvecIndex(texte)
  const marque = new Array<boolean>(texte.length).fill(false)
  for (const t of termes) {
    let p = n.indexOf(t)
    while (p >= 0) {
      const debut = index[p]
      const fin = p + t.length < index.length ? index[p + t.length] : texte.length
      for (let k = debut; k < fin; k++) marque[k] = true
      p = n.indexOf(t, p + t.length)
    }
  }
  const segments: Segment[] = []
  let courant = ''
  let etat = marque[0] ?? false
  for (let k = 0; k < texte.length; k++) {
    if (marque[k] !== etat) {
      if (courant) segments.push({ texte: courant, surligne: etat })
      courant = ''
      etat = marque[k]
    }
    courant += texte[k]
  }
  if (courant) segments.push({ texte: courant, surligne: etat })
  return segments
}

// ---------- Devoirs ----------

export interface SectionsDevoirs {
  enRetard: Devoir[]
  aFaire: Devoir[]
  termines: Devoir[]
}

/**
 * Trois sections, chacune triée par échéance, la plus proche de maintenant d'abord :
 * - en retard : du plus récemment dépassé au plus ancien ;
 * - à faire : de l'échéance la plus proche à la plus lointaine, puis les « sans date » (plus récents d'abord) ;
 * - rendus et notés : du plus récent au plus ancien.
 */
export function sectionsDevoirs(devoirs: readonly Devoir[], maintenant: number): SectionsDevoirs {
  const s: SectionsDevoirs = { enRetard: [], aFaire: [], termines: [] }
  for (const d of devoirs) {
    const e = etatDuRendu(d, maintenant)
    if (e === 'en_retard') s.enRetard.push(d)
    else if (e === 'a_faire') s.aFaire.push(d)
    else s.termines.push(d)
  }
  const date = (d: Devoir): number => d.echeance ?? d.creation
  s.enRetard.sort((a, b) => date(b) - date(a))
  s.aFaire.sort((a, b) => {
    if (a.echeance === null && b.echeance === null) return b.creation - a.creation
    if (a.echeance === null) return 1
    if (b.echeance === null) return -1
    return a.echeance - b.echeance
  })
  s.termines.sort((a, b) => date(b) - date(a))
  return s
}

/** Nombre de devoirs à faire et en retard d'une matière (pastilles de la colonne). */
export function compterAFaire(devoirs: readonly Devoir[], maintenant: number): Map<string, { aFaire: number; enRetard: number }> {
  const c = new Map<string, { aFaire: number; enRetard: number }>()
  for (const d of devoirs) {
    const e = etatDuRendu(d, maintenant)
    if (e !== 'a_faire' && e !== 'en_retard') continue
    const x = c.get(d.matiereId) ?? { aFaire: 0, enRetard: 0 }
    if (e === 'a_faire') x.aFaire++
    else x.enRetard++
    c.set(d.matiereId, x)
  }
  return c
}

const JOUR_MS = 86_400_000

/** Échéance dans moins de 48 h pour un devoir pas encore rendu. */
export function echeanceProche(d: Devoir, maintenant: number): boolean {
  return etatDuRendu(d, maintenant) === 'a_faire' && d.echeance !== null && d.echeance - maintenant < 2 * JOUR_MS
}

export function classeEtat(e: EtatRendu): string {
  return `etat-${e.replace('_', '-')}`
}

// ---------- Supports par thème ----------

export interface GroupeSupports {
  theme: Theme | null
  supports: Support[]
}

/**
 * Supports regroupés par thème, comme la page « Travaux et devoirs » de Classroom : d'abord ceux sans thème, puis
 * les thèmes dans l'ordre de Classroom (thèmes vides omis). Dans un groupe, les plus récents d'abord. Un thème
 * inconnu (supprimé depuis) compte comme « sans thème ».
 */
export function groupesSupports(supports: readonly Support[], themes: readonly Theme[]): GroupeSupports[] {
  const parTheme = new Map<string, Support[]>()
  const sansTheme: Support[] = []
  const connus = new Set(themes.map((t) => `${t.matiereId}/${t.id}`))
  for (const s of supports) {
    if (s.themeId && connus.has(`${s.matiereId}/${s.themeId}`)) {
      const cle = `${s.matiereId}/${s.themeId}`
      const l = parTheme.get(cle) ?? []
      l.push(s)
      parTheme.set(cle, l)
    } else {
      sansTheme.push(s)
    }
  }
  const recents = (l: Support[]): Support[] => l.sort((a, b) => b.creation - a.creation)
  const groupes: GroupeSupports[] = []
  if (sansTheme.length) groupes.push({ theme: null, supports: recents(sansTheme) })
  for (const t of [...themes].sort((a, b) => a.ordre - b.ordre)) {
    const l = parTheme.get(`${t.matiereId}/${t.id}`)
    if (l?.length) groupes.push({ theme: t, supports: recents(l) })
  }
  return groupes
}

// ---------- Pièces jointes ----------

/** Extensions qui ne seront jamais un PDF (images, vidéos, Office, archives…) : ouvertes dans le navigateur. */
const PAS_PDF = /\.(png|jpe?g|gif|webp|bmp|svg|heic|mp4|mov|avi|mkv|webm|mp3|wav|m4a|ogg|zip|rar|7z|docx?|xlsx?|pptx?|odt|ods|odp|txt|csv|py|java|c|cpp|html?|js|ts|exe|apk)$/i

/** Une pièce jointe Drive peut s'ouvrir dans le lecteur (PDF, ou document Google exporté en PDF). */
export function ouvrableDansLecteur(p: PieceJointe): boolean {
  return p.type === 'drive' && !!p.driveId && !PAS_PDF.test(p.titre.trim())
}

export function estPdf(p: PieceJointe): boolean {
  return p.type === 'drive' && /\.pdf$/i.test(p.titre.trim())
}

// ---------- Dates ----------

const JOURS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.']
const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']

function debutJour(ms: number): number {
  const d = new Date(ms)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
}

/** Écart en jours calendaires (heure locale) : 0 = aujourd'hui, 1 = demain, -1 = hier. */
export function ecartJours(ms: number, maintenant: number): number {
  return Math.round((debutJour(ms) - debutJour(maintenant)) / JOUR_MS)
}

const deux = (n: number): string => String(n).padStart(2, '0')

/** « 15 déc. », avec l'année si elle diffère de celle de `maintenant`. */
export function dateCourte(ms: number, maintenant: number): string {
  const d = new Date(ms)
  const annee = d.getFullYear() !== new Date(maintenant).getFullYear() ? ` ${d.getFullYear()}` : ''
  return `${d.getDate()} ${MOIS[d.getMonth()]}${annee}`
}

/** « Aujourd'hui, 23:59 », « Demain », « Hier, 08:00 », « lun. 15 déc., 23:59 », « 3 sept. 2025 ». */
export function formaterEcheance(ms: number, avecHeure: boolean, maintenant: number): string {
  const d = new Date(ms)
  const heure = avecHeure ? `, ${deux(d.getHours())}:${deux(d.getMinutes())}` : ''
  const ecart = ecartJours(ms, maintenant)
  if (ecart === 0) return `Aujourd’hui${heure}`
  if (ecart === 1) return `Demain${heure}`
  if (ecart === -1) return `Hier${heure}`
  if (Math.abs(ecart) < 180) return `${JOURS[d.getDay()]} ${dateCourte(ms, maintenant)}${heure}`
  return dateCourte(ms, maintenant)
}

/** « À rendre demain, 23:59 », « Était à rendre hier », « Sans date limite ». */
export function libelleEcheance(d: Devoir, etat: EtatRendu, maintenant: number): string {
  if (d.echeance === null) return 'Sans date limite'
  const quand = formaterEcheance(d.echeance, d.echeanceHeure, maintenant)
  if (etat === 'en_retard') return `Était à rendre : ${quand.charAt(0).toLowerCase()}${quand.slice(1)}`
  return `À rendre : ${quand.charAt(0).toLowerCase()}${quand.slice(1)}`
}

/** « à l'instant », « il y a 5 min », « il y a 2 h », « hier », « le 12 déc. ». */
export function ilYa(ms: number, maintenant: number): string {
  const s = Math.max(0, (maintenant - ms) / 1000)
  if (s < 60) return 'à l’instant'
  if (s < 3600) return `il y a ${Math.floor(s / 60)} min`
  const ecart = ecartJours(ms, maintenant)
  if (ecart === 0) return `il y a ${Math.floor(s / 3600)} h`
  if (ecart === -1) return 'hier'
  return `le ${dateCourte(ms, maintenant)}`
}

export function pluriel(n: number, singulier: string, plurielTexte = `${singulier}s`): string {
  return `${n} ${n > 1 ? plurielTexte : singulier}`
}
