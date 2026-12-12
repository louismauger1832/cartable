import { describe, expect, it } from 'vitest'
import { decouperLiens, etatDuRendu, extraireLiens, formaterNote, libelleEtat, libelleProfesseurs, nombreFr, type RenduDevoir } from '../../shared/cours'

/** Tests des fonctions pures de src/shared/cours.ts (états des rendus, notes, liens des descriptions). */

const MAINTENANT = Date.parse('2026-12-11T12:00:00Z')
const HIER = MAINTENANT - 86_400_000
const DEMAIN = MAINTENANT + 86_400_000

const rendu = (r: Partial<RenduDevoir>): RenduDevoir => ({ statut: 'nouveau', enRetard: false, note: null, piecesJointes: [], lien: null, ...r })

describe('etatDuRendu', () => {
  it('à faire : pas rendu, échéance future ou sans date', () => {
    expect(etatDuRendu({ echeance: DEMAIN, rendu: rendu({}) }, MAINTENANT)).toBe('a_faire')
    expect(etatDuRendu({ echeance: null, rendu: rendu({}) }, MAINTENANT)).toBe('a_faire')
    expect(etatDuRendu({ echeance: DEMAIN, rendu: null }, MAINTENANT)).toBe('a_faire')
  })

  it('en retard : pas rendu et échéance passée, ou repris après la date, ou marqué en retard', () => {
    expect(etatDuRendu({ echeance: HIER, rendu: rendu({}) }, MAINTENANT)).toBe('en_retard')
    expect(etatDuRendu({ echeance: HIER, rendu: rendu({ statut: 'repris' }) }, MAINTENANT)).toBe('en_retard')
    expect(etatDuRendu({ echeance: null, rendu: rendu({ enRetard: true }) }, MAINTENANT)).toBe('en_retard')
    expect(etatDuRendu({ echeance: HIER, rendu: null }, MAINTENANT)).toBe('en_retard')
  })

  it('rendu : remis (même en retard), ou retourné sans note', () => {
    expect(etatDuRendu({ echeance: HIER, rendu: rendu({ statut: 'rendu', enRetard: true }) }, MAINTENANT)).toBe('rendu')
    expect(etatDuRendu({ echeance: DEMAIN, rendu: rendu({ statut: 'retourne' }) }, MAINTENANT)).toBe('rendu')
  })

  it('noté : retourné avec une note (y compris 0)', () => {
    expect(etatDuRendu({ echeance: HIER, rendu: rendu({ statut: 'retourne', note: 0 }) }, MAINTENANT)).toBe('note')
    // Note visible mais travail repris par l'élève : ce n'est plus « noté ».
    expect(etatDuRendu({ echeance: DEMAIN, rendu: rendu({ statut: 'repris', note: 12 }) }, MAINTENANT)).toBe('a_faire')
  })
})

describe('notes et libellés', () => {
  it('nombres et notes à la française', () => {
    expect(nombreFr(15.5)).toBe('15,5')
    expect(nombreFr(12)).toBe('12')
    expect(nombreFr(13.333333)).toBe('13,33')
    expect(formaterNote(7.5, 10)).toBe('7,5/10')
    expect(formaterNote(18, null)).toBe('18')
  })

  it('libellés des états', () => {
    expect(libelleEtat('a_faire', { rendu: null, points: 20 })).toBe('À faire')
    expect(libelleEtat('en_retard', { rendu: null, points: 20 })).toBe('En retard')
    expect(libelleEtat('rendu', { rendu: rendu({ statut: 'rendu' }), points: 20 })).toBe('Rendu')
    expect(libelleEtat('rendu', { rendu: rendu({ statut: 'rendu', enRetard: true }), points: 20 })).toBe('Rendu en retard')
    expect(libelleEtat('rendu', { rendu: rendu({ statut: 'retourne' }), points: 20 })).toBe('Retourné')
    expect(libelleEtat('note', { rendu: rendu({ statut: 'retourne', note: 15.5 }), points: 20 })).toBe('Noté · 15,5/20')
  })
})

describe('nom des professeurs', () => {
  it('un seul, plusieurs, aucun', () => {
    expect(libelleProfesseurs(['Claire Exemple'])).toBe('Claire Exemple')
    expect(libelleProfesseurs(['Claire Exemple', 'Paul Modèle'])).toBe('Claire Exemple et 1 autre')
    expect(libelleProfesseurs(['A', 'B', 'C'])).toBe('A et 2 autres')
    expect(libelleProfesseurs([])).toBeNull()
  })
})

describe('liens des descriptions', () => {
  it('découpe le texte et retire la ponctuation finale', () => {
    expect(decouperLiens('Corrigé ici : https://exemple.fr/a.pdf. Merci')).toEqual([
      { lien: false, texte: 'Corrigé ici : ' },
      { lien: true, texte: 'https://exemple.fr/a.pdf', url: 'https://exemple.fr/a.pdf' },
      { lien: false, texte: '. Merci' }
    ])
  })

  it('parenthèses équilibrées gardées, parenthèse de phrase retirée', () => {
    expect(extraireLiens('voir https://fr.wikipedia.org/wiki/Suite_(math%C3%A9matiques).')).toEqual([
      'https://fr.wikipedia.org/wiki/Suite_(math%C3%A9matiques)'
    ])
    expect(extraireLiens('(le site https://exemple.fr/page)')).toEqual(['https://exemple.fr/page'])
  })

  it('plusieurs liens, aucun lien, schémas refusés', () => {
    expect(extraireLiens('a http://a.fr/x et https://b.fr/y\nfin')).toEqual(['http://a.fr/x', 'https://b.fr/y'])
    expect(decouperLiens('Pas de lien.')).toEqual([{ lien: false, texte: 'Pas de lien.' }])
    expect(extraireLiens('javascript:alert(1) ftp://a.fr')).toEqual([])
    expect(decouperLiens('')).toEqual([])
  })
})
