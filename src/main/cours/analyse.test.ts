process.env.TZ = 'Europe/Paris'

import { describe, expect, it } from 'vitest'
import {
  adressesConnues,
  analyserClasses,
  analyserDevoirs,
  analyserMateriels,
  analyserPiecesRendu,
  analyserProfesseurs,
  analyserSupports,
  analyserThemes,
  echeanceMs,
  idDossierDepuisUrl,
  idDriveValide,
  indexerRendus,
  urlSure
} from './analyse'
import { CLASSES, DEVOIRS_MATHS, DEVOIRS_MATHS_PAGE2, PROFESSEURS_MATHS, RENDUS_MATHS, SUPPORTS_MATHS, THEMES_MATHS } from './fixtures'

const MATHS = '612345678901'

describe('classes', () => {
  it('garde seulement les classes actives, dans l’ordre, avec section et lien', () => {
    const m = analyserClasses(CLASSES.courses, (id) => `#${id.slice(0, 3)}`)
    expect(m.map((x) => x.nom)).toEqual(['Maths', 'Physique'])
    expect(m[0]).toEqual({
      id: MATHS,
      nom: 'Maths',
      section: 'Terminale 2',
      couleur: '#612',
      lien: 'https://classroom.google.com/c/NjEyMzQ1Njc4OTAx',
      professeurs: []
    })
    expect(m[1].section).toBeNull()
  })

  it('ignore les entrées invalides et les doublons sans lever', () => {
    expect(analyserClasses(undefined, () => '')).toEqual([])
    expect(analyserClasses([null, {}, { id: '' }, { id: 'a', name: '  ' }, { id: 'a' }], () => '#000')).toEqual([
      { id: 'a', nom: 'Classe sans nom', section: null, couleur: '#000', lien: null, professeurs: [] }
    ])
  })
})

describe('professeurs', () => {
  it('propriétaire du cours d’abord, puis l’ordre de l’API', () => {
    expect(analyserProfesseurs(PROFESSEURS_MATHS.teachers, '100000000000000000001')).toEqual(['Claire Exemple', 'Paul Modèle'])
    expect(analyserProfesseurs(PROFESSEURS_MATHS.teachers, undefined)).toEqual(['Paul Modèle', 'Claire Exemple'])
  })

  it('noms manquants, doublons et réponses illisibles ignorés', () => {
    expect(analyserProfesseurs([null, {}, { userId: '1', profile: { name: { givenName: 'Ana', familyName: 'Test' } } }, { userId: '2', profile: { name: { fullName: 'Ana Test' } } }], '9')).toEqual(['Ana Test'])
    expect(analyserProfesseurs(undefined, '1')).toEqual([])
  })
})

describe('échéances', () => {
  it('date et heure UTC de Classroom → instant exact (22:59 UTC = 23:59 à Paris en hiver)', () => {
    const { echeance, avecHeure } = echeanceMs({ year: 2026, month: 12, day: 15 }, { hours: 22, minutes: 59 })
    expect(avecHeure).toBe(true)
    expect(new Date(echeance!).toISOString()).toBe('2026-12-15T22:59:00.000Z')
    expect(new Date(echeance!).getHours()).toBe(23)
  })

  it('heure sans minutes, ou objet vide (minuit UTC)', () => {
    expect(new Date(echeanceMs({ year: 2026, month: 11, day: 5 }, { hours: 7 }).echeance!).toISOString()).toBe('2026-11-05T07:00:00.000Z')
    expect(new Date(echeanceMs({ year: 2026, month: 11, day: 5 }, {}).echeance!).toISOString()).toBe('2026-11-05T00:00:00.000Z')
  })

  it('sans heure : fin de journée locale (23:59)', () => {
    const { echeance, avecHeure } = echeanceMs({ year: 2027, month: 1, day: 10 }, undefined)
    expect(avecHeure).toBe(false)
    const d = new Date(echeance!)
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()]).toEqual([2027, 0, 10, 23, 59])
  })

  it('sans date ou date incomplète : pas d’échéance', () => {
    expect(echeanceMs(undefined, { hours: 8 }).echeance).toBeNull()
    expect(echeanceMs({ year: 2026, month: 13, day: 1 }, undefined).echeance).toBeNull()
    expect(echeanceMs({ year: 2026, day: 1 }, undefined).echeance).toBeNull()
  })
})

describe('pièces jointes', () => {
  it('Drive, YouTube, lien et formulaire ; les adresses non http(s) sont écartées', () => {
    const p = analyserMateriels([...DEVOIRS_MATHS.courseWork[0].materials!, ...DEVOIRS_MATHS_PAGE2.courseWork[0].materials])
    expect(p).toEqual([
      {
        type: 'drive',
        titre: 'DM3_recurrence.pdf',
        url: 'https://drive.google.com/open?id=1AbCdEfGhIjKlMnOpQrStUvWxYz012345',
        driveId: '1AbCdEfGhIjKlMnOpQrStUvWxYz012345'
      },
      { type: 'youtube', titre: 'Raisonnement par récurrence', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' },
      { type: 'lien', titre: 'Probabilité — Wikipédia', url: 'https://fr.wikipedia.org/wiki/Probabilit%C3%A9' },
      { type: 'formulaire', titre: 'Choix du sujet', url: 'https://docs.google.com/forms/d/e/FAKEFORM/viewform' }
    ])
  })

  it('titres manquants et liens reconstruits', () => {
    expect(analyserMateriels([{ driveFile: { driveFile: { id: '1abcdefghijk' } } }])).toEqual([
      { type: 'drive', titre: 'Fichier Drive', url: 'https://drive.google.com/file/d/1abcdefghijk/view', driveId: '1abcdefghijk' }
    ])
    expect(analyserMateriels([{ link: { url: 'https://www.exemple.fr/page' } }])[0].titre).toBe('exemple.fr')
    expect(analyserMateriels([{ driveFile: { driveFile: { id: '../../etc' } } }, {}, null])).toEqual([])
  })

  it('pièces d’un rendu (Attachment : driveFile direct, youTubeVideo)', () => {
    const p = analyserPiecesRendu([
      { driveFile: { id: '1MaCopieScanneeInterro000000000000', title: 'copie.pdf' } },
      { youTubeVideo: { id: 'abcdefghijk', title: 'Ma vidéo' } }
    ])
    expect(p.map((x) => x.type)).toEqual(['drive', 'youtube'])
    expect(p[1].url).toBe('https://www.youtube.com/watch?v=abcdefghijk')
  })

  it('dossier Drive reconnu à son adresse (joint, ou lien collé)', () => {
    expect(idDossierDepuisUrl('https://drive.google.com/drive/folders/1DossierJoint0000')).toBe('1DossierJoint0000')
    expect(idDossierDepuisUrl('https://drive.google.com/drive/u/1/folders/1DossierJoint0000?usp=sharing')).toBe('1DossierJoint0000')
    for (const u of ['https://drive.google.com/open?id=1DossierJoint0000', 'https://drive.google.com.pirate.example/drive/folders/1DossierJoint0000', 'http://drive.google.com/drive/folders/1DossierJoint0000', 'nimporte']) {
      expect(idDossierDepuisUrl(u)).toBeNull()
    }
    const url = 'https://drive.google.com/drive/folders/1DossierJoint0000'
    expect(analyserMateriels([{ driveFile: { driveFile: { id: '1DossierJoint0000', title: 'TP', alternateLink: url } } }, { link: { url } }])).toEqual([
      { type: 'dossier', titre: 'TP', url, driveId: '1DossierJoint0000' },
      { type: 'dossier', titre: 'Dossier Drive', url, driveId: '1DossierJoint0000' }
    ])
  })

  it('urlSure et idDriveValide', () => {
    expect(urlSure('javascript:alert(1)')).toBeNull()
    expect(urlSure('file:///C:/x')).toBeNull()
    expect(urlSure('https://a.fr')).toBe('https://a.fr/')
    expect(idDriveValide('1AbCdEfGhIjKlMnOpQrStUvWxYz012345')).toBe(true)
    expect(idDriveValide('abc/def')).toBe(false)
  })
})

describe('devoirs et rendus', () => {
  const rendus = indexerRendus(RENDUS_MATHS.studentSubmissions)
  const devoirs = analyserDevoirs([...DEVOIRS_MATHS.courseWork, ...DEVOIRS_MATHS_PAGE2.courseWork], MATHS, rendus)

  it('états des rendus Classroom', () => {
    expect(rendus.get('700000000001')).toMatchObject({ statut: 'nouveau', enRetard: false, note: null })
    expect(rendus.get('700000000002')).toMatchObject({ statut: 'retourne', note: 7.5 })
    expect(rendus.get('700000000002')!.piecesJointes[0].titre).toBe('copie_interro.pdf')
    expect(rendus.get('700000000003')).toMatchObject({ statut: 'rendu', enRetard: true })
  })

  it('seulement les devoirs publiés, champs mis en forme', () => {
    expect(devoirs.map((d) => d.id)).toEqual(['700000000001', '700000000002', '700000000003', '700000000005'])
    const dm = devoirs[0]
    expect(dm).toMatchObject({
      matiereId: MATHS,
      titre: 'DM n°3 : récurrence',
      echeanceHeure: true,
      genre: 'devoir',
      points: 20,
      themeId: '900000000001'
    })
    expect(dm.creation).toBe(Date.parse('2026-11-28T09:30:00.123Z'))
    expect(dm.piecesJointes).toHaveLength(2)
    expect(dm.rendu?.statut).toBe('nouveau')
    expect(devoirs[2]).toMatchObject({ genre: 'question', echeance: null, points: null, themeId: null, description: '' })
    // Pas de date de mise à jour : celle de création.
    expect(devoirs[2].miseAJour).toBe(devoirs[2].creation)
  })

  it('un devoir sans rendu connu garde rendu = null', () => {
    expect(devoirs[3].rendu).toBeNull()
  })
})

describe('thèmes et supports', () => {
  it('thèmes dans l’ordre de Classroom', () => {
    const t = analyserThemes(THEMES_MATHS.topic, MATHS)
    expect(t.map((x) => [x.nom, x.ordre])).toEqual([
      ['Chapitre 1 : Suites', 0],
      ['Chapitre 2 : Limites de fonctions', 1],
      ['Chapitre 3 : Probabilités', 2]
    ])
  })

  it('supports avec thème, pièces jointes et dates', () => {
    const s = analyserSupports(SUPPORTS_MATHS.courseWorkMaterial, MATHS)
    expect(s.map((x) => x.themeId)).toEqual(['900000000001', '900000000002', null])
    expect(s[0].piecesJointes[0].driveId).toBe('1ZyXwVuTsRqPoNmLkJiHgFeDcBa987654')
    expect(s[2]).toMatchObject({ titre: 'Calendrier des DS', description: '', piecesJointes: [], lien: null })
  })
})

describe('adresses ouvrables', () => {
  it('rassemble fichiers Drive, liens, liens des descriptions et pièces des rendus', () => {
    const rendus = indexerRendus(RENDUS_MATHS.studentSubmissions)
    const c = adressesConnues({
      matieres: analyserClasses(CLASSES.courses, () => '#000'),
      devoirs: analyserDevoirs(DEVOIRS_MATHS.courseWork, MATHS, rendus),
      supports: analyserSupports(SUPPORTS_MATHS.courseWorkMaterial, MATHS),
      themes: []
    })
    expect(c.drive.has('1AbCdEfGhIjKlMnOpQrStUvWxYz012345')).toBe(true)
    expect(c.drive.has('1MaCopieScanneeInterro000000000000')).toBe(true)
    expect(c.drive.has('1ZyXwVuTsRqPoNmLkJiHgFeDcBa987654')).toBe(true)
    expect(c.liens.has('https://exemple.fr/cours/recurrence.pdf')).toBe(true)
    expect(c.liens.has('https://classroom.google.com/c/NjEyMzQ1Njc4OTAx')).toBe(true)
    expect(c.liens.has('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe(true)
    expect(c.liens.has('https://evil.example/')).toBe(false)
  })
})
