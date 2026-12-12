import { describe, expect, it } from 'vitest'
import {
  ajouterJours,
  ajouterMois,
  aujourdhuiParis,
  construireASuivre,
  dateCourte,
  dateLongue,
  debutSemaine,
  depuisQuand,
  ecartJours,
  estDateCivile,
  finMois,
  jourSemaine,
  libelleEcheance,
  lireTitreEvaluation,
  partiesParis,
  salutation,
  titreEvaluation,
  titreMois,
  titreSemaine,
  validerSaisie
} from '../../shared/agenda'

describe('dates civiles et heure de Paris', () => {
  it('valide les dates réelles seulement', () => {
    expect(estDateCivile('2026-12-11')).toBe(true)
    expect(estDateCivile('2028-02-29')).toBe(true)
    expect(estDateCivile('2026-02-29')).toBe(false)
    expect(estDateCivile('2026-13-01')).toBe(false)
    expect(estDateCivile('11/12/2026')).toBe(false)
    expect(estDateCivile(20261211)).toBe(false)
  })

  it('calcule jours, semaines et mois (lundi = début de semaine)', () => {
    expect(ajouterJours('2026-12-31', 1)).toBe('2027-01-01')
    expect(ajouterJours('2027-03-01', -1)).toBe('2027-02-28')
    expect(ecartJours('2026-12-11', '2026-12-25')).toBe(14)
    expect(ecartJours('2026-12-11', '2026-12-01')).toBe(-10)
    // Passage à l'heure d'été (29 mars 2026) : pas de jour perdu.
    expect(ecartJours('2026-03-28', '2026-03-30')).toBe(2)
    expect(jourSemaine('2026-12-11')).toBe(4) // vendredi
    expect(debutSemaine('2026-12-11')).toBe('2026-12-07')
    expect(debutSemaine('2026-12-13')).toBe('2026-12-07') // dimanche
    expect(debutSemaine('2026-12-14')).toBe('2026-12-14')
    expect(ajouterMois('2026-12-31', 1)).toBe('2027-01-01')
    expect(ajouterMois('2026-01-15', -1)).toBe('2025-12-01')
    expect(finMois('2028-02-10')).toBe('2028-02-29')
  })

  it('donne le jour et l’heure de Paris, été comme hiver', () => {
    expect(partiesParis(new Date('2026-12-11T23:30:00Z'))).toEqual({ date: '2026-12-12', heure: '00:30' })
    expect(partiesParis(new Date('2026-07-01T22:15:00Z'))).toEqual({ date: '2026-07-02', heure: '00:15' })
    expect(aujourdhuiParis(new Date('2026-12-11T10:00:00Z'))).toBe('2026-12-11')
  })

  it('formate en français', () => {
    expect(dateLongue('2026-12-11')).toBe('vendredi 11 décembre 2026')
    expect(dateLongue('2026-12-11', false)).toBe('vendredi 11 décembre')
    expect(dateCourte('2026-12-11')).toBe('ven. 11 déc.')
    expect(titreMois('2026-12-11')).toBe('Décembre 2026')
    expect(titreSemaine('2026-12-07')).toBe('Semaine du 7 au 13 décembre 2026')
    expect(titreSemaine('2026-11-30')).toBe('Semaine du 30 novembre au 6 décembre 2026')
    expect(titreSemaine('2026-12-28')).toBe('Semaine du 28 décembre 2026 au 3 janvier 2027')
  })

  it('libellés J-n, « mis à jour il y a » et salutation', () => {
    expect(libelleEcheance('2026-12-11', '2026-12-11')).toEqual({ jours: 0, texte: 'Aujourd’hui' })
    expect(libelleEcheance('2026-12-12', '2026-12-11')).toEqual({ jours: 1, texte: 'Demain' })
    expect(libelleEcheance('2026-12-18', '2026-12-11')).toEqual({ jours: 7, texte: 'J-7' })
    expect(libelleEcheance('2026-12-10', '2026-12-11')).toEqual({ jours: -1, texte: 'Hier' })
    expect(libelleEcheance('2026-12-01', '2026-12-11').texte).toBe('Il y a 10 j')
    const t = new Date('2026-12-11T12:00:00Z')
    expect(depuisQuand('2026-12-11T11:59:30Z', t)).toBe('à l’instant')
    expect(depuisQuand('2026-12-11T11:57:00Z', t)).toBe('il y a 3 min')
    expect(depuisQuand('2026-12-11T09:00:00Z', t)).toBe('il y a 3 h')
    expect(depuisQuand('2026-12-08T12:00:00Z', t)).toBe('il y a 3 j')
    expect(salutation(new Date('2026-12-11T08:00:00Z'))).toBe('Bonjour')
    expect(salutation(new Date('2026-12-11T18:30:00Z'))).toBe('Bonsoir') // 19 h 30 à Paris
  })
})

describe('saisie d’une évaluation', () => {
  const auj = '2026-12-11'

  it('accepte une saisie complète et la nettoie', () => {
    expect(validerSaisie({ matiere: '  Maths ', date: '2026-12-18', intitule: ' Contrôle   chapitre 4 ' }, auj)).toEqual({
      ok: true,
      saisie: { matiere: 'Maths', date: '2026-12-18', intitule: 'Contrôle chapitre 4' }
    })
  })

  it('retire les crochets de la matière (ils délimitent la matière dans le titre)', () => {
    const r = validerSaisie({ matiere: '[Physique]', date: auj, intitule: 'TP' }, auj)
    expect(r.ok && r.saisie.matiere).toBe('Physique')
  })

  it('refuse les champs manquants, avec un message par champ', () => {
    const r = validerSaisie({ matiere: ' ', date: '', intitule: '' }, auj)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(Object.keys(r.erreurs).sort()).toEqual(['date', 'intitule', 'matiere'])
    expect(validerSaisie(null, auj).ok).toBe(false)
    expect(validerSaisie('texte', auj).ok).toBe(false)
  })

  it('refuse une date invalide, trop ancienne ou trop lointaine, et les textes trop longs', () => {
    const base = { matiere: 'Maths', intitule: 'DS' }
    const erreur = (s: object): string | undefined => {
      const r = validerSaisie({ ...base, ...s }, auj)
      return r.ok ? undefined : Object.keys(r.erreurs)[0]
    }
    expect(erreur({ date: '2026-02-30' })).toBe('date')
    expect(erreur({ date: '2025-11-01' })).toBe('date')
    expect(erreur({ date: '2029-01-01' })).toBe('date')
    expect(erreur({ date: '2026-12-01' })).toBeUndefined() // une évaluation passée récente reste permise
    expect(erreur({ date: auj, matiere: 'M'.repeat(61) })).toBe('matiere')
    expect(erreur({ date: auj, intitule: 'x'.repeat(121) })).toBe('intitule')
  })

  it('titre « [Matière] Intitulé » aller-retour', () => {
    expect(titreEvaluation('Maths', 'Contrôle')).toBe('[Maths] Contrôle')
    expect(lireTitreEvaluation('[Maths] Contrôle')).toEqual({ matiere: 'Maths', intitule: 'Contrôle' })
    expect(lireTitreEvaluation('  [INFO - Réseau]   Oral  ')).toEqual({ matiere: 'INFO - Réseau', intitule: 'Oral' })
    expect(lireTitreEvaluation('DS de français')).toEqual({ matiere: '', intitule: 'DS de français' })
  })
})

describe('cadre « À suivre »', () => {
  const auj = '2026-12-11'
  const evals = [
    { id: 'a', date: '2026-12-15', matiere: 'Maths', intitule: 'DS' },
    { id: 'b', date: '2026-12-10', matiere: 'Physique', intitule: 'passée' },
    { id: 'c', date: '2026-12-24', matiere: 'Anglais', intitule: 'Oral' }, // J-13 : dernier jour inclus
    { id: 'd', date: '2026-12-25', matiere: 'CGE', intitule: 'trop loin' }, // J-14 : hors fenêtre
    { id: 'e', date: '2026-12-11', matiere: 'Anglais', intitule: 'Quiz' }
  ]
  const devoirs = [
    { id: 'x', titre: 'Exercices', matiere: 'Maths', echeance: '2026-12-15', heure: '08:00' },
    { id: 'y', titre: 'Rapport', matiere: 'INFO', echeance: '2026-12-12' },
    { id: 'z', titre: 'Vieux', matiere: 'INFO', echeance: '2026-12-01' }
  ]

  it('garde les 14 prochains jours, trie par date puis évaluation avant devoir', () => {
    const l = construireASuivre(evals, devoirs, auj)
    expect(l.map((e) => `${e.type[0]}:${e.id}`)).toEqual(['e:e', 'd:y', 'e:a', 'd:x', 'e:c'])
    expect(l[0]!.echeance).toBe('Aujourd’hui')
    expect(l[1]!.echeance).toBe('Demain')
    expect(l[2]!.echeance).toBe('J-4')
    expect(l[4]!.echeance).toBe('J-13')
  })

  it('sans cache Cours : seulement les évaluations', () => {
    expect(construireASuivre(evals, null, auj).every((e) => e.type === 'evaluation')).toBe(true)
  })
})
