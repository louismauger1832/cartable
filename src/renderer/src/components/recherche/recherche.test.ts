import { describe, expect, it } from 'vitest'
import type { DonneesCours } from '../../../../shared/cours'
import { chercherCours } from './RechercheGlobale'

const donnees = {
  matieres: [{ id: 'm1', nom: 'Réseau' }],
  themes: [],
  devoirs: [{ id: 'd1', matiereId: 'm1', titre: 'TP 4 : découpage en sous-réseaux', description: 'VLSM', piecesJointes: [] }],
  supports: [{ id: 's1', matiereId: 'm1', titre: 'Cours 3', description: 'Adresses IPv4 et masques', piecesJointes: [{ type: 'drive', titre: 'Cours3_IPv4.pdf', url: 'u', driveId: 'D1' }] }]
} as unknown as DonneesCours

describe('recherche globale dans les cours', () => {
  it('tous les mots, sans accents ni casse, dans le titre, la description ou les pièces jointes', () => {
    expect(chercherCours(donnees, 'decoupage RESEAUX').map((x) => x.id)).toEqual(['d1'])
    const s = chercherCours(donnees, 'ipv4 masques')
    expect(s).toEqual([{ id: 's1', titre: 'Cours 3', detail: 'Support · Réseau', pdf: expect.objectContaining({ driveId: 'D1' }) }])
    expect(chercherCours(donnees, 'physique')).toEqual([])
    expect(chercherCours(null, 'x')).toEqual([])
  })
})
