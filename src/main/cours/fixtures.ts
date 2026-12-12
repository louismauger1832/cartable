/**
 * Réponses de l'API Classroom v1 écrites à la main pour les tests (forme réelle de l'API, aucune donnée personnelle :
 * identifiants, noms et adresses inventés).
 */

export const CLASSES = {
  courses: [
    {
      id: '612345678901',
      name: 'Maths',
      section: 'Terminale 2',
      courseState: 'ACTIVE',
      alternateLink: 'https://classroom.google.com/c/NjEyMzQ1Njc4OTAx',
      ownerId: '100000000000000000001',
      creationTime: '2025-09-01T07:12:00.000Z',
      updateTime: '2026-09-02T08:00:00.000Z',
      enrollmentCode: 'abc1234',
      guardiansEnabled: false,
      calendarId: 'classroom-fake@group.calendar.google.com'
    },
    {
      id: '712345678902',
      name: 'Physique',
      courseState: 'ACTIVE',
      alternateLink: 'https://classroom.google.com/c/NzEyMzQ1Njc4OTAy'
    },
    {
      id: '812345678903',
      name: 'Ancienne classe',
      section: '2024-2025',
      courseState: 'ARCHIVED',
      alternateLink: 'https://classroom.google.com/c/ODEyMzQ1Njc4OTAz'
    }
  ]
}

/** Réponse réduite par `fields` : identifiant et nom seulement. La propriétaire n'est pas la première. */
export const PROFESSEURS_MATHS = {
  teachers: [
    { userId: '100000000000000000002', profile: { name: { givenName: 'Paul', familyName: 'Modèle', fullName: 'Paul Modèle' } } },
    { userId: '100000000000000000001', profile: { name: { givenName: 'Claire', familyName: 'Exemple', fullName: 'Claire Exemple' } } }
  ]
}

export const THEMES_MATHS = {
  topic: [
    { courseId: '612345678901', topicId: '900000000001', name: 'Chapitre 1 : Suites', updateTime: '2026-09-10T10:00:00Z' },
    { courseId: '612345678901', topicId: '900000000002', name: 'Chapitre 2 : Limites de fonctions', updateTime: '2026-10-01T10:00:00Z' },
    { courseId: '612345678901', topicId: '900000000003', name: 'Chapitre 3 : Probabilités' }
  ]
}

export const DEVOIRS_MATHS = {
  courseWork: [
    {
      courseId: '612345678901',
      id: '700000000001',
      title: 'DM n°3 : récurrence',
      description: 'Exercices 12 à 15 p. 48.\nCorrigé du cours ici : https://exemple.fr/cours/recurrence.pdf.',
      materials: [
        {
          driveFile: {
            driveFile: {
              id: '1AbCdEfGhIjKlMnOpQrStUvWxYz012345',
              title: 'DM3_recurrence.pdf',
              alternateLink: 'https://drive.google.com/open?id=1AbCdEfGhIjKlMnOpQrStUvWxYz012345',
              thumbnailUrl: 'https://drive.google.com/thumbnail?id=1AbCdEfGhIjKlMnOpQrStUvWxYz012345&sz=s200'
            },
            shareMode: 'VIEW'
          }
        },
        { youtubeVideo: { id: 'dQw4w9WgXcQ', title: 'Raisonnement par récurrence', alternateLink: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' } }
      ],
      state: 'PUBLISHED',
      alternateLink: 'https://classroom.google.com/c/NjEyMzQ1Njc4OTAx/a/NzAwMDAwMDAwMDAx/details',
      creationTime: '2026-11-28T09:30:00.123Z',
      updateTime: '2026-11-28T09:31:00Z',
      dueDate: { year: 2026, month: 12, day: 15 },
      dueTime: { hours: 22, minutes: 59 },
      maxPoints: 20,
      workType: 'ASSIGNMENT',
      submissionModificationMode: 'MODIFIABLE_UNTIL_TURNED_IN',
      assigneeMode: 'ALL_STUDENTS',
      creatorUserId: '100000000000000000001',
      topicId: '900000000001'
    },
    {
      courseId: '612345678901',
      id: '700000000002',
      title: 'Interro surprise : limites',
      state: 'PUBLISHED',
      alternateLink: 'https://classroom.google.com/c/NjEyMzQ1Njc4OTAx/a/NzAwMDAwMDAwMDAy/details',
      creationTime: '2026-11-02T08:00:00Z',
      updateTime: '2026-11-20T17:00:00Z',
      dueDate: { year: 2026, month: 11, day: 5 },
      dueTime: { hours: 7 },
      maxPoints: 10,
      workType: 'ASSIGNMENT',
      topicId: '900000000002'
    },
    {
      courseId: '612345678901',
      id: '700000000003',
      title: 'Question : définition d’une suite géométrique ?',
      state: 'PUBLISHED',
      creationTime: '2026-10-01T08:00:00Z',
      workType: 'SHORT_ANSWER_QUESTION'
    },
    {
      courseId: '612345678901',
      id: '700000000004',
      title: 'Brouillon du prof',
      state: 'DRAFT',
      creationTime: '2026-12-01T08:00:00Z',
      workType: 'ASSIGNMENT'
    }
  ],
  nextPageToken: 'page2'
}

export const DEVOIRS_MATHS_PAGE2 = {
  courseWork: [
    {
      courseId: '612345678901',
      id: '700000000005',
      title: 'Exposé probabilités',
      description: 'À rendre sous forme de diaporama.',
      materials: [
        { link: { url: 'https://fr.wikipedia.org/wiki/Probabilit%C3%A9', title: 'Probabilité — Wikipédia', thumbnailUrl: 'https://x.example/t.png' } },
        { form: { formUrl: 'https://docs.google.com/forms/d/e/FAKEFORM/viewform', responseUrl: 'https://docs.google.com/forms/d/FAKE/edit', title: 'Choix du sujet' } },
        { link: { url: 'javascript:alert(1)', title: 'Lien piégé' } }
      ],
      state: 'PUBLISHED',
      creationTime: '2026-12-05T08:00:00Z',
      dueDate: { year: 2027, month: 1, day: 10 },
      workType: 'ASSIGNMENT',
      topicId: '900000000003'
    }
  ]
}

export const SUPPORTS_MATHS = {
  courseWorkMaterial: [
    {
      courseId: '612345678901',
      id: '800000000001',
      title: 'Cours complet : les suites',
      description: 'Le cours à imprimer.',
      materials: [
        {
          driveFile: {
            driveFile: { id: '1ZyXwVuTsRqPoNmLkJiHgFeDcBa987654', title: 'Cours_suites.pdf', alternateLink: 'https://drive.google.com/open?id=1ZyXwVuTsRqPoNmLkJiHgFeDcBa987654' },
            shareMode: 'VIEW'
          }
        }
      ],
      state: 'PUBLISHED',
      alternateLink: 'https://classroom.google.com/c/NjEyMzQ1Njc4OTAx/m/ODAwMDAwMDAwMDAx/details',
      creationTime: '2026-09-08T08:00:00Z',
      updateTime: '2026-09-08T08:00:00Z',
      topicId: '900000000001'
    },
    {
      courseId: '612345678901',
      id: '800000000002',
      title: 'Fiche méthode : étudier une limite',
      materials: [
        {
          driveFile: {
            driveFile: { id: '1DocGoogleSansExtension00000000000', title: 'Fiche méthode limites', alternateLink: 'https://docs.google.com/document/d/1DocGoogleSansExtension00000000000/edit' },
            shareMode: 'VIEW'
          }
        }
      ],
      state: 'PUBLISHED',
      creationTime: '2026-10-03T08:00:00Z',
      topicId: '900000000002'
    },
    {
      courseId: '612345678901',
      id: '800000000003',
      title: 'Calendrier des DS',
      state: 'PUBLISHED',
      creationTime: '2026-09-02T08:00:00Z'
    }
  ]
}

export const RENDUS_MATHS = {
  studentSubmissions: [
    {
      courseId: '612345678901',
      courseWorkId: '700000000001',
      id: 'Cg4I1234567890',
      userId: '100000000000000000099',
      creationTime: '2026-11-28T09:30:00Z',
      updateTime: '2026-11-28T09:30:00Z',
      state: 'CREATED',
      alternateLink: 'https://classroom.google.com/c/NjEyMzQ1Njc4OTAx/a/NzAwMDAwMDAwMDAx/submissions/by-status/and-sort-last-name/student/MTAw',
      courseWorkType: 'ASSIGNMENT',
      assignmentSubmission: {}
    },
    {
      courseId: '612345678901',
      courseWorkId: '700000000002',
      id: 'Cg4I1234567891',
      state: 'RETURNED',
      assignedGrade: 7.5,
      draftGrade: 7.5,
      late: false,
      courseWorkType: 'ASSIGNMENT',
      assignmentSubmission: {
        attachments: [
          { driveFile: { id: '1MaCopieScanneeInterro000000000000', title: 'copie_interro.pdf', alternateLink: 'https://drive.google.com/open?id=1MaCopieScanneeInterro000000000000' } }
        ]
      }
    },
    {
      courseId: '612345678901',
      courseWorkId: '700000000003',
      id: 'Cg4I1234567892',
      state: 'TURNED_IN',
      late: true,
      courseWorkType: 'SHORT_ANSWER_QUESTION',
      shortAnswerSubmission: { answer: 'Une suite où chaque terme est le précédent multiplié par q.' }
    }
  ]
}

export const DEVOIRS_PHYSIQUE = {
  courseWork: [
    {
      courseId: '712345678902',
      id: '710000000001',
      title: 'TP 4 : chute libre',
      description: 'Compte rendu du TP, avec les mesures.',
      state: 'PUBLISHED',
      creationTime: '2026-12-01T08:00:00Z',
      dueDate: { year: 2026, month: 12, day: 12 },
      dueTime: { hours: 22, minutes: 59 },
      maxPoints: 20,
      workType: 'ASSIGNMENT'
    }
  ]
}

export const RENDUS_PHYSIQUE = {
  studentSubmissions: [{ courseId: '712345678902', courseWorkId: '710000000001', id: 'Cg4I99', state: 'NEW' }]
}
