/**
 * École Directe (J6) : réponses brutes (`data`) → types du contrat (src/shared/ecoledirecte.ts). Logique pure, testée
 * avec des réponses d'exemple écrites à la main (exemples.ts). Chaque lecteur renvoie `null` si la forme n'est pas
 * reconnue : École Directe répond alors souvent « jeton expiré » avec un `data` vide, le service se reconnecte et
 * réessaie une fois.
 */
import type { CoursED, EvenementVieScolaireED, MoyenneMatiereED, NoteED, PeriodeED } from '../../shared/ecoledirecte'

type Brut = Record<string, unknown>

const objet = (v: unknown): Brut | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Brut) : null)
const tableau = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const chaine = (v: unknown): string => (typeof v === 'string' ? v.trim() : typeof v === 'number' && Number.isFinite(v) ? String(v) : '')
const chaineOuNull = (v: unknown): string | null => chaine(v) || null

/** « 15,5 » → 15.5 ; « Abs », « », « NE » → null. */
export function nombreFr(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  const t = chaine(v).replace(/\s/g, '').replace(',', '.')
  if (!/^-?\d+(\.\d+)?$/.test(t)) return null
  const n = Number(t)
  return Number.isFinite(n) ? n : null
}

/** « 2026-12-21 08:00 » ou « 2026-12-21T08:00:00 » → « 2026-12-21T08:00:00 » (heure locale) ; null si illisible. */
export function dateHeureLocale(v: unknown): string | null {
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/.exec(chaine(v))
  return m ? `${m[1]}T${m[2]}:${m[3]}:${m[4] ?? '00'}` : null
}

/** Jour AAAA-MM-JJ en tête d'une date d'École Directe ; null si illisible. */
export function jour(v: unknown): string | null {
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(chaine(v))
  return m ? m[1] : null
}

// ---------- Notes, moyennes, périodes ----------

export interface NotesNormalisees {
  notes: NoteED[]
  moyennes: MoyenneMatiereED[]
  periodes: PeriodeED[]
}

export function lireNotes(data: unknown): NotesNormalisees | null {
  const d = objet(data)
  if (!d || (!Array.isArray(d.notes) && !Array.isArray(d.periodes))) return null
  const periodes: PeriodeED[] = []
  const moyennes: MoyenneMatiereED[] = []
  for (const p of tableau(d.periodes)) {
    const o = objet(p)
    if (!o) continue
    const id = chaine(o.codePeriode) || chaine(o.idPeriode)
    if (!id) continue
    const ens = objet(o.ensembleMatieres)
    periodes.push({
      id,
      nom: chaine(o.periode) || id,
      debut: jour(o.dateDebut) ?? '',
      fin: jour(o.dateFin) ?? '',
      moyenneGenerale: nombreFr(ens?.moyenneGenerale),
      moyenneClasse: nombreFr(ens?.moyenneClasse),
      cloturee: o.cloture === true
    })
    for (const m of tableau(ens?.disciplines)) {
      const dm = objet(m)
      // Lignes d'en-tête de groupe et sous-matières : non reprises (la matière porte déjà la moyenne).
      if (!dm || dm.groupeMatiere === true || dm.sousMatiere === true) continue
      const codeMatiere = chaine(dm.codeMatiere)
      if (!codeMatiere) continue
      moyennes.push({
        codeMatiere,
        matiere: chaine(dm.discipline) || codeMatiere,
        periode: id,
        eleve: nombreFr(dm.moyenne),
        classe: nombreFr(dm.moyenneClasse),
        min: nombreFr(dm.moyenneMin),
        max: nombreFr(dm.moyenneMax),
        coef: nombreFr(dm.coef) ?? 1,
        professeurs: tableau(dm.professeurs)
          .map((pr) => chaine(objet(pr)?.nom))
          .filter(Boolean)
      })
    }
  }
  const notes: NoteED[] = []
  const vus = new Set<string>()
  for (const n of tableau(d.notes)) {
    const o = objet(n)
    if (!o) continue
    const brutId = chaine(o.id)
    if (!brutId) continue
    let id = `n-${brutId}`
    if (vus.has(id)) id = `${id}-${notes.length}`
    vus.add(id)
    const codeMatiere = chaine(o.codeMatiere)
    const texte = chaine(o.valeur)
    notes.push({
      id,
      codeMatiere,
      matiere: chaine(o.libelleMatiere) || codeMatiere,
      devoir: chaine(o.devoir),
      date: jour(o.date) ?? '',
      valeur: o.enLettre === true ? null : nombreFr(o.valeur),
      texte,
      sur: nombreFr(o.noteSur) ?? 20,
      coef: nombreFr(o.coef) ?? 1,
      moyenneClasse: nombreFr(o.moyenneClasse),
      min: nombreFr(o.minClasse),
      max: nombreFr(o.maxClasse),
      periode: chaine(o.codePeriode),
      nonSignificative: o.nonSignificatif === true
    })
  }
  return { notes, moyennes, periodes }
}

// ---------- Emploi du temps ----------

export function lireEdt(data: unknown): CoursED[] | null {
  if (!Array.isArray(data)) return null
  const cours: CoursED[] = []
  const vus = new Set<string>()
  for (const c of data) {
    const o = objet(c)
    if (!o) continue
    const debut = dateHeureLocale(o.start_date)
    const fin = dateHeureLocale(o.end_date)
    if (!debut || !fin) continue
    const codeMatiere = chaine(o.codeMatiere)
    const brutId = chaine(o.id)
    let id = brutId && brutId !== '0' ? `c-${brutId}` : `c-${debut}-${codeMatiere}`
    if (vus.has(id)) id = `${id}-${debut}`
    vus.add(id)
    const couleur = chaine(o.color)
    const type = chaine(o.typeCours).toUpperCase()
    cours.push({
      id,
      debut,
      fin,
      matiere: chaine(o.matiere) || chaine(o.text) || codeMatiere,
      codeMatiere,
      professeur: chaineOuNull(o.prof),
      salle: chaineOuNull(o.salle),
      couleur: /^#[0-9a-f]{6}$/i.test(couleur) ? couleur.toLowerCase() : null,
      annule: o.isAnnule === true,
      modifie: o.isModifie === true,
      type: type === 'COURS' ? 'cours' : type === 'PERMANENCE' ? 'permanence' : 'autre'
    })
  }
  return cours.sort((a, b) => a.debut.localeCompare(b.debut))
}

// ---------- Vie scolaire ----------

function typePresence(t: string): EvenementVieScolaireED['type'] {
  const x = t.toLowerCase()
  if (x === 'absence') return 'absence'
  if (x === 'retard') return 'retard'
  return 'autre'
}

function typeConduite(t: string): EvenementVieScolaireED['type'] {
  const x = t.toLowerCase()
  if (/punition|sanction|incident|exclusion|retenue/.test(x)) return 'sanction'
  if (/f[ée]licitation|encouragement/.test(x)) return 'encouragement'
  return 'autre'
}

/**
 * Heures d'une absence ou d'un retard : École Directe les met dans un texte (« le mardi 08 décembre 2026 de 08:00 à
 * 08:10 », champ displayDate) ou dans la date (« 2026-12-08 08:00 »). On cherche « HH:MM … HH:MM » dans ces champs.
 */
export function heuresDe(o: Brut): { heureDebut: string | null; heureFin: string | null } {
  const textes = [o.displayDate, o.date, o.dateDeroulement].filter((x): x is string => typeof x === 'string')
  for (const s of textes) {
    const deux = /(\d{1,2})[:h](\d{2})\D+?(\d{1,2})[:h](\d{2})/.exec(s)
    if (deux) return { heureDebut: `${deux[1].padStart(2, '0')}:${deux[2]}`, heureFin: `${deux[3].padStart(2, '0')}:${deux[4]}` }
  }
  for (const s of textes) {
    const une = /(\d{1,2})[:h](\d{2})/.exec(s)
    if (une && !/^00[:h]00$/.test(une[0])) return { heureDebut: `${une[1].padStart(2, '0')}:${une[2]}`, heureFin: null }
  }
  return { heureDebut: null, heureFin: null }
}

export function lireVieScolaire(data: unknown): EvenementVieScolaireED[] | null {
  const d = objet(data)
  if (!d || (!Array.isArray(d.absencesRetards) && !Array.isArray(d.sanctionsEncouragements) && !Array.isArray(d.dispenses))) return null
  const sortie: EvenementVieScolaireED[] = []
  const ajouter = (genre: string, o: Brut, type: EvenementVieScolaireED['type'], presence: boolean): void => {
    const brutId = chaine(o.id)
    const date = jour(o.date) ?? jour(o.dateDeroulement)
    if (!brutId || !date) return
    const libelle = chaine(o.libelle)
    const typeElement = chaine(o.typeElement)
    sortie.push({
      id: `vs-${genre}-${brutId}`,
      type,
      date,
      libelle: libelle || typeElement || 'Événement',
      justifie: presence ? o.justifie === true : null,
      motif: chaineOuNull(o.motif),
      // Pour une absence ou un retard, le libellé d'École Directe est la durée (« 15 minutes », « 1 demi-journée »).
      duree: presence && /\d/.test(libelle) ? libelle : null,
      ...(presence ? heuresDe(o) : {})
    })
  }
  for (const a of tableau(d.absencesRetards)) {
    const o = objet(a)
    if (o) {
      const type = typePresence(chaine(o.typeElement))
      ajouter('ar', o, type, type === 'absence' || type === 'retard')
    }
  }
  for (const s of tableau(d.sanctionsEncouragements)) {
    const o = objet(s)
    if (o) ajouter('se', o, typeConduite(chaine(o.typeElement)), false)
  }
  for (const s of tableau(d.dispenses)) {
    const o = objet(s)
    if (o) ajouter('di', o, 'autre', false)
  }
  return sortie.sort((a, b) => b.date.localeCompare(a.date))
}

// ---------- Semaines ----------

const deux = (n: number): string => String(n).padStart(2, '0')
export const jourLocal = (d: Date): string => `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}`

/** Lundi de la semaine courante → dimanche de la semaine suivante (heure locale). */
export function deuxSemaines(maintenant: Date): { debut: Date; fin: Date } {
  const debut = new Date(maintenant.getFullYear(), maintenant.getMonth(), maintenant.getDate())
  debut.setDate(debut.getDate() - ((debut.getDay() + 6) % 7))
  const fin = new Date(debut)
  fin.setDate(fin.getDate() + 13)
  return { debut, fin }
}

/** « AAAA-MM-JJ » valide → Date locale à minuit ; null sinon. */
export function lireJour(v: unknown): Date | null {
  if (typeof v !== 'string') return null
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v)
  if (!m) return null
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  return jourLocal(d) === v ? d : null
}
