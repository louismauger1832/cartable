import { describe, expect, it } from 'vitest'
import type { CoursED } from '../../../../shared/ecoledirecte'
import { actualitesTuile, dateAVenir, destinationDe, noteActualites, nonLues } from './actualites'
import { elementsDuJour } from './accueil'
import { couleurCours, coursDuJour, detailCours, doubleUnCours, heureDe, memeMatiere } from './edt'
import { construireJours } from './grille'
import type { Actualite } from '../../../../shared/actualites'

/** Exemples écrits à la main (aucune donnée réelle). */
const cours = (id: string, debut: string, fin: string, partiel: Partial<CoursED> = {}): CoursED => ({
  id,
  debut,
  fin,
  matiere: 'MATHEMATIQUES',
  codeMatiere: 'MATHS',
  professeur: 'M. Exemple',
  salle: 'B12',
  couleur: '#3366cc',
  annule: false,
  modifie: false,
  type: 'cours',
  ...partiel
})

const LUNDI = '2026-12-21'
const EDT: CoursED[] = [
  cours('c2', `${LUNDI}T10:00:00`, `${LUNDI}T11:00:00`, { matiere: 'ANGLAIS LV1', couleur: null, annule: true }),
  cours('c1', `${LUNDI}T08:00:00`, `${LUNDI}T09:00:00`),
  cours('c3', '2026-12-22T09:00:00', '2026-12-22T10:00:00', { matiere: 'PHYSIQUE-CHIMIE', modifie: true, salle: 'Salle 104' })
]

describe('emploi du temps École Directe : outils', () => {
  it('heures, jour, détail, couleur', () => {
    expect(heureDe(`${LUNDI}T08:05:00`)).toBe('08:05')
    expect(heureDe('n’importe quoi')).toBe('')
    expect(coursDuJour(EDT, LUNDI).map((c) => c.id)).toEqual(['c1', 'c2'])
    expect(coursDuJour(null, LUNDI)).toEqual([])
    expect(detailCours(EDT[1]!)).toBe('Salle B12 · M. Exemple')
    expect(detailCours(EDT[2]!)).toBe('Salle 104 · M. Exemple')
    expect(detailCours({ salle: null, professeur: null })).toBeNull()
    expect(couleurCours(EDT[1]!)).toBe('#3366cc')
    expect(couleurCours({ couleur: 'red', matiere: 'X' })).toMatch(/^#[0-9a-f]{6}$/)
  })

  it('même matière et doublon Google', () => {
    expect(memeMatiere('Maths', 'MATHEMATIQUES')).toBe(true)
    expect(memeMatiere('Physique chimie', 'PHYSIQUE-CHIMIE')).toBe(true)
    expect(memeMatiere('Anglais', 'MATHEMATIQUES')).toBe(false)
    expect(memeMatiere('', 'MATHEMATIQUES')).toBe(false)
    // Titre trop court (moins de 3 caractères utiles) : jamais de masquage.
    expect(memeMatiere('A', 'ANGLAIS LV1')).toBe(false)
    expect(memeMatiere('TP', 'TPE')).toBe(false)
    expect(memeMatiere('SES', 'SES')).toBe(true)
    expect(doubleUnCours('M', '08:00', EDT)).toBe(false)
    expect(doubleUnCours('Maths', '08:00', EDT)).toBe(true)
    expect(doubleUnCours('Maths', '09:00', EDT)).toBe(false)
    expect(doubleUnCours('Maths', undefined, EDT)).toBe(false)
  })
})

describe('Accueil : tuile « Aujourd’hui » avec l’emploi du temps', () => {
  it('cours École Directe mêlés aux cours Google par heure, doublon retiré, annulé jamais « en ce moment »', () => {
    const r = elementsDuJour(
      [
        { id: 'g1', titre: 'Maths', debut: LUNDI, fin: LUNDI, journeeEntiere: false, heureDebut: '08:00', heureFin: '09:00' },
        { id: 'g2', titre: 'Club théâtre', debut: LUNDI, fin: LUNDI, journeeEntiere: false, heureDebut: '12:00', heureFin: '13:00' }
      ],
      [],
      null,
      LUNDI,
      '10:30',
      EDT
    )
    expect(r.map((e) => `${e.type}:${e.heure}:${e.titre}`)).toEqual(['edt:08:00:MATHEMATIQUES', 'edt:10:00:ANGLAIS LV1', 'cours:12:00:Club théâtre'])
    expect(r[0]).toMatchObject({ passe: true, couleur: '#3366cc', detail: 'Salle B12 · M. Exemple' })
    expect(r[1]).toMatchObject({ annule: true, enCours: false, passe: false })
  })

  it('sans École Directe : rien ne change', () => {
    expect(elementsDuJour([], [], null, LUNDI, '10:00')).toEqual([])
  })
})

describe('Agenda : couche « Emploi du temps »', () => {
  it('cours placés par jour avec couleur, annulation et modification ; doublon Google masqué', () => {
    const jours = construireJours(
      'semaine',
      LUNDI,
      [{ id: 'g1', titre: 'Maths', debut: LUNDI, fin: LUNDI, journeeEntiere: false, heureDebut: '08:00', heureFin: '09:00' }],
      [],
      EDT
    )
    const lundi = jours.find((j) => j.date === LUNDI)!
    expect(lundi.elements.map((e) => e.cle)).toEqual(['ed:c1', 'ed:c2'])
    expect(lundi.elements[1]).toMatchObject({ type: 'cours', annule: true, heureDebut: '10:00', heureFin: '11:00' })
    const mardi = jours.find((j) => j.date === '2026-12-22')!
    expect(mardi.elements[0]).toMatchObject({ modifie: true, detail: 'Salle 104 · M. Exemple', couleur: '#3366cc' })
    // Couche masquée : l'événement Google revient.
    expect(construireJours('semaine', LUNDI, [{ id: 'g1', titre: 'Maths', debut: LUNDI, fin: LUNDI, journeeEntiere: false, heureDebut: '08:00' }], []).find((j) => j.date === LUNDI)!.elements.map((e) => e.cle)).toEqual([`ev:g1:${LUNDI}`])
  })

  it('vue mois : les cours École Directe après les événements Google (jamais chassés dans « +n »)', () => {
    const google = ['07:00', '12:00', '13:00'].map((h, i) => ({ id: `g${i}`, titre: `Club ${i}`, debut: LUNDI, fin: LUNDI, journeeEntiere: false, heureDebut: h }))
    const mois = construireJours('mois', LUNDI, google, [], EDT).find((j) => j.date === LUNDI)!
    expect(mois.elements.slice(0, 3).map((e) => e.type)).toEqual(['evenement', 'evenement', 'evenement'])
    expect(mois.elements.slice(3).map((e) => e.cle)).toEqual(['ed:c1', 'ed:c2'])
    const semaine = construireJours('semaine', LUNDI, google, [], EDT).find((j) => j.date === LUNDI)!
    expect(semaine.elements.map((e) => e.heureDebut)).toEqual(['07:00', '08:00', '10:00', '12:00', '13:00'])
  })

  it('cours hors de la période affichée ignorés', () => {
    const jours = construireJours('semaine', '2026-12-28', [], [], EDT)
    expect(jours.every((j) => j.elements.length === 0)).toBe(true)
  })
})

describe('Accueil : tuile « Actualités »', () => {
  const a = (id: string, lue: boolean, cible: Actualite['cible'] = null): Actualite => ({
    id,
    type: 'note',
    source: 'ecoledirecte',
    titre: id,
    detail: null,
    date: '2026-12-20T10:00:00Z',
    cible,
    lue
  })

  it('compte des non lues, note, liste bornée', () => {
    expect(noteActualites(null)).toBeNull()
    expect(noteActualites([])).toBeNull()
    expect(noteActualites([a('1', false), a('2', true)])).toBe('1 non lue')
    expect(noteActualites([a('1', false), a('2', false)])).toBe('2 non lues')
    expect(noteActualites([a('1', true)])).toBe('Tout est lu')
    expect(nonLues(null)).toBe(0)
    expect(actualitesTuile(Array.from({ length: 20 }, (_, i) => a(String(i), true)))).toHaveLength(8)
  })

  it('destination du clic', () => {
    expect(destinationDe(a('1', false, { outil: 'ecole-directe' }))).toEqual({ genre: 'outil', outil: 'ecole-directe' })
    expect(destinationDe(a('1', false, { page: 'agenda' }))).toEqual({ genre: 'page', page: 'agenda' })
    expect(destinationDe(a('1', false, null))).toBeNull()
  })

  it('date à venir (cours annulé la semaine prochaine)', () => {
    const maintenant = Date.parse('2026-12-20T12:00:00Z')
    expect(dateAVenir('2026-12-24T09:00:00+01:00', maintenant)).toMatch(/jeu/)
    expect(dateAVenir('2026-12-19T09:00:00Z', maintenant)).toBeNull()
  })
})
