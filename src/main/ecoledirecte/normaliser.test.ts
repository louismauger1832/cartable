import { describe, expect, it } from 'vitest'
import { EDT, NOTES, VIE_SCOLAIRE } from './exemples'
import { dateHeureLocale, deuxSemaines, jourLocal, lireEdt, lireJour, lireNotes, lireVieScolaire, nombreFr } from './normaliser'

describe('conversions', () => {
  it('nombres à la française', () => {
    expect(nombreFr('15,5')).toBe(15.5)
    expect(nombreFr(' 12 ')).toBe(12)
    expect(nombreFr(3)).toBe(3)
    expect(nombreFr('Abs')).toBeNull()
    expect(nombreFr('')).toBeNull()
    expect(nombreFr(undefined)).toBeNull()
  })
  it('dates et heures locales', () => {
    expect(dateHeureLocale('2026-12-21 08:00')).toBe('2026-12-21T08:00:00')
    expect(dateHeureLocale('2026-12-21T08:30:15')).toBe('2026-12-21T08:30:15')
    expect(dateHeureLocale('demain')).toBeNull()
  })
  it('jours AAAA-MM-JJ et semaines', () => {
    expect(lireJour('2026-12-21')?.getDay()).toBe(1)
    expect(lireJour('2026-02-30')).toBeNull()
    expect(lireJour('21/12/2026')).toBeNull()
    // Jeudi 24/12/2026 → lundi 21/12 au dimanche 03/01.
    const s = deuxSemaines(new Date(2026, 11, 24, 15))
    expect(jourLocal(s.debut)).toBe('2026-12-21')
    expect(jourLocal(s.fin)).toBe('2027-01-03')
    // Dimanche : la semaine courante commence le lundi précédent.
    expect(jourLocal(deuxSemaines(new Date(2026, 11, 27)).debut)).toBe('2026-12-21')
  })
})

describe('notes, moyennes, périodes', () => {
  it('normalise la réponse d’exemple', () => {
    const r = lireNotes(NOTES)!
    expect(r.periodes).toEqual([
      { id: 'A001', nom: '1er Trimestre', debut: '2026-09-01', fin: '2026-11-30', moyenneGenerale: 14.52, moyenneClasse: 12.1, cloturee: true },
      { id: 'A002', nom: '2ème Trimestre', debut: '2026-12-01', fin: '2027-03-10', moyenneGenerale: null, moyenneClasse: null, cloturee: false }
    ])
    // En-tête de groupe et sous-matière écartés.
    expect(r.moyennes).toEqual([
      { codeMatiere: 'MATHS', matiere: 'MATHEMATIQUES', periode: 'A001', eleve: 15.5, classe: 11.2, min: 4, max: 19.5, coef: 1, professeurs: ['M. PROF-UN'] }
    ])
    expect(r.notes[0]).toEqual({
      id: 'n-101',
      codeMatiere: 'MATHS',
      matiere: 'MATHEMATIQUES',
      devoir: 'Contrôle suites',
      date: '2026-11-10',
      valeur: 15.5,
      texte: '15,5',
      sur: 20,
      coef: 2,
      moyenneClasse: 11.25,
      min: 3,
      max: 19,
      periode: 'A001',
      nonSignificative: false
    })
    expect(r.notes[1]).toMatchObject({ id: 'n-102', valeur: null, texte: 'Abs', sur: 10, moyenneClasse: null, nonSignificative: true })
  })
  it('forme inconnue (jeton expiré : data vide) → null', () => {
    expect(lireNotes({})).toBeNull()
    expect(lireNotes(undefined)).toBeNull()
    expect(lireNotes([])).toBeNull()
    expect(lireNotes({ notes: [] })).toEqual({ notes: [], moyennes: [], periodes: [] })
  })
})

describe('emploi du temps', () => {
  it('normalise, trie et filtre les couleurs', () => {
    const c = lireEdt(EDT)!
    expect(c.map((x) => x.id)).toEqual(['c-500', 'c-502', 'c-501', 'c-503'])
    expect(c[0]).toEqual({
      id: 'c-500',
      debut: '2026-12-21T08:00:00',
      fin: '2026-12-21T09:00:00',
      matiere: 'MATHEMATIQUES',
      codeMatiere: 'MATH',
      professeur: 'MME PROF-DEUX',
      salle: 'B12',
      couleur: '#91b2bc',
      annule: false,
      modifie: false,
      type: 'cours'
    })
    expect(c[1]).toMatchObject({ type: 'permanence', couleur: null, professeur: null, salle: null })
  })
  it('liste vide acceptée ; objet (jeton expiré) refusé', () => {
    expect(lireEdt([])).toEqual([])
    expect(lireEdt({})).toBeNull()
  })
  it('ids en double ou absents : rendus uniques', () => {
    const c = lireEdt([
      { id: 0, start_date: '2026-12-21 08:00', end_date: '2026-12-21 09:00', codeMatiere: 'X' },
      { id: 7, start_date: '2026-12-21 10:00', end_date: '2026-12-21 11:00' },
      { id: 7, start_date: '2026-12-22 10:00', end_date: '2026-12-22 11:00' },
      { id: 8, start_date: 'n’importe quoi', end_date: '' }
    ])!
    expect(new Set(c.map((x) => x.id)).size).toBe(3)
    expect(c[0].id).toBe('c-2026-12-21T08:00:00-X')
  })
})

describe('vie scolaire', () => {
  it('absences, retards, sanctions et encouragements', () => {
    const v = lireVieScolaire(VIE_SCOLAIRE)!
    expect(v.map((e) => e.date)).toEqual(['2026-12-01', '2026-11-20', '2026-11-02', '2026-10-05'])
    expect(v.find((e) => e.id === 'vs-ar-11')).toEqual({
      id: 'vs-ar-11',
      type: 'absence',
      date: '2026-10-05',
      libelle: '1 demi-journée',
      justifie: true,
      motif: 'Malade',
      duree: '1 demi-journée',
      heureDebut: null,
      heureFin: null
    })
    expect(v.find((e) => e.id === 'vs-ar-12')).toMatchObject({ type: 'retard', justifie: false, motif: null, duree: '10 minutes' })
    expect(v.find((e) => e.id === 'vs-se-21')).toMatchObject({ type: 'sanction', justifie: null, duree: null })
    expect(v.find((e) => e.id === 'vs-se-22')).toMatchObject({ type: 'encouragement' })
  })
  it('forme inconnue → null', () => {
    expect(lireVieScolaire({})).toBeNull()
    expect(lireVieScolaire(null)).toBeNull()
  })
})

describe('heures d’une absence ou d’un retard', () => {
  it('lues dans la date détaillée d’École Directe', async () => {
    const { heuresDe } = await import('./normaliser')
    expect(heuresDe({ displayDate: 'le mardi 08 décembre 2026 de 08:00 à 08:10' })).toEqual({ heureDebut: '08:00', heureFin: '08:10' })
    expect(heuresDe({ date: '2026-12-08 8:00' })).toEqual({ heureDebut: '08:00', heureFin: null })
    expect(heuresDe({ date: '2026-12-08' })).toEqual({ heureDebut: null, heureFin: null })
  })
})
