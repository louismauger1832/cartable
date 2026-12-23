import { describe, expect, it } from 'vitest'
import { devoirsDepuisCacheCours } from './cours'
import { VERSION_CACHE_COURS } from '../../shared/cours'

const MAINTENANT = new Date('2026-12-11T09:00:00Z')

function devoir(id: string, echeance: number | null, autre: Record<string, unknown> = {}) {
  return {
    id,
    matiereId: 'm1',
    titre: `Devoir ${id}`,
    description: '',
    echeance,
    echeanceHeure: false,
    creation: 0,
    miseAJour: 0,
    genre: 'devoir',
    points: null,
    themeId: null,
    piecesJointes: [],
    lien: `https://classroom.google.com/c/x/a/${id}`,
    rendu: null,
    ...autre
  }
}

const cache = (devoirs: unknown[], compte: string | null = 'louis@lycee.fr') => ({
  version: VERSION_CACHE_COURS,
  compte,
  misAJour: 0,
  donnees: { matieres: [{ id: 'm1', nom: 'Maths', section: null, couleur: '#fff', lien: null }], devoirs, supports: [], themes: [] },
  couleurs: {}
})

describe('devoirs lus dans le cache du module Cours', () => {
  it('garde les devoirs à faire avec échéance, en jour et heure de Paris', () => {
    const l = devoirsDepuisCacheCours(
      cache([
        devoir('a', Date.UTC(2026, 11, 15, 22, 59)), // sans heure : 23 h 59 heure de Paris
        devoir('b', Date.UTC(2026, 11, 14, 7, 0), { echeanceHeure: true }),
        devoir('c', null), // sans date limite
        devoir('d', Date.UTC(2026, 11, 16), { rendu: { statut: 'rendu', enRetard: false, note: null, piecesJointes: [], lien: null } }),
        devoir('e', Date.UTC(2026, 11, 1)), // échéance passée : en retard
        { id: 'f' } // mal formé
      ]),
      'louis@lycee.fr',
      MAINTENANT,
      new Set(['a', 'b', 'c', 'd', 'e', 'f'].map((id) => `m1/${id}`))
    )
    expect(l).toEqual([
      { id: 'a', titre: 'Devoir a', matiere: 'Maths', echeance: '2026-12-15', lien: 'https://classroom.google.com/c/x/a/a' },
      { id: 'b', titre: 'Devoir b', matiere: 'Maths', echeance: '2026-12-14', heure: '08:00', lien: 'https://classroom.google.com/c/x/a/b' }
    ])
  })

  it('seulement les devoirs choisis par Louis', () => {
    const c = cache([devoir('a', Date.UTC(2026, 11, 15)), devoir('b', Date.UTC(2026, 11, 16))])
    expect(devoirsDepuisCacheCours(c, null, MAINTENANT, new Set(['m1/b', 'm2/a']))?.map((d) => d.id)).toEqual(['b'])
    expect(devoirsDepuisCacheCours(c, null, MAINTENANT, new Set())).toEqual([])
  })

  it('cache absent, d’une autre version ou d’un autre compte : null', () => {
    expect(devoirsDepuisCacheCours(null, 'louis@lycee.fr', MAINTENANT, new Set())).toBeNull()
    expect(devoirsDepuisCacheCours({ ...cache([]), version: VERSION_CACHE_COURS + 1 }, 'louis@lycee.fr', MAINTENANT, new Set())).toBeNull()
    expect(devoirsDepuisCacheCours(cache([], 'autre@lycee.fr'), 'louis@lycee.fr', MAINTENANT, new Set())).toBeNull()
    expect(devoirsDepuisCacheCours({ version: VERSION_CACHE_COURS, donnees: {} }, null, MAINTENANT, new Set())).toBeNull()
    expect(devoirsDepuisCacheCours(cache([]), 'louis@lycee.fr', MAINTENANT, new Set())).toEqual([])
  })
})
