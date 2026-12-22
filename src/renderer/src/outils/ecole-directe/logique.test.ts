import { describe, expect, it } from 'vitest'
import type { CoursED, DonneesED, EtatED, EvenementVieScolaireED, MoyenneMatiereED, NoteED, PeriodeED } from '../../../../shared/ecoledirecte'
import {
  bornesSemaine,
  cleJour,
  compteursVie,
  couleurMatiere,
  couleurNotes,
  dateLongue,
  doitOublierDonnees,
  estPeriodeAnnuelle,
  notesDePeriode,
  depuis,
  doitActualiserALOuverture,
  evenementsFiltres,
  formaterNombre,
  initiales,
  libelleJustification,
  libelleSemaine,
  lireHeure,
  lireJour,
  lundiDe,
  matieresDePeriode,
  messageNonConnecte,
  moyennePonderee,
  PALETTE_MATIERES,
  periodeParDefaut,
  positionJauge,
  resumePeriode,
  semaine,
  semainesDuCache,
  surVingt,
  tendance,
  traceCourbe,
  vueED
} from './logique'

// Données d'exemple écrites à la main (aucune donnée réelle).

const etat = (autre: Partial<EtatED> = {}): EtatED => ({
  phase: 'connecte',
  compte: { nom: 'Élève Exemple', classe: 'Terminale 3', etablissement: 'Lycée Exemple' },
  question: null,
  erreur: null,
  derniereMaj: null,
  enCours: false,
  chiffrementDisponible: true,
  ...autre
})

const note = (id: string, autre: Partial<NoteED> = {}): NoteED => ({
  id,
  codeMatiere: 'MATHS',
  matiere: 'Mathématiques',
  devoir: `Devoir ${id}`,
  date: '2026-10-01',
  valeur: 10,
  texte: '10',
  sur: 20,
  coef: 1,
  moyenneClasse: null,
  min: null,
  max: null,
  periode: 'A001',
  nonSignificative: false,
  ...autre
})

const moyenne = (autre: Partial<MoyenneMatiereED> = {}): MoyenneMatiereED => ({
  codeMatiere: 'MATHS',
  matiere: 'Mathématiques',
  periode: 'A001',
  eleve: 14.25,
  classe: 11.8,
  min: 4,
  max: 18.5,
  coef: 4,
  professeurs: ['M. Prof'],
  ...autre
})

const periode = (id: string, debut: string, fin: string, autre: Partial<PeriodeED> = {}): PeriodeED => ({
  id,
  nom: id,
  debut,
  fin,
  moyenneGenerale: null,
  moyenneClasse: null,
  cloturee: false,
  ...autre
})

const cours = (id: string, debut: string, fin: string, autre: Partial<CoursED> = {}): CoursED => ({
  id,
  debut,
  fin,
  matiere: 'Physique-chimie',
  codeMatiere: 'PHCH',
  professeur: null,
  salle: null,
  couleur: null,
  annule: false,
  modifie: false,
  type: 'cours',
  ...autre
})

const evt = (id: string, type: EvenementVieScolaireED['type'], date: string, justifie: boolean | null): EvenementVieScolaireED => ({
  id,
  type,
  date,
  libelle: type,
  justifie,
  motif: null,
  duree: null
})

describe('vue à afficher', () => {
  it('les données en cache passent avant tout', () => {
    const d = { majLe: '2026-12-20T10:00:00' } as DonneesED
    expect(vueED(null, d, false, false)).toBe('donnees')
    expect(vueED(etat({ phase: 'erreur' }), d, true, true)).toBe('donnees')
  })
  it('sans données : chargement, indisponible, non connecté, attente', () => {
    expect(vueED(null, null, false, false)).toBe('indisponible')
    expect(vueED(null, null, true, false)).toBe('chargement')
    expect(vueED(null, null, true, true)).toBe('indisponible')
    expect(vueED(etat({ phase: 'non_configure' }), null, true, true)).toBe('non_connecte')
    expect(vueED(etat({ phase: 'double_auth' }), null, true, true)).toBe('non_connecte')
    expect(vueED(etat({ phase: 'erreur' }), null, true, true)).toBe('non_connecte')
    expect(vueED(etat({ phase: 'connexion' }), null, true, true)).toBe('chargement')
    expect(vueED(etat(), null, true, true)).toBe('attente')
  })
  it('actualisation d’ouverture : une seule fois, et seulement connecté', () => {
    expect(doitActualiserALOuverture(etat(), false)).toBe(true)
    expect(doitActualiserALOuverture(etat(), true)).toBe(false)
    expect(doitActualiserALOuverture(etat({ phase: 'non_configure' }), false)).toBe(false)
    expect(doitActualiserALOuverture(null, false)).toBe(false)
  })
  it('oubli des données après Déconnecter ou changement de compte', () => {
    expect(doitOublierDonnees(etat(), etat({ phase: 'non_configure', compte: null }))).toBe(true)
    expect(doitOublierDonnees(null, etat({ phase: 'non_configure', compte: null }))).toBe(true)
    const autre = etat({ compte: { nom: 'Camille Autre', classe: null, etablissement: null } })
    expect(doitOublierDonnees(etat(), autre)).toBe(true)
    expect(doitOublierDonnees(etat(), etat({ enCours: true }))).toBe(false)
    expect(doitOublierDonnees(etat(), etat({ phase: 'erreur' }))).toBe(false)
    expect(doitOublierDonnees(etat({ phase: 'connexion', compte: null }), etat())).toBe(false)
    expect(doitOublierDonnees(null, etat())).toBe(false)
  })
  it('message du cas non connecté selon la phase', () => {
    expect(messageNonConnecte(etat({ phase: 'non_configure' })).titre).toMatch(/Connecte/)
    expect(messageNonConnecte(etat({ phase: 'double_auth' })).titre).toMatch(/réponse/)
    expect(messageNonConnecte(etat({ phase: 'erreur' })).titre).toMatch(/impossible/)
    expect(messageNonConnecte(null).detail).toMatch(/Paramètres → Connecteurs/)
  })
})

describe('nombres et dates', () => {
  it('nombres à la française', () => {
    expect(formaterNombre(15.5)).toBe('15,5')
    expect(formaterNombre(12.333)).toBe('12,33')
    expect(formaterNombre(12)).toBe('12')
    expect(formaterNombre(-1.5)).toBe('−1,5')
    expect(formaterNombre(null)).toBe('–')
    expect(formaterNombre(Number.NaN)).toBe('–')
    expect(formaterNombre(14.256, 1)).toBe('14,3')
  })
  it('jours et heures lus en heure locale', () => {
    const j = lireJour('2026-12-21') as Date
    expect([j.getFullYear(), j.getMonth(), j.getDate(), j.getHours()]).toEqual([2026, 11, 21, 0])
    const h = lireHeure('2026-12-21T08:30:00') as Date
    expect([h.getDate(), h.getHours(), h.getMinutes()]).toEqual([21, 8, 30])
    expect(lireHeure('2026-12-21 14:05')?.getHours()).toBe(14)
    expect(lireJour('n’importe quoi')).toBeNull()
    expect(cleJour(new Date(2026, 0, 5))).toBe('2026-01-05')
  })
  it('lundi de la semaine (dimanche compris)', () => {
    expect(cleJour(lundiDe(new Date(2026, 11, 20)))).toBe('2026-12-14') // dimanche
    expect(cleJour(lundiDe(new Date(2026, 11, 21)))).toBe('2026-12-21') // lundi
    expect(cleJour(lundiDe(new Date(2026, 11, 26, 15)))).toBe('2026-12-21') // samedi
  })
  it('libellés de semaine et de jour', () => {
    expect(libelleSemaine(new Date(2026, 11, 14), 5)).toBe('Semaine du 14 au 18 déc.')
    expect(libelleSemaine(new Date(2026, 11, 28), 6)).toBe('Semaine du 28 déc. au 2 janv.')
    expect(dateLongue('2026-12-21')).toBe('lundi 21 déc.')
  })
  it('dernière actualisation', () => {
    const maintenant = new Date(2026, 11, 20, 12, 0, 0)
    expect(depuis(null, maintenant)).toBe('jamais actualisé')
    expect(depuis(new Date(2026, 11, 20, 11, 59, 30).toISOString(), maintenant)).toBe('à l’instant')
    expect(depuis(new Date(2026, 11, 20, 11, 56).toISOString(), maintenant)).toBe('il y a 4 min')
    expect(depuis(new Date(2026, 11, 20, 9, 30).toISOString(), maintenant)).toBe('il y a 2 h')
    expect(depuis(new Date(2026, 11, 19, 18, 5).toISOString(), maintenant)).toBe('hier à 18h05')
    expect(depuis(new Date(2026, 11, 12, 9, 0).toISOString(), maintenant)).toBe('le 12 déc. à 9h00')
    expect(depuis('pas une date', maintenant)).toBe('date inconnue')
  })
  it('initiales', () => {
    expect(initiales('Élève Exemple')).toBe('ÉE')
    expect(initiales('Jean-Pierre Exemple')).toBe('JE')
    expect(initiales('Solo')).toBe('SO')
    expect(initiales('  ')).toBe('?')
  })
})

describe('notes', () => {
  it('période par défaut : en cours, sinon dernière ouverte, sinon dernière', () => {
    const periodes = [
      periode('A001', '2026-09-01', '2026-11-30', { cloturee: true }),
      periode('A002', '2026-12-01', '2027-02-28'),
      periode('A003', '2027-03-01', '2027-06-30')
    ]
    expect(periodeParDefaut(periodes, new Date(2026, 11, 20))).toBe('A002')
    expect(periodeParDefaut(periodes, new Date(2027, 7, 1))).toBe('A003')
    expect(periodeParDefaut([periodes[0]], new Date(2027, 7, 1))).toBe('A001')
    expect(periodeParDefaut([], new Date())).toBeNull()
  })
  it('notes ramenées sur 20 et moyenne pondérée (non significatives et Abs exclues)', () => {
    expect(surVingt({ valeur: 7, sur: 10 })).toBe(14)
    expect(surVingt({ valeur: null, sur: 20 })).toBeNull()
    expect(surVingt({ valeur: 5, sur: 0 })).toBeNull()
    const notes = [
      note('1', { valeur: 10, coef: 1 }),
      note('2', { valeur: 16, coef: 2 }),
      note('3', { valeur: 3, coef: 1, nonSignificative: true }),
      note('4', { valeur: null, texte: 'Abs' }),
      note('5', { valeur: 9, sur: 10, coef: 0 })
    ]
    expect(moyennePonderee(notes)).toBeCloseTo(14)
    expect(moyennePonderee([note('x', { valeur: null })])).toBeNull()
  })
  it('tendance : dernière note contre moyenne des précédentes', () => {
    expect(tendance([note('1', { valeur: 10 })])).toBe('aucune')
    expect(tendance([note('1', { valeur: 10 }), note('2', { valeur: 14 })])).toBe('hausse')
    expect(tendance([note('1', { valeur: 14 }), note('2', { valeur: 10 })])).toBe('baisse')
    expect(tendance([note('1', { valeur: 12 }), note('2', { valeur: 12.3 })])).toBe('stable')
    expect(tendance([note('1', { valeur: 10 }), note('2', { valeur: 18, nonSignificative: true })])).toBe('aucune')
  })
  it('matières d’une période : moyennes École Directe, puis matières sans moyenne (calculée)', () => {
    const donnees = {
      moyennes: [
        moyenne(),
        moyenne({ codeMatiere: 'ANG', matiere: 'Anglais', eleve: null, classe: 12, coef: 2 }),
        moyenne({ codeMatiere: 'EPS', matiere: 'EPS', eleve: null, classe: null, min: null, max: null }),
        moyenne({ periode: 'A002', codeMatiere: 'HG', matiere: 'Histoire' })
      ],
      notes: [
        note('m1', { date: '2026-10-01', valeur: 12 }),
        note('m2', { date: '2026-10-15', valeur: 16 }),
        note('a1', { codeMatiere: 'ANG', matiere: 'Anglais', valeur: 15, sur: 20 }),
        note('p1', { codeMatiere: 'PHCH', matiere: 'Physique', valeur: 8, sur: 10 }),
        note('autre', { periode: 'A002', valeur: 2 })
      ]
    }
    const lignes = matieresDePeriode(donnees, 'A001')
    expect(lignes.map((l) => l.codeMatiere)).toEqual(['MATHS', 'ANG', 'PHCH'])
    const maths = lignes[0]
    expect(maths.eleve).toBe(14.25)
    expect(maths.eleveCalculee).toBe(false)
    expect(maths.notes.map((n) => n.id)).toEqual(['m2', 'm1'])
    expect(maths.tendance).toBe('hausse')
    expect(maths.points).toEqual([12, 16])
    expect(lignes[1].eleve).toBe(15)
    expect(lignes[1].eleveCalculee).toBe(true)
    expect(lignes[2].eleve).toBe(16)
    expect(lignes[2].coef).toBe(1)
  })
  it('résumé de période : moyenne générale donnée ou calculée, évolution cumulée', () => {
    const donnees = {
      periodes: [periode('A001', '2026-09-01', '2026-11-30')],
      moyennes: [moyenne({ eleve: 14, coef: 3 }), moyenne({ codeMatiere: 'ANG', matiere: 'Anglais', eleve: 10, coef: 1 })],
      notes: [note('1', { date: '2026-10-01', valeur: 10 }), note('2', { date: '2026-10-02', valeur: 14 }), note('3', { date: '2026-10-03', valeur: null })]
    }
    const r = resumePeriode(donnees, 'A001')
    expect(r.generale).toBe(13)
    expect(r.generaleCalculee).toBe(true)
    expect(r.points).toEqual([10, 12])
    expect(r.tendance).toBe('hausse')
    expect(r.nbNotes).toBe(3)
    const donne = resumePeriode({ ...donnees, periodes: [periode('A001', '', '', { moyenneGenerale: 15.2, moyenneClasse: 12 })] }, 'A001')
    expect(donne.generale).toBe(15.2)
    expect(donne.generaleCalculee).toBe(false)
    expect(donne.classe).toBe(12)
  })
  it('période « Année » : regroupe les notes de tous les trimestres', () => {
    const periodes = [
      periode('A001', '2026-09-01', '2026-11-30'),
      periode('A002', '2026-12-01', '2027-03-10'),
      periode('A999Z', '2026-09-01', '2027-07-04', { nom: 'Année' })
    ]
    expect(estPeriodeAnnuelle(periodes[2], periodes)).toBe(true)
    expect(estPeriodeAnnuelle(periodes[0], periodes)).toBe(false)
    // Reconnue aussi par ses dates seules (nom et identifiant neutres).
    const neutre = [...periodes.slice(0, 2), periode('X', '2026-09-01', '2027-07-04', { nom: 'Bilan' })]
    expect(estPeriodeAnnuelle(neutre[2], neutre)).toBe(true)
    const notes = [note('1', { periode: 'A001', valeur: 10 }), note('2', { periode: 'A002', valeur: 14, date: '2026-12-05' })]
    expect(notesDePeriode({ notes, periodes }, 'A999Z').map((n) => n.id)).toEqual(['1', '2'])
    expect(notesDePeriode({ notes, periodes }, 'A001').map((n) => n.id)).toEqual(['1'])
    expect(notesDePeriode({ notes }, 'A999Z')).toEqual([])
    const lignes = matieresDePeriode({ notes, moyennes: [], periodes }, 'A999Z')
    expect(lignes).toHaveLength(1)
    expect(lignes[0].eleve).toBe(12)
    expect(lignes[0].eleveCalculee).toBe(true)
    expect(resumePeriode({ notes, moyennes: [], periodes }, 'A999Z').points).toEqual([10, 12])
  })
  it('petite courbe et jauge', () => {
    expect(traceCourbe([12], 60, 20)).toBe('')
    expect(traceCourbe([0, 20], 24, 24, 2)).toBe('M2.0 22.0 L22.0 2.0')
    expect(traceCourbe([-5, 30], 24, 24, 2)).toBe('M2.0 22.0 L22.0 2.0')
    expect(positionJauge(10)).toBe(0.5)
    expect(positionJauge(25)).toBe(1)
    expect(positionJauge(null)).toBeNull()
  })
})

describe('emploi du temps', () => {
  const lundi = new Date(2026, 11, 21)
  it('couleur : celle d’École Directe si valide, sinon stable dans la palette', () => {
    expect(couleurMatiere({ couleur: '#AABBCC', codeMatiere: 'X', matiere: 'X' })).toBe('#aabbcc')
    const a = couleurMatiere({ couleur: 'rouge', codeMatiere: 'PHCH', matiere: 'Physique' })
    expect(PALETTE_MATIERES).toContain(a)
    expect(couleurMatiere({ couleur: null, codeMatiere: 'PHCH', matiere: 'Autre nom' })).toBe(a)
  })
  it('couleur des notes : reprise de l’emploi du temps, sinon teinte stable', () => {
    const edt = [cours('1', '', '', { codeMatiere: 'MATHS', couleur: null }), cours('2', '', '', { codeMatiere: 'MATHS', couleur: '#123456' })]
    expect(couleurNotes(edt, 'MATHS', 'Mathématiques')).toBe('#123456')
    expect(couleurNotes([], 'PHCH', 'Physique')).toBe(couleurMatiere({ couleur: null, codeMatiere: 'PHCH', matiere: 'x' }))
  })
  it('semaine : lundi → vendredi, plage 8h–18h, cours hors semaine ignorés', () => {
    const s = semaine(
      [
        cours('1', '2026-12-21T08:00:00', '2026-12-21T09:00:00'),
        cours('2', '2026-12-23T13:00:00', '2026-12-23T15:00:00', { annule: true }),
        cours('hors', '2026-12-28T08:00:00', '2026-12-28T09:00:00'),
        cours('invalide', '2026-12-22T10:00:00', '2026-12-22T09:00:00')
      ],
      new Date(2026, 11, 23)
    )
    expect(cleJour(s.lundi)).toBe('2026-12-21')
    expect(s.jours.map((j) => j.cle)).toEqual(['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25'])
    // Plage 8 h 00 → 18 h 10 (610 min), heures étiquetées de 8 à 18.
    expect([s.debutMin, s.finMin]).toEqual([480, 1090])
    expect(s.heures).toEqual([8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18])
    expect(s.vide).toBe(false)
    const premier = s.jours[0].cours[0]
    expect(premier.haut).toBe(0)
    expect(premier.hauteur).toBeCloseTo(60 / 610)
    const mercredi = s.jours[2].cours[0]
    expect(mercredi.haut).toBeCloseTo(300 / 610)
    expect(mercredi.hauteur).toBeCloseTo(120 / 610)
    expect(mercredi.cours.annule).toBe(true)
    expect(s.jours[1].cours).toEqual([])
  })
  it('journée entière ou congés : n’étirent pas la grille jusqu’à minuit', () => {
    const s = semaine([cours('j', '2026-12-22T00:00:00', '2026-12-22T23:59:00'), cours('c', '2026-12-21T08:10:00', '2026-12-21T09:05:00')], lundi)
    expect([s.debutMin, s.finMin]).toEqual([480, 1090])
  })
  it('samedi affiché seulement s’il a des cours ; plage élargie', () => {
    const s = semaine([cours('s', '2026-12-26T07:30:00', '2026-12-26T12:00:00'), cours('t', '2026-12-21T17:00:00', '2026-12-21T19:15:00')], lundi)
    expect(s.jours).toHaveLength(6)
    expect([s.debutMin, s.finMin]).toEqual([420, 1200])
    expect(semaine([], lundi).vide).toBe(true)
    expect(semaine([], lundi).jours).toHaveLength(5)
  })
  it('chevauchements répartis en colonnes (cours remplacé et remplaçant)', () => {
    const s = semaine(
      [
        cours('a', '2026-12-21T10:00:00', '2026-12-21T11:00:00', { annule: true }),
        cours('b', '2026-12-21T10:00:00', '2026-12-21T11:00:00', { modifie: true }),
        cours('c', '2026-12-21T11:00:00', '2026-12-21T12:00:00')
      ],
      lundi
    )
    const [a, b, c] = s.jours[0].cours
    expect([a.colonne, a.colonnes]).toEqual([0, 2])
    expect([b.colonne, b.colonnes]).toEqual([1, 2])
    expect([c.colonne, c.colonnes]).toEqual([0, 1])
  })
  it('semaines couvertes par le cache et bornes à demander', () => {
    const cles = semainesDuCache({ majLe: new Date(2026, 11, 20, 10).toISOString(), edt: [cours('x', '2027-01-04T08:00:00', '2027-01-04T09:00:00')] })
    expect([...cles].sort()).toEqual(['2026-12-14', '2026-12-21', '2027-01-04'])
    expect(semainesDuCache(null).size).toBe(0)
    expect(bornesSemaine(lundi)).toEqual({ debut: '2026-12-21', fin: '2026-12-27' })
  })
})

describe('vie scolaire', () => {
  const evenements = [
    evt('1', 'absence', '2026-10-01', true),
    evt('2', 'absence', '2026-11-05', false),
    evt('3', 'retard', '2026-11-10', false),
    evt('4', 'retard', '2026-09-10', true),
    evt('5', 'sanction', '2026-12-01', null),
    evt('6', 'encouragement', '2026-12-02', null),
    evt('7', 'autre', '2026-12-03', null)
  ]
  it('compteurs', () => {
    expect(compteursVie(evenements)).toEqual({
      absences: 2,
      absencesNonJustifiees: 1,
      retards: 2,
      retardsNonJustifies: 1,
      sanctions: 1,
      encouragements: 1,
      autres: 1
    })
  })
  it('filtre et tri du plus récent au plus ancien', () => {
    expect(evenementsFiltres(evenements, 'tout').map((e) => e.id)).toEqual(['7', '6', '5', '3', '2', '1', '4'])
    expect(evenementsFiltres(evenements, 'retard').map((e) => e.id)).toEqual(['3', '4'])
    expect(evenements[0].id).toBe('1')
  })
  it('justification accordée au type', () => {
    expect(libelleJustification({ type: 'absence', justifie: true })).toEqual({ texte: 'Justifiée', justifie: true })
    expect(libelleJustification({ type: 'absence', justifie: false })).toEqual({ texte: 'Non justifiée', justifie: false })
    expect(libelleJustification({ type: 'retard', justifie: false })).toEqual({ texte: 'Non justifié', justifie: false })
    expect(libelleJustification({ type: 'sanction', justifie: null })).toBeNull()
  })
})

describe('vie scolaire en phrases', () => {
  const ev = (x: Partial<EvenementVieScolaireED>): EvenementVieScolaireED => ({ id: 'x', type: 'retard', date: '2026-12-08', libelle: '00:10', justifie: false, motif: null, duree: '00:10', ...x })
  it('titres', async () => {
    const { titreVie } = await import('./logique')
    expect(titreVie(ev({}))).toBe('Retard de 10 minutes')
    expect(titreVie(ev({ duree: '01:05', libelle: '01:05' }))).toBe('Retard de 1 h 05')
    expect(titreVie(ev({ type: 'absence', duree: '1 demi-journée', libelle: '1 demi-journée' }))).toBe('Absence d’une demi-journée')
    expect(titreVie(ev({ type: 'absence', duree: '2 demi-journées', libelle: '2 demi-journées' }))).toBe('Absence de 2 demi-journées')
  })
  it('quand : date, heure et plage', async () => {
    const { quandVie } = await import('./logique')
    expect(quandVie(ev({ heureDebut: '08:00', heureFin: '08:10' }))).toBe('le mardi 8 décembre à 8 h 00 (8 h 00 – 8 h 10)')
    expect(quandVie(ev({ heureDebut: '08:00', heureFin: null }))).toBe('le mardi 8 décembre à 8 h 00 (8 h 00 – 8 h 10)')
    expect(quandVie(ev({}))).toBe('le mardi 8 décembre')
  })
})
