/**
 * Réponses d'exemple d'École Directe (champ `data`), écrites à la main pour les tests : élève, professeurs et
 * établissement fictifs, aucune donnée réelle. Formes des réponses de l’API École Directe (relevées avec l’ancienne bibliothèque, vérifiées sur un vrai compte).
 */

export const COMPTE_ELEVE = {
  typeCompte: 'E',
  id: 1234,
  prenom: 'Camille',
  nom: 'EXEMPLE',
  nomEtablissement: 'Lycée Fictif',
  profile: { classe: { id: 1, code: 'TG1', libelle: 'Terminale G1' } }
}

export const NOTES = {
  foStat: '',
  periodes: [
    {
      idPeriode: 'A001',
      codePeriode: 'A001',
      periode: '1er Trimestre',
      annuel: false,
      dateDebut: '2026-09-01',
      dateFin: '2026-11-30',
      cloture: true,
      ensembleMatieres: {
        moyenneGenerale: '14,52',
        moyenneClasse: '12,10',
        disciplines: [
          { codeMatiere: 'SCI', discipline: 'PÔLE SCIENCES', groupeMatiere: true, moyenne: '', coef: 0, professeurs: [] },
          {
            codeMatiere: 'MATHS',
            discipline: 'MATHEMATIQUES',
            moyenne: '15,5',
            moyenneClasse: '11,2',
            moyenneMin: '4',
            moyenneMax: '19,5',
            coef: 1,
            groupeMatiere: false,
            sousMatiere: false,
            professeurs: [{ id: 1, nom: 'M. PROF-UN' }]
          },
          {
            codeMatiere: 'MATHS',
            codeSousMatiere: 'EXP',
            discipline: 'Maths expertes',
            moyenne: '16',
            sousMatiere: true,
            coef: 1,
            professeurs: []
          }
        ]
      }
    },
    {
      idPeriode: 'A002',
      codePeriode: 'A002',
      periode: '2ème Trimestre',
      dateDebut: '2026-12-01',
      dateFin: '2027-03-10',
      cloture: false,
      ensembleMatieres: { moyenneGenerale: '', moyenneClasse: '', disciplines: [] }
    }
  ],
  notes: [
    {
      id: 101,
      devoir: 'Contrôle suites',
      codePeriode: 'A001',
      codeMatiere: 'MATHS',
      libelleMatiere: 'MATHEMATIQUES',
      date: '2026-11-10',
      coef: '2',
      noteSur: '20',
      valeur: '15,5',
      nonSignificatif: false,
      enLettre: false,
      moyenneClasse: '11,25',
      minClasse: '3',
      maxClasse: '19'
    },
    {
      id: 102,
      devoir: 'Oral',
      codePeriode: 'A002',
      codeMatiere: 'ANGL',
      libelleMatiere: 'ANGLAIS LV1',
      date: '2026-12-15',
      coef: '1',
      noteSur: '10',
      valeur: 'Abs',
      nonSignificatif: true,
      enLettre: false,
      moyenneClasse: '',
      minClasse: '',
      maxClasse: ''
    }
  ],
  parametrage: {}
}

/** Note arrivée entre deux actualisations. */
export const NOTE_NOUVELLE = {
  id: 103,
  devoir: 'DM probabilités',
  codePeriode: 'A002',
  codeMatiere: 'MATHS',
  libelleMatiere: 'MATHEMATIQUES',
  date: '2026-12-18',
  coef: '0,5',
  noteSur: '20',
  valeur: '17',
  nonSignificatif: false,
  enLettre: false,
  moyenneClasse: '13',
  minClasse: '8',
  maxClasse: '20'
}

const cours = (id: number, debut: string, fin: string, matiere: string, extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  id,
  text: matiere,
  matiere,
  codeMatiere: matiere.slice(0, 4),
  typeCours: 'COURS',
  start_date: debut,
  end_date: fin,
  color: '#91b2bc',
  prof: 'MME PROF-DEUX',
  salle: 'B12',
  isAnnule: false,
  isModifie: false,
  ...extra
})

/** Semaine du lundi 21/12/2026 (et suivante). */
export const EDT = [
  cours(501, '2026-12-24 10:00', '2026-12-24 11:00', 'ANGLAIS LV1'),
  cours(500, '2026-12-21 08:00', '2026-12-21 09:00', 'MATHEMATIQUES'),
  cours(502, '2026-12-22 14:00', '2026-12-22 15:00', 'PERMANENCE', { typeCours: 'PERMANENCE', color: 'rouge', prof: '', salle: '' }),
  cours(503, '2026-12-28 09:00', '2026-12-28 10:00', 'HISTOIRE-GEOGRAPHIE')
]

export const VIE_SCOLAIRE = {
  absencesRetards: [
    { id: 11, typeElement: 'Absence', date: '2026-10-05', libelle: '1 demi-journée', motif: 'Malade', justifie: true },
    { id: 12, typeElement: 'Retard', date: '2026-11-20', libelle: '10 minutes', motif: '', justifie: false }
  ],
  dispenses: [],
  sanctionsEncouragements: [
    { id: 21, typeElement: 'Punition', date: '2026-11-02', libelle: 'Retenue', motif: 'Travail non fait' },
    { id: 22, typeElement: 'Félicitation', date: '2026-12-01', libelle: 'Encouragements', motif: '' }
  ],
  parametrage: {}
}
