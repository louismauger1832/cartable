/**
 * École Directe (J6) : comparaison de deux actualisations → actualités de l'Accueil (nouvelle note, cours devenu annulé
 * ou modifié). Logique pure, testée par differences.test.ts. Ids stables : la même nouveauté garde le même id d'une
 * actualisation à l'autre (le module Actualités ne l'ajoute qu'une fois). Rien au tout premier chargement : l'appelant
 * ne compare que s'il a un cache précédent.
 */
import type { Actualite } from '../../shared/actualites'
import type { CoursED, DonneesED, NoteED } from '../../shared/ecoledirecte'

export type NouvelleActualite = Omit<Actualite, 'lue'>

const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi']
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']

/** « ANGLAIS LV1 » → « anglais lv1 » ; un nom déjà en casse mixte est gardé. */
export function matiereMinuscule(m: string): string {
  return m === m.toUpperCase() ? m.toLowerCase() : m
}

/** « ANGLAIS LV1 » → « Anglais lv1 ». */
export function matiereTitre(m: string): string {
  const x = matiereMinuscule(m)
  return x.charAt(0).toUpperCase() + x.slice(1)
}

/** « de mathématiques », « d'anglais ». */
export function deMatiere(m: string): string {
  const x = matiereMinuscule(m)
  return /^[aeiouyhàâéèêëîïôöûüœ]/i.test(x) ? `d’${x}` : `de ${x}`
}

/** « 10 h », « 10 h 30 ». */
export function heure(iso: string): string {
  const m = /T(\d{2}):(\d{2})/.exec(iso)
  if (!m) return ''
  const h = Number(m[1])
  return m[2] === '00' ? `${h} h` : `${h} h ${m[2]}`
}

function dateDe(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso)
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null
}

export function nomJour(iso: string): string {
  const d = dateDe(iso)
  return d ? JOURS[d.getDay()] : ''
}

/** « jeudi 24 décembre ». */
export function jourLong(iso: string): string {
  const d = dateDe(iso)
  return d ? `${JOURS[d.getDay()]} ${d.getDate()} ${MOIS[d.getMonth()]}` : ''
}

function texteNote(n: NoteED): string {
  return n.valeur !== null ? `${n.texte}/${n.sur}` : n.texte || '—'
}

export function actualiteNote(n: NoteED, decouverte: string): NouvelleActualite {
  const detail = [n.devoir, n.coef !== 1 ? `coef ${String(n.coef).replace('.', ',')}` : ''].filter(Boolean).join(' · ')
  return {
    id: `ed-note-${n.id}`,
    type: 'note',
    source: 'ecoledirecte',
    titre: `Nouvelle note en ${matiereTitre(n.matiere)} : ${texteNote(n)}`,
    detail: detail || null,
    date: decouverte,
    cible: { outil: 'ecole-directe' },
  }
}

export function actualiteCours(c: CoursED, quoi: 'annule' | 'modifie', decouverte: string): NouvelleActualite {
  const detail = [`${jourLong(c.debut)}, ${heure(c.debut)} – ${heure(c.fin)}`, c.salle ? `salle ${c.salle}` : '', c.professeur ?? '']
    .filter(Boolean)
    .join(' · ')
  return {
    id: `ed-edt-${c.id}-${quoi}`,
    type: 'edt',
    source: 'ecoledirecte',
    titre: `Cours ${deMatiere(c.matiere)} ${quoi === 'annule' ? 'annulé' : 'modifié'} ${nomJour(c.debut)} ${heure(c.debut)}`.trim(),
    detail,
    date: decouverte,
    cible: { outil: 'ecole-directe' }
  }
}

/**
 * Nouveautés de `apres` par rapport à `avant` :
 * - chaque note dont l'id n'était pas connue ;
 * - chaque cours annulé (ou modifié) qui ne l'était pas avant, s'il tombe dans la période déjà couverte par `avant`
 *   (un cours de la nouvelle semaine qui entre dans la fenêtre n'est pas une nouveauté sauf s'il est annulé/modifié et
 *   déjà dans la période connue) ; les cours passés sont ignorés.
 */
export function differences(
  avant: Pick<DonneesED, 'notes' | 'edt'>,
  avantPeriode: { debut: string; fin: string } | null,
  apres: Pick<DonneesED, 'notes' | 'edt'>,
  maintenant: Date
): NouvelleActualite[] {
  const decouverte = maintenant.toISOString()
  const sortie: NouvelleActualite[] = []

  const notesConnues = new Set(avant.notes.map((n) => n.id))
  for (const n of apres.notes) if (!notesConnues.has(n.id)) sortie.push(actualiteNote(n, decouverte))

  const coursAvant = new Map(avant.edt.map((c) => [c.id, c]))
  const deux = (x: number): string => String(x).padStart(2, '0')
  const maintenantLocal = `${maintenant.getFullYear()}-${deux(maintenant.getMonth() + 1)}-${deux(maintenant.getDate())}T${deux(maintenant.getHours())}:${deux(maintenant.getMinutes())}:00`
  for (const c of apres.edt) {
    if (c.fin < maintenantLocal) continue
    const jourCours = c.debut.slice(0, 10)
    const dansPeriode = avantPeriode !== null && jourCours >= avantPeriode.debut && jourCours <= avantPeriode.fin
    const a = coursAvant.get(c.id)
    if (!a && !dansPeriode) continue
    if (c.annule && !a?.annule) sortie.push(actualiteCours(c, 'annule', decouverte))
    else if (!c.annule && c.modifie && !a?.modifie) sortie.push(actualiteCours(c, 'modifie', decouverte))
  }
  return sortie
}
