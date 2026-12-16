import { describe, expect, it } from 'vitest'
import type { Dossier } from '../../../../shared/gmail'
import { cheminsParents, formaterDateComplete, formaterDateListe, formaterTaille, ilYA, initiale, listePersonnes, TEINTES_PERSONNES, teinteDe, trouverDossier } from './format'

// Dates construites en heure locale : les tests ne dépendent pas du fuseau de la machine.
const MAINTENANT = new Date(2026, 11, 11, 16, 30).getTime() // vendredi 11 décembre 2026

describe('dates de la liste', () => {
  it('aujourd’hui → heure, hier, cette semaine → jour, cette année → jour + mois, sinon date', () => {
    expect(formaterDateListe(new Date(2026, 11, 11, 8, 5).getTime(), MAINTENANT)).toBe('08:05')
    expect(formaterDateListe(new Date(2026, 11, 10, 23, 59).getTime(), MAINTENANT)).toBe('hier')
    expect(formaterDateListe(new Date(2026, 11, 7, 10).getTime(), MAINTENANT)).toBe('lun.')
    expect(formaterDateListe(new Date(2026, 11, 3, 10).getTime(), MAINTENANT)).toBe('3 déc.')
    expect(formaterDateListe(new Date(2025, 11, 3, 10).getTime(), MAINTENANT)).toBe('03/12/2025')
    expect(formaterDateListe(0, MAINTENANT)).toBe('')
  })

  it('date future (horloge décalée) → heure', () => {
    expect(formaterDateListe(new Date(2026, 11, 12, 9, 0).getTime(), MAINTENANT)).toBe('09:00')
  })

  it('date complète', () => {
    expect(formaterDateComplete(new Date(2026, 11, 10, 8, 0).getTime())).toBe('jeudi 10 décembre 2026 à 08:00')
  })
})

describe('mis à jour il y a…', () => {
  it('à l’instant, minutes, heures, jour', () => {
    expect(ilYA(null, MAINTENANT)).toBe('jamais mis à jour')
    expect(ilYA(MAINTENANT - 10_000, MAINTENANT)).toBe('mis à jour à l’instant')
    expect(ilYA(MAINTENANT - 5 * 60_000, MAINTENANT)).toBe('mis à jour il y a 5 min')
    expect(ilYA(MAINTENANT - 3 * 3_600_000, MAINTENANT)).toBe('mis à jour il y a 3 h')
    expect(ilYA(new Date(2026, 11, 3, 10).getTime(), MAINTENANT)).toBe('mis à jour le 3 déc.')
  })
})

describe('divers', () => {
  it('tailles', () => {
    expect(formaterTaille(0)).toBe('')
    expect(formaterTaille(850)).toBe('850 o')
    expect(formaterTaille(12_300)).toBe('12 Ko')
    expect(formaterTaille(1_468_006)).toBe('1,4 Mo')
  })

  it('initiales et listes de personnes', () => {
    expect(initiale('élodie')).toBe('É')
    expect(initiale('"  (Vie scolaire)')).toBe('V')
    expect(initiale('')).toBe('?')
    const p = (nom: string): { nom: string; adresse: string } => ({ nom, adresse: `${nom}@x.example` })
    expect(listePersonnes([p('Louis'), p('Parents')])).toBe('Louis, Parents')
    expect(listePersonnes([p('A'), p('B'), p('C'), p('D'), p('E')])).toBe('A, B, C et 2 autres')
    expect(listePersonnes([{ nom: '', adresse: 'a@b.example' }])).toBe('a@b.example')
  })

  it('recherche dans l’arbre et parents à déplier', () => {
    const arbre: Dossier[] = [
      { id: null, nom: 'Prof', chemin: 'Prof', nonLus: 0, nonLusTotal: 1, enfants: [{ id: 'Label_2', nom: 'DS', chemin: 'Prof/DS', nonLus: 1, nonLusTotal: 1, enfants: [] }] }
    ]
    expect(trouverDossier(arbre, 'Label_2')?.chemin).toBe('Prof/DS')
    expect(trouverDossier(arbre, 'Label_9')).toBeNull()
    expect(cheminsParents('A/B/C')).toEqual(['A', 'A/B'])
    expect(cheminsParents('A')).toEqual([])
  })
  it('teinte stable par personne, prise dans la palette', () => {
    expect(teinteDe('Mme Martin')).toBe(teinteDe('  mme martin '))
    expect(TEINTES_PERSONNES).toContain(teinteDe('Vie scolaire'))
    expect(TEINTES_PERSONNES).toContain(teinteDe(''))
  })
})
