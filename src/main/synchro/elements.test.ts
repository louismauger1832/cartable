import { describe, expect, it } from 'vitest'
import { comparer, lireNomFichier, nomFichier } from './elements'

describe('synchronisation des surlignages et des conversations', () => {
  it('le plus récent gagne, à la seconde près ; inconnus envoyés ou reçus', () => {
    const r = comparer(
      [
        { id: 'a', maj: 10_500 },
        { id: 'b', maj: 20_000 },
        { id: 'c', maj: 30_900 },
        { id: 'seul-ici', maj: 1 }
      ],
      [
        { id: 'a', maj: 10_000 },
        { id: 'b', maj: 25_000 },
        { id: 'c', maj: 30_000 },
        { id: 'seul-la', maj: 5 }
      ]
    )
    expect(r.envoyer.sort()).toEqual(['seul-ici'])
    expect(r.recevoir.sort()).toEqual(['b', 'seul-la'])
  })

  it('noms de fichier : collection et identifiant sûrs seulement', () => {
    expect(lireNomFichier(nomFichier('conversations', '1111-2222'))).toEqual({ collection: 'conversations', id: '1111-2222' })
    expect(lireNomFichier('surlignages-ab12.bin')).toEqual({ collection: 'surlignages', id: 'ab12' })
    expect(lireNomFichier('autre-ab12.bin')).toBeNull()
    expect(lireNomFichier('conversations-../x.bin')).toBeNull()
    expect(comparer([{ id: '../x', maj: 9e12 }], [])).toEqual({ envoyer: [], recevoir: [] })
  })
})
