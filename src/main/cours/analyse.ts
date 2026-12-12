import {
  extraireLiens,
  type DonneesCours,
  type Devoir,
  type GenreDevoir,
  type Matiere,
  type PieceJointe,
  type RenduDevoir,
  type StatutRendu,
  type Support,
  type Theme
} from '../../shared/cours'

/**
 * Analyse des réponses de l'API Classroom v1 (logique pure, testée) : les objets bruts de Google deviennent les
 * données mises en forme de Cartable. Tout champ peut manquer ou être mal formé : rien ici ne lève d'exception, un
 * élément inutilisable est simplement ignoré.
 */

// ---------- Formes brutes (sous-ensemble utile de l'API) ----------

export interface DriveFileBrut {
  id?: string
  title?: string
  alternateLink?: string
  thumbnailUrl?: string
}

export interface MaterielBrut {
  driveFile?: { driveFile?: DriveFileBrut; shareMode?: string }
  youtubeVideo?: { id?: string; title?: string; alternateLink?: string }
  link?: { url?: string; title?: string }
  form?: { formUrl?: string; responseUrl?: string; title?: string }
}

/** Pièce jointe d'un rendu (Attachment : pas d'enveloppe autour de driveFile, `youTubeVideo` avec un T majuscule). */
export interface PieceRenduBrute {
  driveFile?: DriveFileBrut
  youTubeVideo?: { id?: string; title?: string; alternateLink?: string }
  link?: { url?: string; title?: string }
  form?: { formUrl?: string; responseUrl?: string; title?: string }
}

export interface ClasseBrute {
  id?: string
  name?: string
  section?: string
  courseState?: string
  alternateLink?: string
  /** Identifiant du propriétaire du cours (userId d'un professeur). */
  ownerId?: string
}

/** Élément de `courses.teachers.list` (seuls l'identifiant et le nom sont demandés). */
export interface ProfesseurBrut {
  userId?: string
  profile?: { name?: { fullName?: string; givenName?: string; familyName?: string } }
}

export interface DateBrute {
  year?: number
  month?: number
  day?: number
}

export interface HeureBrute {
  hours?: number
  minutes?: number
}

export interface DevoirBrut {
  courseId?: string
  id?: string
  title?: string
  description?: string
  materials?: MaterielBrut[]
  state?: string
  alternateLink?: string
  creationTime?: string
  updateTime?: string
  dueDate?: DateBrute
  dueTime?: HeureBrute
  maxPoints?: number
  workType?: string
  topicId?: string
}

export interface SupportBrut {
  courseId?: string
  id?: string
  title?: string
  description?: string
  materials?: MaterielBrut[]
  state?: string
  alternateLink?: string
  creationTime?: string
  updateTime?: string
  topicId?: string
}

export interface ThemeBrut {
  courseId?: string
  topicId?: string
  name?: string
}

export interface RenduBrut {
  courseId?: string
  courseWorkId?: string
  id?: string
  state?: string
  late?: boolean
  assignedGrade?: number
  alternateLink?: string
  assignmentSubmission?: { attachments?: PieceRenduBrute[] }
}

// ---------- Outils ----------

const texte = (v: unknown): string => (typeof v === 'string' ? v : '')
const texteOuNull = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v : null)

/** Adresse http(s) valide, sinon null (jamais de `javascript:` ni de `file:` dans les données). */
export function urlSure(v: unknown): string | null {
  if (typeof v !== 'string') return null
  try {
    const u = new URL(v)
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null
  } catch {
    return null
  }
}

/** Date ISO de Google → ms (0 si absente ou illisible). */
export function dateMs(v: unknown): number {
  if (typeof v !== 'string') return 0
  const t = Date.parse(v)
  return Number.isFinite(t) ? t : 0
}

const ID_DRIVE = /^[A-Za-z0-9_-]{10,200}$/
export function idDriveValide(id: unknown): id is string {
  return typeof id === 'string' && ID_DRIVE.test(id)
}

/**
 * Échéance d'un devoir. Classroom donne date et heure en UTC. Sans heure, le devoir est dû à la fin de la journée
 * (23:59, heure locale), comme l'affiche Classroom.
 */
export function echeanceMs(date: DateBrute | undefined, heure: HeureBrute | undefined): { echeance: number | null; avecHeure: boolean } {
  if (!date || typeof date.year !== 'number' || typeof date.month !== 'number' || typeof date.day !== 'number') {
    return { echeance: null, avecHeure: false }
  }
  if (date.year < 1970 || date.month < 1 || date.month > 12 || date.day < 1 || date.day > 31) return { echeance: null, avecHeure: false }
  if (heure && (typeof heure.hours === 'number' || typeof heure.minutes === 'number')) {
    // Les champs nuls sont omis par l'API (minuit = objet vide ou { hours: 0 }).
    const h = typeof heure.hours === 'number' ? heure.hours : 0
    const m = typeof heure.minutes === 'number' ? heure.minutes : 0
    return { echeance: Date.UTC(date.year, date.month - 1, date.day, h, m), avecHeure: true }
  }
  if (heure) return { echeance: Date.UTC(date.year, date.month - 1, date.day, 0, 0), avecHeure: true }
  return { echeance: new Date(date.year, date.month - 1, date.day, 23, 59).getTime(), avecHeure: false }
}

function lienDrive(f: DriveFileBrut): string | null {
  return urlSure(f.alternateLink) ?? (idDriveValide(f.id) ? `https://drive.google.com/file/d/${f.id}/view` : null)
}

function nomDepuisUrl(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

/**
 * Identifiant du dossier si l'adresse est celle d'un dossier Drive (`drive.google.com/drive/folders/<id>`,
 * `/drive/u/0/folders/<id>`). Classroom ne dit pas qu'une pièce jointe est un dossier : seule son adresse l'indique.
 */
export function idDossierDepuisUrl(url: string): string | null {
  try {
    const u = new URL(url)
    if (u.protocol !== 'https:' || u.hostname !== 'drive.google.com') return null
    const id = /^\/drive\/(?:u\/\d+\/)?folders\/([^/]+)\/?$/.exec(u.pathname)?.[1]
    return idDriveValide(id) ? id : null
  } catch {
    return null
  }
}

function pieceDrive(f: DriveFileBrut | undefined): PieceJointe | null {
  if (!f || !idDriveValide(f.id)) return null
  const url = lienDrive(f)
  if (!url) return null
  if (idDossierDepuisUrl(url)) return { type: 'dossier', titre: texte(f.title).trim() || 'Dossier Drive', url, driveId: f.id }
  return { type: 'drive', titre: texte(f.title).trim() || 'Fichier Drive', url, driveId: f.id }
}

function pieceYoutube(v: { id?: string; title?: string; alternateLink?: string } | undefined): PieceJointe | null {
  if (!v) return null
  const url = urlSure(v.alternateLink) ?? (typeof v.id === 'string' && /^[\w-]{6,20}$/.test(v.id) ? `https://www.youtube.com/watch?v=${v.id}` : null)
  return url ? { type: 'youtube', titre: texte(v.title).trim() || 'Vidéo YouTube', url } : null
}

function pieceLien(l: { url?: string; title?: string } | undefined): PieceJointe | null {
  const url = urlSure(l?.url)
  // Lien collé vers un dossier Drive : même affichage qu'un dossier joint.
  const dossier = url ? idDossierDepuisUrl(url) : null
  if (url && dossier) return { type: 'dossier', titre: texte(l?.title).trim() || 'Dossier Drive', url, driveId: dossier }
  return url ? { type: 'lien', titre: texte(l?.title).trim() || nomDepuisUrl(url), url } : null
}

function pieceFormulaire(f: { formUrl?: string; responseUrl?: string; title?: string } | undefined): PieceJointe | null {
  const url = urlSure(f?.formUrl)
  return url ? { type: 'formulaire', titre: texte(f?.title).trim() || 'Formulaire Google', url } : null
}

/** Supports d'un devoir ou d'un support de cours (Material). */
export function analyserMateriels(liste: unknown): PieceJointe[] {
  if (!Array.isArray(liste)) return []
  const pieces: PieceJointe[] = []
  for (const m of liste as MaterielBrut[]) {
    if (!m || typeof m !== 'object') continue
    const p = pieceDrive(m.driveFile?.driveFile) ?? pieceYoutube(m.youtubeVideo) ?? pieceLien(m.link) ?? pieceFormulaire(m.form)
    if (p) pieces.push(p)
  }
  return pieces
}

/** Pièces jointes du rendu de l'élève (Attachment). */
export function analyserPiecesRendu(liste: unknown): PieceJointe[] {
  if (!Array.isArray(liste)) return []
  const pieces: PieceJointe[] = []
  for (const a of liste as PieceRenduBrute[]) {
    if (!a || typeof a !== 'object') continue
    const p = pieceDrive(a.driveFile) ?? pieceYoutube(a.youTubeVideo) ?? pieceLien(a.link) ?? pieceFormulaire(a.form)
    if (p) pieces.push(p)
  }
  return pieces
}

// ---------- Classes, thèmes, devoirs, supports, rendus ----------

/** Classes actives seulement, dans l'ordre de Classroom. `couleur` : couleur attribuée à chaque identifiant. */
export function analyserClasses(liste: unknown, couleur: (id: string) => string): Matiere[] {
  if (!Array.isArray(liste)) return []
  const vues = new Set<string>()
  const matieres: Matiere[] = []
  for (const c of liste as ClasseBrute[]) {
    if (!c || typeof c.id !== 'string' || !c.id || vues.has(c.id)) continue
    if (c.courseState !== undefined && c.courseState !== 'ACTIVE') continue
    vues.add(c.id)
    matieres.push({
      id: c.id,
      nom: texte(c.name).trim() || 'Classe sans nom',
      section: texteOuNull(c.section)?.trim() ?? null,
      couleur: couleur(c.id),
      lien: urlSure(c.alternateLink),
      professeurs: []
    })
  }
  return matieres
}

/** Noms des professeurs d'une classe : le propriétaire du cours d'abord, puis l'ordre de l'API, sans doublon. */
export function analyserProfesseurs(liste: unknown, proprietaire: string | undefined): string[] {
  if (!Array.isArray(liste)) return []
  const noms: string[] = []
  const valides = (liste as ProfesseurBrut[]).filter((p) => !!p && typeof p === 'object')
  const premiers = valides.filter((p) => proprietaire !== undefined && p.userId === proprietaire)
  for (const p of [...premiers, ...valides.filter((x) => !premiers.includes(x))]) {
    const n = p.profile?.name
    const nom = texte(n?.fullName).trim() || [texte(n?.givenName).trim(), texte(n?.familyName).trim()].filter(Boolean).join(' ')
    if (nom && !noms.includes(nom)) noms.push(nom)
  }
  return noms
}

export function analyserThemes(liste: unknown, matiereId: string): Theme[] {
  if (!Array.isArray(liste)) return []
  const themes: Theme[] = []
  for (const t of liste as ThemeBrut[]) {
    if (!t || typeof t.topicId !== 'string' || !t.topicId) continue
    themes.push({ id: t.topicId, matiereId, nom: texte(t.name).trim() || 'Rubrique sans nom', ordre: themes.length })
  }
  return themes
}

const GENRES: Record<string, GenreDevoir> = {
  ASSIGNMENT: 'devoir',
  SHORT_ANSWER_QUESTION: 'question',
  MULTIPLE_CHOICE_QUESTION: 'qcm'
}

const STATUTS: Record<string, StatutRendu> = {
  NEW: 'nouveau',
  CREATED: 'nouveau',
  TURNED_IN: 'rendu',
  RETURNED: 'retourne',
  RECLAIMED_BY_STUDENT: 'repris'
}

export function analyserRendu(r: RenduBrut): RenduDevoir {
  return {
    statut: STATUTS[r.state ?? ''] ?? 'nouveau',
    enRetard: r.late === true,
    note: typeof r.assignedGrade === 'number' && Number.isFinite(r.assignedGrade) ? r.assignedGrade : null,
    piecesJointes: analyserPiecesRendu(r.assignmentSubmission?.attachments),
    lien: urlSure(r.alternateLink)
  }
}

/** Rendus de l'élève indexés par identifiant de devoir (le plus récent gagne s'il y en a plusieurs). */
export function indexerRendus(liste: unknown): Map<string, RenduDevoir> {
  const index = new Map<string, RenduDevoir>()
  if (!Array.isArray(liste)) return index
  for (const r of liste as RenduBrut[]) {
    if (!r || typeof r.courseWorkId !== 'string' || !r.courseWorkId) continue
    index.set(r.courseWorkId, analyserRendu(r))
  }
  return index
}

/** Devoirs publiés d'une classe, avec le rendu de l'élève quand il existe. */
export function analyserDevoirs(liste: unknown, matiereId: string, rendus: Map<string, RenduDevoir>): Devoir[] {
  if (!Array.isArray(liste)) return []
  const devoirs: Devoir[] = []
  const vus = new Set<string>()
  for (const d of liste as DevoirBrut[]) {
    if (!d || typeof d.id !== 'string' || !d.id || vus.has(d.id)) continue
    if (d.state !== undefined && d.state !== 'PUBLISHED') continue
    vus.add(d.id)
    const { echeance, avecHeure } = echeanceMs(d.dueDate, d.dueTime)
    const creation = dateMs(d.creationTime)
    devoirs.push({
      id: d.id,
      matiereId,
      titre: texte(d.title).trim() || 'Devoir sans titre',
      description: texte(d.description).trim(),
      echeance,
      echeanceHeure: avecHeure,
      creation,
      miseAJour: dateMs(d.updateTime) || creation,
      genre: GENRES[d.workType ?? ''] ?? 'devoir',
      points: typeof d.maxPoints === 'number' && d.maxPoints > 0 ? d.maxPoints : null,
      themeId: texteOuNull(d.topicId),
      piecesJointes: analyserMateriels(d.materials),
      lien: urlSure(d.alternateLink),
      rendu: rendus.get(d.id) ?? null
    })
  }
  return devoirs
}

export function analyserSupports(liste: unknown, matiereId: string): Support[] {
  if (!Array.isArray(liste)) return []
  const supports: Support[] = []
  const vus = new Set<string>()
  for (const s of liste as SupportBrut[]) {
    if (!s || typeof s.id !== 'string' || !s.id || vus.has(s.id)) continue
    if (s.state !== undefined && s.state !== 'PUBLISHED') continue
    vus.add(s.id)
    const creation = dateMs(s.creationTime)
    supports.push({
      id: s.id,
      matiereId,
      titre: texte(s.title).trim() || 'Support sans titre',
      description: texte(s.description).trim(),
      themeId: texteOuNull(s.topicId),
      creation,
      miseAJour: dateMs(s.updateTime) || creation,
      piecesJointes: analyserMateriels(s.materials),
      lien: urlSure(s.alternateLink)
    })
  }
  return supports
}

// ---------- Adresses ouvrables depuis le rendu ----------

/**
 * Fichiers Drive et adresses présents dans les données : le rendu ne peut ouvrir (lecteur ou navigateur) que ceux-là.
 * Les adresses repérées dans les descriptions sont gardées telles que `decouperLiens` les découpe.
 */
export function adressesConnues(d: DonneesCours): { drive: Set<string>; dossiers: Set<string>; liens: Set<string> } {
  const drive = new Set<string>()
  const dossiers = new Set<string>()
  const liens = new Set<string>()
  const ajouterPieces = (pieces: PieceJointe[]): void => {
    for (const p of pieces) {
      liens.add(p.url)
      if (p.driveId) drive.add(p.driveId)
      if (p.driveId && p.type === 'dossier') dossiers.add(p.driveId)
    }
  }
  const ajouterLien = (url: string | null): void => {
    if (url) liens.add(url)
  }
  for (const m of d.matieres) ajouterLien(m.lien)
  for (const x of [...d.devoirs, ...d.supports]) {
    ajouterLien(x.lien)
    ajouterPieces(x.piecesJointes)
    for (const u of extraireLiens(x.description)) liens.add(u)
  }
  for (const dv of d.devoirs) {
    if (!dv.rendu) continue
    ajouterLien(dv.rendu.lien)
    ajouterPieces(dv.rendu.piecesJointes)
  }
  return { drive, dossiers, liens }
}
