import { describe, expect, it } from 'vitest'
import { construireJours, deplacer, enSemaines, horaire, periodeVue } from './grille'

describe('périodes des vues', () => {
  it('semaine du lundi au dimanche', () => {
    expect(periodeVue('semaine', '2026-12-11')).toEqual({ debut: '2026-12-07', fin: '2026-12-13' })
  })

  it('mois : semaines complètes autour du mois', () => {
    expect(periodeVue('mois', '2026-12-11')).toEqual({ debut: '2026-11-30', fin: '2027-01-03' })
    // Février 2027 commence un lundi et finit un dimanche : 4 semaines pile.
    expect(periodeVue('mois', '2027-02-14')).toEqual({ debut: '2027-02-01', fin: '2027-02-28' })
  })

  it('navigation', () => {
    expect(deplacer('semaine', '2026-12-11', 1)).toBe('2026-12-14')
    expect(deplacer('semaine', '2026-12-11', -1)).toBe('2026-11-30')
    expect(deplacer('mois', '2026-12-11', 1)).toBe('2027-01-01')
    expect(deplacer('mois', '2026-01-31', -1)).toBe('2025-12-01')
  })
})

describe('regroupement par jour', () => {
  const evaluations = [
    { id: 'e1', date: '2026-12-09', matiere: 'Maths', intitule: 'DS' },
    { id: 'e2', date: '2026-12-25', matiere: 'Anglais', intitule: 'hors semaine' }
  ]
  const evenements = [
    { id: 'p', titre: 'Piano', debut: '2026-12-09', fin: '2026-12-09', journeeEntiere: false, heureDebut: '17:00', heureFin: '18:00' },
    { id: 'm', titre: 'Médecin', debut: '2026-12-09', fin: '2026-12-09', journeeEntiere: false, heureDebut: '08:30', heureFin: '09:00' },
    { id: 'v', titre: 'Vacances', debut: '2026-12-12', fin: '2027-01-04', journeeEntiere: true },
    { id: 'n', titre: 'Soirée', debut: '2026-12-10', fin: '2026-12-11', journeeEntiere: false, heureDebut: '22:00', heureFin: '02:00' }
  ]

  it('semaine : 7 jours, évaluation d’abord puis par heure ; événements sur plusieurs jours répétés', () => {
    const jours = construireJours('semaine', '2026-12-11', evenements, evaluations)
    expect(jours.map((j) => j.date)).toEqual(['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13'])
    expect(jours[2]!.elements.map((e) => e.titre)).toEqual(['DS', 'Médecin', 'Piano'])
    expect(jours[2]!.elements[0]).toMatchObject({ type: 'evaluation', matiere: 'Maths', evaluationId: 'e1' })
    expect(jours[5]!.elements.map((e) => e.titre)).toEqual(['Vacances'])
    expect(jours[6]!.elements[0]).toMatchObject({ titre: 'Vacances', suite: true })
    // À cheval sur minuit : début le premier jour, « jusqu'à » le lendemain.
    expect(horaire(jours[3]!.elements[0]!)).toBe('22:00')
    expect(horaire(jours[4]!.elements[0]!)).toBe('jusqu’à 02:00')
    expect(horaire(jours[2]!.elements[1]!)).toBe('08:30 – 09:00')
    expect(horaire(jours[2]!.elements[0]!)).toBe('')
    expect(jours.every((j) => !j.horsMois)).toBe(true)
  })

  it('mois : jours hors du mois marqués, découpe en semaines', () => {
    const jours = construireJours('mois', '2026-12-11', evenements, evaluations)
    expect(jours).toHaveLength(35)
    expect(jours[0]).toMatchObject({ date: '2026-11-30', horsMois: true })
    expect(jours[1]).toMatchObject({ date: '2026-12-01', horsMois: false })
    expect(jours.find((j) => j.date === '2026-12-25')!.elements.map((e) => e.titre)).toEqual(['hors semaine', 'Vacances'])
    // Les vacances s'arrêtent à la fin de la grille.
    expect(jours.filter((j) => j.elements.some((e) => e.titre === 'Vacances'))).toHaveLength(23)
    expect(enSemaines(jours).map((s) => s.length)).toEqual([7, 7, 7, 7, 7])
  })
})
