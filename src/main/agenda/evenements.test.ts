import { describe, expect, it } from 'vitest'
import {
  corpsEvaluation,
  filtrerPeriode,
  identifiantValide,
  lireEvaluation,
  lireEvaluations,
  lireEvenement,
  lireMatieres,
  urlEvenements
} from './evenements'

describe('construction des événements « évaluation »', () => {
  it('journée entière, fin exclusive au lendemain, titre et description', () => {
    expect(corpsEvaluation({ matiere: 'Maths', date: '2026-12-31', intitule: 'DS' })).toEqual({
      summary: '[Maths] DS',
      description: 'Ajouté par Cartable',
      start: { date: '2026-12-31' },
      end: { date: '2027-01-01' },
      transparency: 'transparent'
    })
  })

  it('relit une évaluation, ignore les annulées et les illisibles', () => {
    expect(lireEvaluation({ id: 'e1', summary: '[Physique] TP noté', start: { date: '2026-12-15' } })).toEqual({
      id: 'e1',
      date: '2026-12-15',
      matiere: 'Physique',
      intitule: 'TP noté'
    })
    expect(lireEvaluation({ id: 'e2', status: 'cancelled', summary: '[A] B', start: { date: '2026-12-15' } })).toBeNull()
    expect(lireEvaluation({ summary: '[A] B', start: { date: '2026-12-15' } })).toBeNull()
    expect(lireEvaluation({ id: 'e3', summary: '[A] B', start: { date: 'demain' } })).toBeNull()
    // Créée à la main dans Google avec une heure : jour de Paris.
    expect(lireEvaluation({ id: 'e4', summary: 'Oral', start: { dateTime: '2026-12-15T23:30:00Z' } })).toEqual({
      id: 'e4',
      date: '2026-12-16',
      matiere: '',
      intitule: 'Oral'
    })
    expect(lireEvaluations([
      { id: 'b', summary: '[Maths] B', start: { date: '2026-12-20' } },
      { id: 'a', summary: '[Maths] A', start: { date: '2026-12-12' } }
    ]).map((e) => e.id)).toEqual(['a', 'b'])
  })
})

describe('événements de l’agenda principal', () => {
  it('journée entière sur plusieurs jours : dernier jour inclus', () => {
    expect(lireEvenement({ id: 'v', summary: 'Vacances', start: { date: '2026-12-19' }, end: { date: '2027-01-05' } })).toEqual({
      id: 'v',
      titre: 'Vacances',
      debut: '2026-12-19',
      fin: '2027-01-04',
      journeeEntiere: true
    })
  })

  it('avec heure : jour et heures de Paris, minuit pile ne déborde pas', () => {
    expect(
      lireEvenement({
        id: 'c',
        summary: ' Cours de piano ',
        location: 'Conservatoire',
        start: { dateTime: '2026-12-11T17:00:00+01:00' },
        end: { dateTime: '2026-12-11T18:00:00+01:00' }
      })
    ).toEqual({
      id: 'c',
      titre: 'Cours de piano',
      debut: '2026-12-11',
      fin: '2026-12-11',
      journeeEntiere: false,
      heureDebut: '17:00',
      heureFin: '18:00',
      lieu: 'Conservatoire'
    })
    const soiree = lireEvenement({ id: 's', start: { dateTime: '2026-12-11T21:00:00+01:00' }, end: { dateTime: '2026-12-12T00:00:00+01:00' } })
    expect(soiree).toMatchObject({ titre: '(sans titre)', debut: '2026-12-11', fin: '2026-12-11', heureFin: '00:00' })
    const nuit = lireEvenement({ id: 'n', start: { dateTime: '2026-12-11T22:00:00Z' }, end: { dateTime: '2026-12-12T02:00:00Z' } })
    expect(nuit).toMatchObject({ debut: '2026-12-11', fin: '2026-12-12', heureDebut: '23:00', heureFin: '03:00' })
    expect(lireEvenement({ id: 'x', status: 'cancelled', start: { date: '2026-12-11' } })).toBeNull()
    expect(lireEvenement({ id: 'y' })).toBeNull()
  })

  it('filtre une période par chevauchement', () => {
    const liste = [
      { id: '1', titre: 'a', debut: '2026-12-01', fin: '2026-12-31', journeeEntiere: true },
      { id: '2', titre: 'b', debut: '2026-12-20', fin: '2026-12-20', journeeEntiere: true },
      { id: '3', titre: 'c', debut: '2026-11-01', fin: '2026-11-02', journeeEntiere: true }
    ]
    expect(filtrerPeriode(liste, '2026-12-07', '2026-12-13').map((e) => e.id)).toEqual(['1'])
  })

  it('URL de lecture : bornes avec marge, événements uniques, fuseau de Paris, agenda encodé', () => {
    const u = new URL(urlEvenements('abc@group.calendar.google.com', '2026-12-07', '2026-12-13', 'p2'))
    expect(u.pathname).toBe('/calendar/v3/calendars/abc%40group.calendar.google.com/events')
    expect(u.searchParams.get('timeMin')).toBe('2026-12-06T00:00:00Z')
    expect(u.searchParams.get('timeMax')).toBe('2026-12-15T00:00:00Z')
    expect(u.searchParams.get('singleEvents')).toBe('true')
    expect(u.searchParams.get('timeZone')).toBe('Europe/Paris')
    expect(u.searchParams.get('pageToken')).toBe('p2')
  })
})

describe('matières et identifiants', () => {
  it('classes actives, sans doublon ni crochets, triées à la française', () => {
    expect(
      lireMatieres([
        { name: 'Physique', courseState: 'ACTIVE' },
        { name: 'Anglais' },
        { name: 'Ancienne', courseState: 'ARCHIVED' },
        { name: 'anglais ' },
        { name: '[Maths]' },
        { name: 'Éco' },
        { name: '' }
      ])
    ).toEqual(['Anglais', 'Éco', 'Maths', 'Physique'])
  })

  it('identifiants sûrs seulement', () => {
    expect(identifiantValide('abc123_def')).toBe(true)
    expect(identifiantValide('x@group.calendar.google.com')).toBe(true)
    expect(identifiantValide('../calendars')).toBe(false)
    expect(identifiantValide('a/b')).toBe(false)
    expect(identifiantValide('')).toBe(false)
    expect(identifiantValide(42)).toBe(false)
  })
})
