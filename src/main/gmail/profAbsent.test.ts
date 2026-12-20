import { describe, expect, it } from 'vitest'
import { analyserMail, annonceAbsence, detecterProfsAbsents, trouverJour, trouverMatiere, trouverProfesseur } from './profAbsent'

/** Exemples écrits à la main (noms inventés), dates à Paris. Le 18/12/2026 est un vendredi. */
const VENDREDI = Date.parse('2026-12-18T07:30:00+01:00')

const mail = (objet: string, extrait = '', date = VENDREDI): { objet: string; extrait: string; date: number } => ({ objet, extrait, date })

describe('annonces d’absence de professeur reconnues', () => {
  const positifs: Array<[string, string, string]> = [
    ['Absence de M. Martin', 'Bonjour, M. Martin sera absent jeudi 7 janvier. Les élèves seront en permanence.', 'M. Martin absent jeudi 7 janvier'],
    ['Information 1G3', 'Mme Durand est absente demain, le cours de physique ne sera pas assuré.', 'Mme Durand absente samedi'],
    ['Cours de mathématiques annulé', 'Le cours de mathématiques de lundi est annulé.', 'Cours de mathématiques non assuré lundi'],
    ['Absence professeur', 'Le professeur d’histoire est absent aujourd’hui.', 'Cours d’histoire non assuré vendredi'],
    ['Fwd: Vie scolaire', 'Madame Leroy ne pourra pas assurer son cours : il ne sera pas assuré mardi 12 janvier.', 'Mme Leroy absente mardi 12 janvier'],
    ['Pas cours demain', 'Vous n’aurez pas cours d’anglais demain matin.', 'Cours d’anglais non assuré samedi'],
    ['Cours de SVT', 'Bonjour à tous, je serai absente mercredi, le cours n’aura pas lieu. Travail sur Classroom.', 'Cours de svt non assuré mercredi'],
    ['Information', 'Le professeur principal sera absent vendredi, réunion reportée.', 'Professeur absent vendredi'],
    ['ABSENCE DE MME PETIT', 'Les cours de Mme Petit ne seront pas assurés le 14 janvier.', 'Mme Petit absente le 14 janvier']
  ]
  for (const [objet, extrait, titre] of positifs) {
    it(`« ${objet} »`, () => {
      expect(annonceAbsence(objet, extrait)).toBe(true)
      expect(analyserMail(mail(objet, extrait))?.titre).toBe(titre)
    })
  }
})

describe('pas de faux positif évident', () => {
  const negatifs: Array<[string, string]> = [
    ['Absence de votre enfant', 'Nous vous informons que votre enfant a été absent ce matin de 8h à 10h.'],
    ['Absence non justifiée', 'Merci de justifier l’absence de lundi auprès de la vie scolaire.'],
    ['Billet d’absence', 'Pense à rapporter ton billet d’absence signé.'],
    ['Liste des élèves absents', 'Voici la liste des élèves absents au contrôle de mathématiques.'],
    ['Réponse automatique : absent du bureau', 'Je suis absent du bureau jusqu’au 4 janvier.'],
    ['Tes absences', 'Tu as cumulé trop d’absences ce trimestre.'],
    ['Rattrapage', 'Le contrôle de rattrapage pour les absents aura lieu jeudi en salle B12.'],
    ['Sortie scolaire', 'Le cours de français aura lieu normalement en salle 104.'],
    ['Absent', 'Je serai absent à la réunion de vendredi.'],
    ['Vacances', 'Pas de cours pendant les vacances de Noël, bonnes fêtes !']
  ]
  for (const [objet, extrait] of negatifs) {
    it(`« ${objet} »`, () => {
      expect(annonceAbsence(objet, extrait)).toBe(false)
    })
  }
})

describe('extraction', () => {
  it('professeur : civilité normalisée, pas de « M. le proviseur »', () => {
    expect(trouverProfesseur('Absence de Monsieur Bernard Mardi')).toBe('M. Bernard')
    expect(trouverProfesseur('Mme Le Gall sera absente')).toBe('Mme Le Gall')
    expect(trouverProfesseur('M. le proviseur informe')).toBeNull()
    expect(trouverProfesseur('Rien ici')).toBeNull()
  })

  it('matière et jour', () => {
    expect(trouverMatiere('Le cours de demain, cours de philosophie')).toBe('philosophie')
    expect(trouverMatiere('le professeur de la classe')).toBeNull()
    expect(trouverJour('absent jeudi', VENDREDI)).toBe('jeudi')
    expect(trouverJour('absent le 8 février', VENDREDI)).toBe('le 8 février')
    expect(trouverJour('absent demain', VENDREDI)).toBe('samedi')
    expect(trouverJour('absent', VENDREDI)).toBeNull()
  })
})

describe('actualités produites', () => {
  it('14 derniers jours seulement, id stable, cible = le mail', () => {
    const maintenant = VENDREDI + 3600_000
    const mails = [
      { id: 'fil1', objet: 'Absence de M. Martin', extrait: 'M. Martin sera absent lundi.', date: VENDREDI },
      { id: 'fil2', objet: 'Absence de M. Martin', extrait: 'M. Martin sera absent lundi.', date: VENDREDI - 15 * 86_400_000 },
      { id: 'fil3', objet: 'Absence de votre enfant', extrait: '', date: VENDREDI }
    ]
    const a = detecterProfsAbsents(mails, maintenant)
    expect(a).toEqual([
      {
        id: 'gmail:prof:fil1',
        type: 'prof_absent',
        source: 'gmail',
        titre: 'M. Martin absent lundi',
        detail: 'Absence de M. Martin',
        date: new Date(VENDREDI).toISOString(),
        cible: { page: 'gmail', idMail: 'fil1' }
      }
    ])
    expect(detecterProfsAbsents(mails, maintenant)[0]!.id).toBe(a[0]!.id)
  })
})
