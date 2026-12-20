import type { Actualite } from '../../shared/actualites'

/**
 * Détection « professeur absent » dans les mails (jalon J6) : ces annonces arrivent par mail, pas par l'emploi du
 * temps (mot de Louis). Heuristique simple sur l'objet et le début du message (extrait Gmail), logique pure testée
 * par profAbsent.test.ts avec des exemples écrits à la main (noms inventés).
 *
 * 1. Exclusions d'abord (elles gagnent toujours) : absence d'un élève ou de « ton / votre enfant », justificatifs,
 *    « tes absences », réponses automatiques (« absent du bureau »).
 * 2. Annonce sûre : « ne sera pas assuré », « cours annulé », « pas cours », « absence de M. X », « M. X sera absent »,
 *    « le professeur de … est absent »…
 * 3. Annonce faible (« je serai absent », « absente » seul) : retenue seulement si le texte parle aussi de cours.
 * Titre court : le professeur et le jour quand on les trouve (« Mme Durand absente vendredi »).
 */

/** Mails pris en compte : les 14 derniers jours. */
export const JOURS_DETECTION = 14
/** Début du message lu (l'extrait Gmail fait déjà ~200 caractères). */
const LONGUEUR_DEBUT = 400

export interface MailAnalyse {
  /** Identifiant du fil Gmail (cible du clic). */
  id: string
  objet: string
  /** Début du message (extrait). */
  extrait: string
  /** Date du mail (ms). */
  date: number
}

export interface AbsenceDetectee {
  professeur: string | null
  matiere: string | null
  jour: string | null
  titre: string
}

/** Minuscules sans accents, apostrophes droites, espaces simples. */
export function normaliser(t: string): string {
  return t
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’`´]/g, "'")
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

const TITRE_CIVIL = "(?:m\\.?|mr\\.?|mme|mlle|monsieur|madame|mademoiselle)"
const ENSEIGNANT = '(?:professeure?s?|profs?|enseignante?s?)'

const EXCLUSIONS: RegExp[] = [
  /absences? (?:de |d')(?:votre|ton|ta|son|sa|vos|tes) (?:enfant|fils|fille)/,
  /(?:votre|ton|ta) (?:enfant|fils|fille) (?:a ete|est|etait|sera) (?:absent|en retard)/,
  /absences? (?:de l'|d'un |d'une |des |de |du )?eleves?\b/,
  /\beleves? absents?\b/,
  /\b(?:justifier|justification|justificatif|billet)\b.{0,30}absence/,
  /absences?.{0,30}(?:non justifiee|injustifiee|a justifier|non excusee)/,
  /\b(?:tes|vos|ton|votre) absences?\b/,
  /pas de cours (?:pendant|durant) les vacances/,
  /absente? du bureau|reponse automatique|message d'absence|out of office|automatic reply|auto-?reply/
]

const SURES: RegExp[] = [
  /ne (?:sera|seront) pas assures?e?s?/,
  /\bnon assures?e?s?\b/,
  /\bcours\b(?: de [a-z' -]{2,30}?)? (?:est |sont |sera |seront )?(?:annules?|supprimes?)\b/,
  /\b(?:annulation|suppression) (?:du|des|de vos|de tes) cours\b/,
  /\bn'(?:aurez|aurons|auront|auras|aura) pas (?:de )?cours\b/,
  /\bpas de cours\b/,
  /\bcours\b.{0,40}n'aura pas lieu/,
  new RegExp(`\\babsences? (?:de |du |d')(?:${TITRE_CIVIL} |l'|la |le )?${ENSEIGNANT}`),
  new RegExp(`\\babsences? (?:de |d')${TITRE_CIVIL} [a-z'-]{2,}`),
  new RegExp(`\\b${TITRE_CIVIL} [a-z'-]{2,}(?: [a-z'-]{2,})? (?:sera |est |seront |sont )?absente?s?\\b`),
  new RegExp(`\\b${ENSEIGNANT}(?: d[e'] ?[a-z'-]{2,30}?| [a-z]{3,15})?(?: (?:sera|est|seront|sont))? absente?s?\\b`)
]

const FAIBLES: RegExp[] = [/\bje (?:serai|suis) absente?\b/, /\babsente?\b/]

/** Vrai si l'objet et le début du message annoncent une absence de professeur ou un cours non assuré. */
export function annonceAbsence(objet: string, extrait: string): boolean {
  const t = normaliser(`${objet} \n ${extrait.slice(0, LONGUEUR_DEBUT)}`)
  if (EXCLUSIONS.some((r) => r.test(t))) return false
  if (SURES.some((r) => r.test(t))) return true
  return FAIBLES.some((r) => r.test(t)) && /\bcours\b/.test(t)
}

const CIVILITES: Record<string, string> = {
  'm.': 'M.',
  m: 'M.',
  mr: 'M.',
  'mr.': 'M.',
  monsieur: 'M.',
  mme: 'Mme',
  madame: 'Mme',
  mlle: 'Mlle',
  mademoiselle: 'Mlle'
}

/** Mots à majuscule qui suivent souvent le nom dans un objet (« Absence de M. Martin Mardi ») : pas un nom. */
const MOTS_NON_NOMS = new Set(['absent', 'absente', 'absence', 'sera', 'est', 'ne', 'cours', 'bonjour', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche', 'demain', 'aujourd'])

/** « M. Martin », « Mme Le Gall » (nom avec majuscule : « M. le proviseur » n'est pas un professeur). */
export function trouverProfesseur(texteBrut: string): string | null {
  const r = /(?:^|[\s(«"',;:])(M\.?|Mr\.?|Mme|Mlle|Monsieur|Madame|Mademoiselle)\s+((?:[A-ZÀ-ÖØ-Þ][\p{L}'-]+)(?:[ \u00a0]+[A-ZÀ-ÖØ-Þ][\p{L}'-]+)?)/u
  const m = r.exec(texteBrut)
  if (!m) return null
  const civilite = CIVILITES[m[1]!.toLowerCase()] ?? m[1]!
  // Un mot tout en majuscules suivi d'un prénom (« DURAND Paul ») reste tel quel ; on coupe un mot de liaison.
  const mots = m[2]!.split(/\s+/)
  if (mots.length > 1 && MOTS_NON_NOMS.has(normaliser(mots[1]!))) mots.pop()
  if (MOTS_NON_NOMS.has(normaliser(mots[0]!))) return null
  return `${civilite} ${mots.join(' ')}`
}

const MOTS_VIDES = new Set(['la', 'le', 'les', 'ce', 'cette', 'demain', 'aujourd', 'votre', 'ton', 'ta', 'vos', 'tes', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche', 'l'])

/** Matière : « cours de mathématiques », « professeur d'anglais ». */
export function trouverMatiere(texteBrut: string): string | null {
  const r = /\b(?:cours|professeure?|prof|enseignante?)\s+(?:de\s+|d['’]\s?)([\p{L}][\p{L}-]{1,30})/giu
  for (const m of texteBrut.matchAll(r)) {
    const mot = m[1]!
    if (!MOTS_VIDES.has(normaliser(mot))) return mot.toLocaleLowerCase('fr-FR')
  }
  return null
}

const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi']
const MOIS = 'janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre'

/** Jour de la semaine à Paris d'un instant (ms) décalé de `plus` jours. */
function jourParis(ms: number, plus: number): string {
  const nom = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', timeZone: 'Europe/Paris' }).format(new Date(ms + plus * 86_400_000))
  return nom.toLocaleLowerCase('fr-FR')
}

/** Jour annoncé : « vendredi », « jeudi 8 janvier », « le 12 janvier », « demain » (par rapport à la date du mail). */
export function trouverJour(texteBrut: string, dateMail: number): string | null {
  const t = normaliser(texteBrut)
  const avecJour = new RegExp(`\\b(${JOURS.join('|')})(?: (\\d{1,2})(?: (${MOIS}))?)?\\b`).exec(t)
  if (avecJour) {
    const [, nom, num, mois] = avecJour
    return [nom, num, num && mois ? moisAccentue(mois) : null].filter(Boolean).join(' ')
  }
  const date = new RegExp(`\\b(\\d{1,2}) (${MOIS})\\b`).exec(t)
  if (date) return `le ${date[1]} ${moisAccentue(date[2]!)}`
  if (/\bdemain\b/.test(t)) return jourParis(dateMail, 1)
  if (/\baujourd'hui\b|\bce jour\b/.test(t)) return jourParis(dateMail, 0)
  return null
}

function moisAccentue(m: string): string {
  return m === 'fevrier' ? 'février' : m === 'aout' ? 'août' : m === 'decembre' ? 'décembre' : m
}

/** Analyse un mail : null s'il n'annonce pas d'absence de professeur. */
export function analyserMail(mail: Pick<MailAnalyse, 'objet' | 'extrait' | 'date'>): AbsenceDetectee | null {
  if (!annonceAbsence(mail.objet, mail.extrait)) return null
  const brut = `${mail.objet}\n${mail.extrait.slice(0, LONGUEUR_DEBUT)}`
  const professeur = trouverProfesseur(brut)
  const matiere = trouverMatiere(brut)
  const jour = trouverJour(brut, mail.date)
  const suffixe = jour ? ` ${jour}` : ''
  let titre: string
  if (professeur) titre = `${professeur} ${/^(?:Mme|Mlle)\b/.test(professeur) ? 'absente' : 'absent'}${suffixe}`
  else if (matiere) titre = `Cours ${/^[aeiouyhàâéèêîôû]/i.test(matiere) ? 'd’' : 'de '}${matiere} non assuré${suffixe}`
  else titre = `Professeur absent${suffixe}`
  return { professeur, matiere, jour, titre }
}

/** Id stable de l'actualité d'un fil (un même fil ne donne qu'une actualité). */
export const idActualiteMail = (filId: string): string => `gmail:prof:${filId}`

/** Actualités « professeur absent » des mails des 14 derniers jours (les plus récents d'abord n'importe pas : ids stables). */
export function detecterProfsAbsents(mails: readonly MailAnalyse[], maintenant: number): Omit<Actualite, 'lue'>[] {
  const limite = maintenant - JOURS_DETECTION * 86_400_000
  const sortie: Omit<Actualite, 'lue'>[] = []
  for (const m of mails) {
    if (!Number.isFinite(m.date) || m.date < limite || m.date > maintenant + 86_400_000) continue
    const a = analyserMail(m)
    if (!a) continue
    sortie.push({
      id: idActualiteMail(m.id),
      type: 'prof_absent',
      source: 'gmail',
      titre: a.titre,
      detail: m.objet.trim().slice(0, 160) || null,
      date: new Date(m.date).toISOString(),
      cible: { page: 'gmail', idMail: m.id }
    })
  }
  return sortie
}
