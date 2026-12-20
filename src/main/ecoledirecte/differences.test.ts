import { describe, expect, it } from 'vitest'
import type { CoursED, NoteED } from '../../shared/ecoledirecte'
import { deMatiere, differences, heure, matiereTitre } from './differences'

const note = (id: string, extra: Partial<NoteED> = {}): NoteED => ({
  id,
  codeMatiere: 'MATHS',
  matiere: 'MATHEMATIQUES',
  devoir: 'Contrôle',
  date: '2026-12-18',
  valeur: 15.5,
  texte: '15,5',
  sur: 20,
  coef: 1,
  moyenneClasse: null,
  min: null,
  max: null,
  periode: 'A002',
  nonSignificative: false,
  ...extra
})

const cours = (id: string, debut: string, extra: Partial<CoursED> = {}): CoursED => ({
  id,
  debut,
  fin: debut.replace(/T(\d{2})/, (_, h: string) => `T${String(Number(h) + 1).padStart(2, '0')}`),
  matiere: 'ANGLAIS LV1',
  codeMatiere: 'ANGL',
  professeur: 'MME PROF-DEUX',
  salle: 'B12',
  couleur: null,
  annule: false,
  modifie: false,
  type: 'cours',
  ...extra
})

const MAINTENANT = new Date(2026, 11, 21, 7, 30) // lundi 21/12/2026 7 h 30
const PERIODE = { debut: '2026-12-21', fin: '2027-01-03' }

describe('mise en forme', () => {
  it('matières, élision et heures', () => {
    expect(matiereTitre('ANGLAIS LV1')).toBe('Anglais lv1')
    expect(matiereTitre('Mathématiques')).toBe('Mathématiques')
    expect(deMatiere('ANGLAIS LV1')).toBe('d’anglais lv1')
    expect(deMatiere('HISTOIRE-GEOGRAPHIE')).toBe('d’histoire-geographie')
    expect(deMatiere('PHYSIQUE')).toBe('de physique')
    expect(heure('2026-12-24T10:00:00')).toBe('10 h')
    expect(heure('2026-12-24T08:30:00')).toBe('8 h 30')
  })
})

describe('différences entre deux actualisations', () => {
  it('nouvelle note : titre, id stable, cible la fenêtre École Directe', () => {
    const a = differences({ notes: [note('n-1')], edt: [] }, PERIODE, { notes: [note('n-1'), note('n-2', { coef: 0.5, devoir: 'DM' })], edt: [] }, MAINTENANT)
    expect(a).toEqual([
      {
        id: 'ed-note-n-2',
        type: 'note',
        source: 'ecoledirecte',
        titre: 'Nouvelle note en Mathematiques : 15,5/20',
        detail: 'DM · coef 0,5',
        date: MAINTENANT.toISOString(),
        cible: { outil: 'ecole-directe' }
      }
    ])
  })

  it('note non numérique : texte seul', () => {
    const a = differences({ notes: [], edt: [] }, PERIODE, { notes: [note('n-3', { valeur: null, texte: 'Abs', matiere: 'ANGLAIS LV1' })], edt: [] }, MAINTENANT)
    expect(a[0].titre).toBe('Nouvelle note en Anglais lv1 : Abs')
  })

  it('cours devenu annulé, puis modifié ; rien de répété à l’actualisation suivante', () => {
    const avant = [cours('c-1', '2026-12-24T10:00:00'), cours('c-2', '2026-12-22T14:00:00', { matiere: 'PHYSIQUE' })]
    const apres = [cours('c-1', '2026-12-24T10:00:00', { annule: true }), cours('c-2', '2026-12-22T14:00:00', { matiere: 'PHYSIQUE', modifie: true, salle: 'C3' })]
    const a = differences({ notes: [], edt: avant }, PERIODE, { notes: [], edt: apres }, MAINTENANT)
    expect(a.map((x) => [x.id, x.titre])).toEqual([
      ['ed-edt-c-1-annule', 'Cours d’anglais lv1 annulé jeudi 10 h'],
      ['ed-edt-c-2-modifie', 'Cours de physique modifié mardi 14 h']
    ])
    expect(a[0].detail).toBe('jeudi 24 décembre, 10 h – 11 h · salle B12 · MME PROF-DEUX')
    expect(a[0].type).toBe('edt')
    expect(differences({ notes: [], edt: apres }, PERIODE, { notes: [], edt: apres }, MAINTENANT)).toEqual([])
  })

  it('cours nouveau dans la période connue et déjà annulé (déplacé) : signalé ; hors période connue : ignoré', () => {
    const apres = [cours('c-9', '2026-12-23T09:00:00', { annule: true }), cours('c-10', '2027-01-05T09:00:00', { annule: true })]
    const a = differences({ notes: [], edt: [] }, PERIODE, { notes: [], edt: apres }, MAINTENANT)
    expect(a.map((x) => x.id)).toEqual(['ed-edt-c-9-annule'])
  })

  it('cours déjà passé : ignoré', () => {
    const passe = new Date(2026, 11, 24, 18)
    const a = differences({ notes: [], edt: [cours('c-1', '2026-12-24T10:00:00')] }, PERIODE, { notes: [], edt: [cours('c-1', '2026-12-24T10:00:00', { annule: true })] }, passe)
    expect(a).toEqual([])
  })
})
