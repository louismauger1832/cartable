import { describe, expect, it } from 'vitest'
import { construireArbre, type LibelleBrut } from './libelles'

const L = (id: string, name: string, threadsUnread = 0, extra: Partial<LibelleBrut> = {}): LibelleBrut => ({
  id,
  name,
  type: 'user',
  labelListVisibility: 'labelShow',
  threadsUnread,
  ...extra
})

describe('arbre des libellés (professeurs comme dossiers)', () => {
  it('imbrique « Prof/Sous », trie en français, additionne les non-lus', () => {
    const arbre = construireArbre([
      L('Label_3', 'Mme Martin (Maths)/DS', 2),
      L('Label_1', 'Mme Martin (Maths)', 1),
      L('Label_4', 'M. Élie (Physique)', 0),
      L('Label_5', 'Mme Martin (Maths)/Devoirs maison', 3),
      L('Label_2', 'M. Durand (Anglais)', 4),
      { id: 'INBOX', name: 'INBOX', type: 'system', threadsUnread: 9 }
    ])
    expect(arbre.map((d) => d.nom)).toEqual(['M. Durand (Anglais)', 'M. Élie (Physique)', 'Mme Martin (Maths)'])
    const martin = arbre[2]
    expect(martin).toMatchObject({ id: 'Label_1', chemin: 'Mme Martin (Maths)', nonLus: 1, nonLusTotal: 6 })
    expect(martin.enfants.map((d) => [d.nom, d.id, d.chemin])).toEqual([
      ['Devoirs maison', 'Label_5', 'Mme Martin (Maths)/Devoirs maison'],
      ['DS', 'Label_3', 'Mme Martin (Maths)/DS']
    ])
  })

  it('crée un parent sans identifiant si seul « Prof/Sous » existe', () => {
    const arbre = construireArbre([L('Label_9', 'Prof/Sous/Encore', 5)])
    expect(arbre).toHaveLength(1)
    expect(arbre[0]).toMatchObject({ id: null, nom: 'Prof', nonLus: 0, nonLusTotal: 5 })
    expect(arbre[0].enfants[0]).toMatchObject({ id: null, nom: 'Sous', nonLusTotal: 5 })
    expect(arbre[0].enfants[0].enfants[0]).toMatchObject({ id: 'Label_9', nom: 'Encore', nonLus: 5 })
  })

  it('ignore libellés système, masqués, vides ; tri numérique', () => {
    const arbre = construireArbre([
      L('a', 'Chapitre 10'),
      L('b', 'Chapitre 2'),
      L('c', 'Caché', 0, { labelListVisibility: 'labelHide' }),
      L('d', '   '),
      { id: 'UNREAD', name: 'UNREAD', type: 'system' }
    ])
    expect(arbre.map((d) => d.nom)).toEqual(['Chapitre 2', 'Chapitre 10'])
  })

  it('compteurs absents ou négatifs ramenés à 0', () => {
    const arbre = construireArbre([L('a', 'X', -3), { id: 'b', name: 'Y', type: 'user' }])
    expect(arbre.map((d) => d.nonLus)).toEqual([0, 0])
  })
})
