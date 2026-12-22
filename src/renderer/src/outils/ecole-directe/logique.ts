/**
 * Fenêtre École Directe (J6) : logique d'affichage pure (aucun React, aucun window), testée dans logique.test.ts.
 * Dates : « AAAA-MM-JJ » pour un jour, « AAAA-MM-JJTHH:MM:SS » en heure locale pour un cours (contrat shared/ecoledirecte).
 */
import type {
  CoursED,
  DonneesED,
  EtatED,
  EvenementVieScolaireED,
  MoyenneMatiereED,
  NoteED,
  PeriodeED
} from '../../../../shared/ecoledirecte'

// ---------------------------------------------------------------------------------------------------------------------
// Vue à afficher selon l'état
// ---------------------------------------------------------------------------------------------------------------------

/**
 * - `chargement` : on ne sait encore rien (premier appel en cours) ;
 * - `indisponible` : window.cartable.ecoleDirecte absent ou en panne, et rien en cache ;
 * - `non_connecte` : aucun compte (ou double authentification / erreur de connexion) et rien en cache ;
 * - `attente` : connecté mais pas encore de données (première actualisation en cours ou ratée) ;
 * - `donnees` : on a des données (éventuellement anciennes, avec un bandeau d'erreur au-dessus).
 */
export type VueED = 'chargement' | 'indisponible' | 'non_connecte' | 'attente' | 'donnees'

export function vueED(etat: EtatED | null, donnees: DonneesED | null, apiDisponible: boolean, etatLu: boolean): VueED {
  if (donnees) return 'donnees'
  if (!apiDisponible) return 'indisponible'
  if (!etatLu) return 'chargement'
  if (!etat) return 'indisponible'
  if (etat.phase === 'connecte') return 'attente'
  if (etat.phase === 'connexion') return 'chargement'
  return 'non_connecte'
}

/** Faut-il lancer l'actualisation d'ouverture ? (une seule fois, et seulement si une session est possible) */
export function doitActualiserALOuverture(etat: EtatED | null, dejaFait: boolean): boolean {
  return !dejaFait && etat?.phase === 'connecte'
}

/**
 * Faut-il oublier les données affichées ? Oui après « Déconnecter » (phase `non_configure`) ou quand un autre compte
 * apparaît (nom d'élève différent) : la fenêtre ne doit jamais montrer les données de l'ancien compte.
 */
export function doitOublierDonnees(avant: EtatED | null, apres: EtatED): boolean {
  if (apres.phase === 'non_configure') return true
  const a = avant?.compte?.nom
  const b = apres.compte?.nom
  return Boolean(a && b && a !== b)
}

/** Message du cas « non connecté », selon la phase. */
export function messageNonConnecte(etat: EtatED | null): { titre: string; detail: string } {
  switch (etat?.phase) {
    case 'double_auth':
      return {
        titre: 'École Directe attend ta réponse',
        detail: 'Réponds à la question de sécurité dans Paramètres → Connecteurs → École Directe, puis reviens ici.'
      }
    case 'erreur':
      return {
        titre: 'Connexion à École Directe impossible',
        detail: 'Vérifie ton identifiant et ton mot de passe dans Paramètres → Connecteurs → École Directe.'
      }
    default:
      return {
        titre: 'Connecte ton compte École Directe',
        detail: 'Saisis ton identifiant et ton mot de passe dans Paramètres → Connecteurs → École Directe : ils restent chiffrés sur ce PC.'
      }
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Nombres et dates à la française
// ---------------------------------------------------------------------------------------------------------------------

/** 15.5 → « 15,5 » ; 12.333 → « 12,33 » ; null → « – ». */
export function formaterNombre(n: number | null | undefined, decimales = 2): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '–'
  const arrondi = Math.round(n * 10 ** decimales) / 10 ** decimales
  return String(arrondi).replace('.', ',').replace('-', '−')
}

/** Jour « AAAA-MM-JJ » (ou début d'un ISO) → Date locale à minuit ; null si illisible. */
export function lireJour(jour: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(jour)
  if (!m) return null
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  return Number.isNaN(d.getTime()) ? null : d
}

/** ISO local « AAAA-MM-JJTHH:MM(:SS) » → Date locale ; null si illisible. */
export function lireHeure(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/.exec(iso)
  if (!m) return lireJour(iso)
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6] ?? 0))
  return Number.isNaN(d.getTime()) ? null : d
}

const deux = (n: number): string => String(n).padStart(2, '0')

/** Date locale → « AAAA-MM-JJ ». */
export function cleJour(d: Date): string {
  return `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}`
}

export function ajouterJours(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
}

/** Lundi (minuit) de la semaine qui contient `d`. */
export function lundiDe(d: Date): Date {
  const decalage = (d.getDay() + 6) % 7
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - decalage)
}

const JOURS_COURTS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.']
const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi']
const MOIS_COURTS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']

/** « lun. 21 déc. » */
export function jourCourt(d: Date): string {
  return `${JOURS_COURTS[d.getDay()]} ${d.getDate()} ${MOIS_COURTS[d.getMonth()]}`
}

/** « 21 déc. » à partir de « AAAA-MM-JJ » (texte brut si illisible). */
export function dateCourte(jour: string): string {
  const d = lireJour(jour)
  return d ? `${d.getDate()} ${MOIS_COURTS[d.getMonth()]}` : jour
}

/** « lundi 21 déc. » à partir de « AAAA-MM-JJ ». */
export function dateLongue(jour: string): string {
  const d = lireJour(jour)
  return d ? `${JOURS[d.getDay()]} ${d.getDate()} ${MOIS_COURTS[d.getMonth()]}` : jour
}

const JOURS_LONGS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi']
const MOIS_LONGS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']

/** « 08:10 » → 10 ; « 01:05 » → 65 ; null si ce n'est pas une durée HH:MM. */
function minutesDe(texte: string | null | undefined): number | null {
  const m = /^\s*(\d{1,2}):(\d{2})\s*$/.exec(texte ?? '')
  return m ? Number(m[1]) * 60 + Number(m[2]) : null
}
const enMinutes = (n: number): string => (n < 60 ? `${n} minute${n > 1 ? 's' : ''}` : `${Math.floor(n / 60)} h${n % 60 ? ` ${String(n % 60).padStart(2, '0')}` : ''}`)
/** « 08:00 » → « 8 h 00 ». */
const heureLisible = (hhmm: string): string => {
  const [h, m] = hhmm.split(':')
  return `${Number(h)} h ${m}`
}

/** Titre d'une absence ou d'un retard : « Retard de 10 minutes », « Absence d'une demi-journée ». */
export function titreVie(e: EvenementVieScolaireED): string {
  if (e.type !== 'absence' && e.type !== 'retard') return e.libelle || NOMS_TYPES_VIE[e.type]
  const nom = e.type === 'retard' ? 'Retard' : 'Absence'
  const brut = e.duree ?? e.libelle
  const minutes = minutesDe(brut)
  if (minutes !== null && minutes > 0) return `${nom} de ${enMinutes(minutes)}`
  const demi = /(\d+)\s*demi-journ/i.exec(brut ?? '')
  if (demi) return Number(demi[1]) === 1 ? `${nom} d’une demi-journée` : `${nom} de ${demi[1]} demi-journées`
  const jours = /(\d+)\s*jour/i.exec(brut ?? '')
  if (jours) return Number(jours[1]) === 1 ? `${nom} d’une journée` : `${nom} de ${jours[1]} jours`
  return nom
}

/**
 * Quand : « le mardi 8 décembre à 8 h 00 (8 h 00 – 8 h 10) ». Fin calculée avec la durée d'un retard si École Directe
 * ne la donne pas ; sans heure, seulement le jour.
 */
export function quandVie(e: EvenementVieScolaireED): string {
  const d = lireJour(e.date)
  const jour = d ? `le ${JOURS_LONGS[d.getDay()]} ${d.getDate()} ${MOIS_LONGS[d.getMonth()]}` : e.date
  const debut = e.heureDebut ?? null
  if (!debut || (e.type !== 'absence' && e.type !== 'retard')) return jour
  let fin = e.heureFin ?? null
  const duree = minutesDe(e.duree)
  if (!fin && duree !== null) {
    const total = (minutesDe(debut) ?? 0) + duree
    fin = `${String(Math.floor(total / 60) % 24).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
  }
  return `${jour} à ${heureLisible(debut)}${fin && fin !== debut ? ` (${heureLisible(debut)} – ${heureLisible(fin)})` : ''}`
}

/** « 8h00 », « 13h30 » */
export function heure(d: Date): string {
  return `${d.getHours()}h${deux(d.getMinutes())}`
}

/** « Semaine du 21 au 26 déc. » / « Semaine du 28 déc. au 2 janv. » */
export function libelleSemaine(lundi: Date, nbJours: number): string {
  const fin = ajouterJours(lundi, nbJours - 1)
  const memeMois = fin.getMonth() === lundi.getMonth()
  const debut = memeMois ? String(lundi.getDate()) : `${lundi.getDate()} ${MOIS_COURTS[lundi.getMonth()]}`
  return `Semaine du ${debut} au ${fin.getDate()} ${MOIS_COURTS[fin.getMonth()]}`
}

/** « à l'instant », « il y a 4 min », « il y a 2 h », « hier à 18h05 », « le 12 déc. à 9h00 ». */
export function depuis(iso: string | null, maintenant: Date): string {
  if (!iso) return 'jamais actualisé'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return 'date inconnue'
  const secondes = Math.round((maintenant.getTime() - d.getTime()) / 1000)
  if (secondes < 60) return 'à l’instant'
  const minutes = Math.floor(secondes / 60)
  if (minutes < 60) return `il y a ${minutes} min`
  if (cleJour(d) === cleJour(maintenant)) return `il y a ${Math.floor(minutes / 60)} h`
  if (cleJour(d) === cleJour(ajouterJours(maintenant, -1))) return `hier à ${heure(d)}`
  return `le ${d.getDate()} ${MOIS_COURTS[d.getMonth()]} à ${heure(d)}`
}

/** Initiales de l'élève pour la pastille (« Camille Exemple » → « CE »). */
export function initiales(nom: string): string {
  const mots = nom.trim().split(/[\s-]+/).filter(Boolean)
  if (mots.length === 0) return '?'
  const lettres = mots.length === 1 ? mots[0].slice(0, 2) : mots[0][0] + mots[mots.length - 1][0]
  return lettres.toUpperCase()
}

// ---------------------------------------------------------------------------------------------------------------------
// Notes
// ---------------------------------------------------------------------------------------------------------------------

/** Période affichée par défaut : celle qui contient aujourd'hui, sinon la dernière non clôturée, sinon la dernière. */
export function periodeParDefaut(periodes: PeriodeED[], aujourdhui: Date): string | null {
  if (periodes.length === 0) return null
  const jour = cleJour(aujourdhui)
  const enCours = periodes.find((p) => p.debut.slice(0, 10) <= jour && jour <= p.fin.slice(0, 10))
  if (enCours) return enCours.id
  const ouvertes = periodes.filter((p) => !p.cloturee)
  return (ouvertes[ouvertes.length - 1] ?? periodes[periodes.length - 1]).id
}

/**
 * Période « Année » : nom qui contient « année » / « annuel », identifiant terminé par Z (convention École Directe), ou
 * dates qui couvrent toutes les autres périodes (au moins deux). Les notes portent le code d'un trimestre : la période
 * annuelle regroupe donc les notes de toutes les périodes.
 */
export function estPeriodeAnnuelle(p: PeriodeED, periodes: PeriodeED[]): boolean {
  if (/ann[ée]e|annuel/i.test(p.nom) || /Z$/i.test(p.id)) return true
  const autres = periodes.filter((x) => x.id !== p.id)
  if (autres.length < 2 || !p.debut || !p.fin) return false
  return autres.every((x) => x.debut && x.fin && p.debut.slice(0, 10) <= x.debut.slice(0, 10) && x.fin.slice(0, 10) <= p.fin.slice(0, 10))
}

/** Notes d'une période (toutes les notes de l'année pour une période annuelle). */
export function notesDePeriode(donnees: Pick<DonneesED, 'notes'> & { periodes?: PeriodeED[] }, periode: string): NoteED[] {
  const p = donnees.periodes?.find((x) => x.id === periode)
  if (p && donnees.periodes && estPeriodeAnnuelle(p, donnees.periodes)) return donnees.notes.slice()
  return donnees.notes.filter((n) => n.periode === periode)
}

/** Note ramenée sur 20 (null si non numérique ou barème nul). */
export function surVingt(note: Pick<NoteED, 'valeur' | 'sur'>): number | null {
  if (note.valeur === null || !Number.isFinite(note.valeur) || !(note.sur > 0)) return null
  return (note.valeur / note.sur) * 20
}

/** La note compte-t-elle dans une moyenne ? */
export function noteComptee(note: NoteED): boolean {
  return !note.nonSignificative && note.coef > 0 && surVingt(note) !== null
}

/** Moyenne pondérée sur 20 des notes qui comptent ; null s'il n'y en a aucune. */
export function moyennePonderee(notes: NoteED[]): number | null {
  let somme = 0
  let poids = 0
  for (const n of notes) {
    if (!noteComptee(n)) continue
    somme += (surVingt(n) as number) * n.coef
    poids += n.coef
  }
  return poids > 0 ? somme / poids : null
}

export type Tendance = 'hausse' | 'baisse' | 'stable' | 'aucune'

/** Seuil (points sur 20) en dessous duquel l'écart est considéré comme stable. */
export const SEUIL_TENDANCE = 0.5

/**
 * Évolution simple : dernière note (sur 20) comparée à la moyenne pondérée des précédentes.
 * Il faut au moins deux notes qui comptent.
 */
export function tendance(notesChronologiques: NoteED[]): Tendance {
  const comptees = notesChronologiques.filter(noteComptee)
  if (comptees.length < 2) return 'aucune'
  const derniere = surVingt(comptees[comptees.length - 1]) as number
  const avant = moyennePonderee(comptees.slice(0, -1)) as number
  const ecart = derniere - avant
  if (ecart > SEUIL_TENDANCE) return 'hausse'
  if (ecart < -SEUIL_TENDANCE) return 'baisse'
  return 'stable'
}

/** Points (sur 20) des notes qui comptent, dans l'ordre chronologique (pour la petite courbe). */
export function pointsEvolution(notesChronologiques: NoteED[]): number[] {
  return notesChronologiques.filter(noteComptee).map((n) => surVingt(n) as number)
}

/**
 * Tracé SVG (attribut `d`) d'une petite courbe dans une boîte largeur × hauteur, échelle fixe 0 → 20 ;
 * chaîne vide s'il y a moins de deux points.
 */
export function traceCourbe(points: number[], largeur: number, hauteur: number, marge = 2): string {
  if (points.length < 2) return ''
  const h = hauteur - 2 * marge
  const pas = (largeur - 2 * marge) / (points.length - 1)
  return points
    .map((p, i) => {
      const borne = Math.max(0, Math.min(20, p))
      const x = marge + i * pas
      const y = marge + h - (borne / 20) * h
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`
    })
    .join(' ')
}

/** Position (0 → 1) d'une valeur sur 20 dans la jauge min–max (bornée). */
export function positionJauge(valeur: number | null): number | null {
  if (valeur === null || !Number.isFinite(valeur)) return null
  return Math.max(0, Math.min(1, valeur / 20))
}

export interface LigneMatiere {
  codeMatiere: string
  matiere: string
  eleve: number | null
  /** La moyenne de l'élève a été calculée par Cartable (École Directe ne la donnait pas). */
  eleveCalculee: boolean
  classe: number | null
  min: number | null
  max: number | null
  coef: number
  professeurs: string[]
  /** Notes de la matière sur la période, de la plus récente à la plus ancienne. */
  notes: NoteED[]
  tendance: Tendance
  points: number[]
}

const parDate = (a: NoteED, b: NoteED): number => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id.localeCompare(b.id))

/**
 * Matières d'une période : les moyennes données par École Directe (dans leur ordre), complétées des matières qui n'ont
 * que des notes (moyenne calculée). Une matière sans moyenne ni note n'est pas affichée.
 */
export function matieresDePeriode(donnees: Pick<DonneesED, 'notes' | 'moyennes'> & { periodes?: PeriodeED[] }, periode: string): LigneMatiere[] {
  const notesPeriode = notesDePeriode(donnees, periode)
  const parMatiere = new Map<string, NoteED[]>()
  for (const n of notesPeriode) {
    const liste = parMatiere.get(n.codeMatiere)
    if (liste) liste.push(n)
    else parMatiere.set(n.codeMatiere, [n])
  }

  const lignes: LigneMatiere[] = []
  const vues = new Set<string>()
  const construire = (code: string, nom: string, moyenne: MoyenneMatiereED | null): LigneMatiere => {
    const chrono = (parMatiere.get(code) ?? []).slice().sort(parDate)
    const calculee = moyenne?.eleve === null || moyenne?.eleve === undefined
    return {
      codeMatiere: code,
      matiere: nom,
      eleve: calculee ? moyennePonderee(chrono) : (moyenne?.eleve ?? null),
      eleveCalculee: calculee && moyennePonderee(chrono) !== null,
      classe: moyenne?.classe ?? null,
      min: moyenne?.min ?? null,
      max: moyenne?.max ?? null,
      coef: moyenne?.coef ?? 1,
      professeurs: moyenne?.professeurs ?? [],
      notes: chrono.slice().reverse(),
      tendance: tendance(chrono),
      points: pointsEvolution(chrono)
    }
  }

  for (const m of donnees.moyennes) {
    if (m.periode !== periode || vues.has(m.codeMatiere)) continue
    vues.add(m.codeMatiere)
    const ligne = construire(m.codeMatiere, m.matiere, m)
    if (ligne.eleve === null && ligne.classe === null && ligne.notes.length === 0) continue
    lignes.push(ligne)
  }
  const restantes = [...parMatiere.keys()].filter((c) => !vues.has(c))
  restantes.sort((a, b) => (parMatiere.get(a)?.[0].matiere ?? a).localeCompare(parMatiere.get(b)?.[0].matiere ?? b, 'fr'))
  for (const code of restantes) {
    lignes.push(construire(code, parMatiere.get(code)?.[0].matiere ?? code, null))
  }
  return lignes
}

export interface ResumePeriode {
  generale: number | null
  /** Moyenne générale calculée par Cartable (moyenne des matières pondérée par leur coef). */
  generaleCalculee: boolean
  classe: number | null
  nbNotes: number
  /** Moyenne générale cumulée après chaque note, dans l'ordre chronologique (évolution de la période). */
  points: number[]
  tendance: Tendance
}

export function resumePeriode(donnees: Pick<DonneesED, 'notes' | 'moyennes' | 'periodes'>, periode: string): ResumePeriode {
  const p = donnees.periodes.find((x) => x.id === periode)
  const lignes = matieresDePeriode(donnees, periode)
  let generale = p?.moyenneGenerale ?? null
  let calculee = false
  if (generale === null) {
    let somme = 0
    let poids = 0
    for (const l of lignes) {
      if (l.eleve === null || !(l.coef > 0)) continue
      somme += l.eleve * l.coef
      poids += l.coef
    }
    generale = poids > 0 ? somme / poids : null
    calculee = generale !== null
  }
  const chrono = notesDePeriode(donnees, periode).sort(parDate)
  const points: number[] = []
  const vus: NoteED[] = []
  for (const n of chrono) {
    vus.push(n)
    if (!noteComptee(n)) continue
    const m = moyennePonderee(vus)
    if (m !== null) points.push(m)
  }
  let t: Tendance = 'aucune'
  if (points.length >= 2) {
    const ecart = points[points.length - 1] - points[points.length - 2]
    t = ecart > 0.1 ? 'hausse' : ecart < -0.1 ? 'baisse' : 'stable'
  }
  return { generale, generaleCalculee: calculee, classe: p?.moyenneClasse ?? null, nbNotes: chrono.length, points, tendance: t }
}

// ---------------------------------------------------------------------------------------------------------------------
// Emploi du temps
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Palette des matières sans couleur École Directe : teintes posées autour de l'accent, lisibles sur le graphite, sans
 * rouge, orange ni vert vif (réservés à l'état).
 */
export const PALETTE_MATIERES = ['#5874a8', '#7566c4', '#bf5d8c', '#36958c', '#3a8cbd', '#9b62bd', '#6d7b94', '#65808a', '#a0866a', '#4f8fa8']

/** Couleur d'un cours : celle d'École Directe si elle est valide, sinon une teinte stable dérivée du code matière. */
export function couleurMatiere(cours: Pick<CoursED, 'couleur' | 'codeMatiere' | 'matiere'>): string {
  if (cours.couleur && /^#[0-9a-f]{6}$/i.test(cours.couleur)) return cours.couleur.toLowerCase()
  const cle = cours.codeMatiere || cours.matiere || '?'
  let h = 0
  for (let i = 0; i < cle.length; i++) h = (h * 31 + cle.charCodeAt(i)) >>> 0
  return PALETTE_MATIERES[h % PALETTE_MATIERES.length]
}

/**
 * Couleur d'une matière des notes : celle de ses cours dans l'emploi du temps (même teinte d'un onglet à l'autre), sinon
 * la teinte stable dérivée du code.
 */
export function couleurNotes(edt: Pick<CoursED, 'couleur' | 'codeMatiere' | 'matiere'>[], codeMatiere: string, matiere: string): string {
  const c = edt.find((x) => x.codeMatiere === codeMatiere && x.couleur && /^#[0-9a-f]{6}$/i.test(x.couleur))
  return c ? couleurMatiere(c) : couleurMatiere({ couleur: null, codeMatiere, matiere })
}

export interface CoursPlace {
  cours: CoursED
  /** Position verticale dans la colonne du jour, en fraction (0 → 1) de la plage horaire. */
  haut: number
  hauteur: number
  /** Colonne et nombre de colonnes quand des cours se chevauchent (cours remplacé + remplaçant…). */
  colonne: number
  colonnes: number
  couleur: string
  debut: Date
  fin: Date
}

export interface JourSemaine {
  jour: Date
  cle: string
  cours: CoursPlace[]
}

export interface SemaineAffichee {
  lundi: Date
  jours: JourSemaine[]
  /** Plage horaire affichée, en minutes depuis minuit (8 h 00 → 18 h 10 par défaut). */
  debutMin: number
  finMin: number
  /** Heures pleines à étiqueter dans la plage (8, 9, … 18). */
  heures: number[]
  vide: boolean
}

/** Plage par défaut d'une journée de lycée ; élargie si un cours en sort. */
export const PLAGE_DEFAUT = { debut: 8 * 60, fin: 18 * 60 + 10 } as const
/** Au-delà, ce n'est pas un cours (journée entière, congés) : il ne doit pas étirer la grille jusqu'à minuit. */
const DUREE_MAX_COURS_MIN = 10 * 60
const minutesDuJour = (d: Date): number => d.getHours() * 60 + d.getMinutes()

/**
 * Semaine à afficher : lundi → vendredi (samedi si un cours tombe le samedi, dimanche de même), cours triés et placés,
 * chevauchements répartis en colonnes.
 */
export function semaine(cours: CoursED[], lundi: Date): SemaineAffichee {
  const debutSemaine = lundiDe(lundi)
  const finSemaine = ajouterJours(debutSemaine, 7)
  const lus: { c: CoursED; debut: Date; fin: Date }[] = []
  for (const c of cours) {
    const debut = lireHeure(c.debut)
    const fin = lireHeure(c.fin)
    if (!debut || !fin || fin <= debut) continue
    if (debut < debutSemaine || debut >= finSemaine) continue
    lus.push({ c, debut, fin })
  }

  let debutMin: number = PLAGE_DEFAUT.debut
  let finMin: number = PLAGE_DEFAUT.fin
  for (const { debut, fin } of lus) {
    if (fin.getTime() - debut.getTime() > DUREE_MAX_COURS_MIN * 60_000 || cleJour(fin) !== cleJour(debut)) continue
    // Un vrai cours hors de la plage l'élargit, à l'heure pleine près.
    debutMin = Math.min(debutMin, Math.floor(minutesDuJour(debut) / 60) * 60)
    finMin = Math.max(finMin, Math.ceil(minutesDuJour(fin) / 60) * 60)
  }
  const duree = finMin - debutMin
  const heures: number[] = []
  for (let h = Math.ceil(debutMin / 60); h * 60 <= finMin; h++) heures.push(h)

  let nbJours = 5
  for (const { debut } of lus) {
    const j = (debut.getDay() + 6) % 7
    if (j >= nbJours) nbJours = j + 1
  }

  const jours: JourSemaine[] = []
  for (let i = 0; i < nbJours; i++) {
    const jour = ajouterJours(debutSemaine, i)
    const cle = cleJour(jour)
    const duJour = lus
      .filter((x) => cleJour(x.debut) === cle)
      .sort((a, b) => a.debut.getTime() - b.debut.getTime() || a.fin.getTime() - b.fin.getTime())
    jours.push({ jour, cle, cours: placer(duJour, debutMin, duree) })
  }
  return { lundi: debutSemaine, jours, debutMin, finMin, heures, vide: lus.length === 0 }
}

function placer(duJour: { c: CoursED; debut: Date; fin: Date }[], debutMin: number, duree: number): CoursPlace[] {
  const places: CoursPlace[] = []
  // Groupes de cours qui se chevauchent : chacun reçoit la première colonne libre, puis tout le groupe partage le
  // même nombre de colonnes.
  let groupe: CoursPlace[] = []
  let finGroupe = 0
  let finsColonnes: number[] = []
  const clore = (): void => {
    const n = Math.max(1, finsColonnes.length)
    for (const p of groupe) p.colonnes = n
    groupe = []
    finsColonnes = []
  }
  for (const { c, debut, fin } of duJour) {
    if (groupe.length > 0 && debut.getTime() >= finGroupe) clore()
    let colonne = finsColonnes.findIndex((f) => f <= debut.getTime())
    if (colonne === -1) {
      colonne = finsColonnes.length
      finsColonnes.push(fin.getTime())
    } else finsColonnes[colonne] = fin.getTime()
    finGroupe = Math.max(groupe.length === 0 ? 0 : finGroupe, fin.getTime())
    const minutesDebut = minutesDuJour(debut) - debutMin
    const minutesFin = cleJour(fin) !== cleJour(debut) ? duree : minutesDuJour(fin) - debutMin
    const p: CoursPlace = {
      cours: c,
      haut: Math.max(0, minutesDebut / duree),
      hauteur: Math.max(0.01, (Math.min(duree, minutesFin) - Math.max(0, minutesDebut)) / duree),
      colonne,
      colonnes: 1,
      couleur: couleurMatiere(c),
      debut,
      fin
    }
    groupe.push(p)
    places.push(p)
  }
  clore()
  return places
}

/**
 * Semaines couvertes par le cache (`DonneesED.edt` = semaine courante et suivante, à la date de `majLe`) : clés des
 * lundis. Une semaine hors de cet ensemble se demande à `ecoleDirecte.edt(debut, fin)`.
 */
export function semainesDuCache(donnees: Pick<DonneesED, 'majLe' | 'edt'> | null): Set<string> {
  const cles = new Set<string>()
  if (!donnees) return cles
  const maj = new Date(donnees.majLe)
  if (!Number.isNaN(maj.getTime())) {
    const lundi = lundiDe(maj)
    cles.add(cleJour(lundi))
    cles.add(cleJour(ajouterJours(lundi, 7)))
  }
  for (const c of donnees.edt) {
    const d = lireHeure(c.debut)
    if (d) cles.add(cleJour(lundiDe(d)))
  }
  return cles
}

/** Bornes (AAAA-MM-JJ, inclus) à demander à `ecoleDirecte.edt` pour la semaine d'un lundi. */
export function bornesSemaine(lundi: Date): { debut: string; fin: string } {
  return { debut: cleJour(lundi), fin: cleJour(ajouterJours(lundi, 6)) }
}

/** Libellé d'état d'un cours (pour l'étiquette et l'accessibilité). */
export function etatCours(c: Pick<CoursED, 'annule' | 'modifie'>): 'annule' | 'modifie' | 'normal' {
  if (c.annule) return 'annule'
  if (c.modifie) return 'modifie'
  return 'normal'
}

// ---------------------------------------------------------------------------------------------------------------------
// Vie scolaire
// ---------------------------------------------------------------------------------------------------------------------

export type FiltreVie = 'tout' | 'absence' | 'retard' | 'sanction' | 'encouragement'

export interface CompteursVie {
  absences: number
  absencesNonJustifiees: number
  retards: number
  retardsNonJustifies: number
  sanctions: number
  encouragements: number
  autres: number
}

export function compteursVie(evenements: EvenementVieScolaireED[]): CompteursVie {
  const c: CompteursVie = { absences: 0, absencesNonJustifiees: 0, retards: 0, retardsNonJustifies: 0, sanctions: 0, encouragements: 0, autres: 0 }
  for (const e of evenements) {
    if (e.type === 'absence') {
      c.absences++
      if (e.justifie === false) c.absencesNonJustifiees++
    } else if (e.type === 'retard') {
      c.retards++
      if (e.justifie === false) c.retardsNonJustifies++
    } else if (e.type === 'sanction') c.sanctions++
    else if (e.type === 'encouragement') c.encouragements++
    else c.autres++
  }
  return c
}

/** Événements filtrés, du plus récent au plus ancien. */
export function evenementsFiltres(evenements: EvenementVieScolaireED[], filtre: FiltreVie): EvenementVieScolaireED[] {
  return evenements
    .filter((e) => filtre === 'tout' || e.type === filtre)
    .slice()
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.id.localeCompare(b.id)))
}

/** Pastille « Justifiée » / « Non justifiée » (accordée au type), ou null si la notion ne s'applique pas. */
export function libelleJustification(e: Pick<EvenementVieScolaireED, 'type' | 'justifie'>): { texte: string; justifie: boolean } | null {
  if (e.justifie === null) return null
  const feminin = e.type === 'absence'
  if (e.justifie) return { texte: feminin ? 'Justifiée' : 'Justifié', justifie: true }
  return { texte: feminin ? 'Non justifiée' : 'Non justifié', justifie: false }
}

export const NOMS_TYPES_VIE: Record<EvenementVieScolaireED['type'], string> = {
  absence: 'Absence',
  retard: 'Retard',
  sanction: 'Sanction',
  encouragement: 'Encouragement',
  autre: 'Autre'
}

/** Petite aide pour les tests et la vue : période par id. */
export function trouverPeriode(periodes: PeriodeED[], id: string | null): PeriodeED | null {
  return periodes.find((p) => p.id === id) ?? null
}
