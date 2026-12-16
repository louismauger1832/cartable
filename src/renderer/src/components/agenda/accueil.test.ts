import { describe, expect, it } from 'vitest'
import type { EvenementAgenda } from '../../../../shared/agenda'
import { elementsDuJour } from './accueil'

const ev = (id: string, partiel: Partial<EvenementAgenda>): EvenementAgenda => ({
  id,
  titre: id,
  debut: '2026-12-16',
  fin: '2026-12-16',
  journeeEntiere: false,
  ...partiel
})

describe('tuile « Aujourd’hui » de l’Accueil', () => {
  it('évaluations et devoirs du jour en tête, puis journée entière, puis cours par heure', () => {
    const r = elementsDuJour(
      [
        ev('Physique', { heureDebut: '10:00', heureFin: '11:00', lieu: 'B12' }),
        ev('Sortie', { journeeEntiere: true }),
        ev('Maths', { heureDebut: '08:00', heureFin: '09:00' }),
        ev('Demain', { debut: '2026-12-17', fin: '2026-12-17', heureDebut: '08:00' })
      ],
      [
        { id: 'x', date: '2026-12-16', matiere: 'NSI', intitule: 'DS arbres' },
        { id: 'y', date: '2026-12-18', matiere: 'Maths', intitule: 'DM' }
      ],
      [{ id: 'd', titre: 'TP', matiere: 'SVT', echeance: '2026-12-16', heure: '18:00' }],
      '2026-12-16',
      '10:30'
    )
    expect(r.map((e) => e.titre)).toEqual(['DS arbres', 'TP', 'Sortie', 'Maths', 'Physique'])
    expect(r[1].heure).toBe('avant 18:00')
    expect(r[2].heure).toBe('Journée')
    expect(r.find((e) => e.titre === 'Maths')).toMatchObject({ passe: true, enCours: false })
    expect(r.find((e) => e.titre === 'Physique')).toMatchObject({ enCours: true, passe: false, detail: 'B12' })
  })

  it('cours sur plusieurs jours : toute la journée, jamais « passé »', () => {
    const r = elementsDuJour([ev('Stage', { debut: '2026-12-15', fin: '2026-12-18', heureDebut: '09:00' })], [], null, '2026-12-16', '23:00')
    expect(r).toEqual([expect.objectContaining({ heure: 'Journée', passe: false, enCours: false })])
  })

  it('rien aujourd’hui', () => {
    expect(elementsDuJour([], [], null, '2026-12-16', '12:00')).toEqual([])
  })
})
