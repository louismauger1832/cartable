import { describe, expect, it } from 'vitest'
import { cleDevoir } from '../../../../shared/cours'
import type { Devoir, DonneesCours, Matiere, Support, Theme } from '../../../../shared/cours'
import {
  compterAFaire,
  echeanceProche,
  formaterEcheance,
  cleRubrique,
  grouperResultats,
  lireReplies,
  rechercherLieux,
  rubriquesDe,
  ilYa,
  indexerRecherche,
  libelleEcheance,
  normaliser,
  ouvrableDansLecteur,
  rechercher,
  sectionsDevoirs,
  segmentsSurlignes,
  termesDe
} from './logique'

// Jeudi 11 décembre 2026, 14:00 à Paris.
const MAINTENANT = new Date(2026, 11, 11, 14, 0).getTime()
const JOUR = 86_400_000

const MATHS: Matiere = { id: 'm', nom: 'Maths', section: 'Terminale 2', couleur: '#6b8fd6', lien: null, professeurs: ['Claire Exemple', 'Paul Modèle'] }
const INFO: Matiere = { id: 'i', nom: 'INFO - Réseau', section: null, couleur: '#4fa3a5', lien: null, professeurs: [] }

let n = 0
function devoir(p: Partial<Devoir>): Devoir {
  n++
  return {
    id: `d${n}`,
    matiereId: 'm',
    titre: `Devoir ${n}`,
    description: '',
    echeance: null,
    echeanceHeure: true,
    creation: MAINTENANT - 10 * JOUR,
    miseAJour: MAINTENANT - 10 * JOUR,
    genre: 'devoir',
    points: 20,
    themeId: null,
    piecesJointes: [],
    lien: null,
    rendu: { statut: 'nouveau', enRetard: false, note: null, piecesJointes: [], lien: null },
    ...p
  }
}

function support(p: Partial<Support>): Support {
  n++
  return { id: `s${n}`, matiereId: 'm', titre: `Support ${n}`, description: '', themeId: null, creation: MAINTENANT, miseAJour: MAINTENANT, piecesJointes: [], lien: null, ...p }
}

describe('normalisation et recherche sans accents', () => {
  it('minuscules, accents, ligatures, apostrophes', () => {
    expect(normaliser('Électricité : Œuvre d’ÉTÉ')).toBe("electricite : oeuvre d'ete")
    expect(termesDe('  Réseau  reseau IP ')).toEqual(['reseau', 'ip'])
  })

  const donnees: DonneesCours = {
    matieres: [MATHS, INFO],
    themes: [{ id: 't1', matiereId: 'i', nom: 'Adressage IPv4', ordre: 0 }],
    devoirs: [
      devoir({ id: 'a', titre: 'TP sous-réseaux', matiereId: 'i', themeId: 't1', echeance: MAINTENANT + JOUR }),
      devoir({ id: 'b', titre: 'DM suites', description: 'Exercice sur les réseaux de neurones', echeance: MAINTENANT + 2 * JOUR }),
      devoir({ id: 'c', titre: 'Exposé', piecesJointes: [{ type: 'lien', titre: 'Masque de sous-réseau', url: 'https://a.fr/' }] })
    ],
    supports: [support({ id: 'x', titre: 'Cours réseau local', matiereId: 'i', creation: MAINTENANT - JOUR })]
  }
  const index = indexerRecherche(donnees)

  it('trouve sans accents dans titres, descriptions et pièces jointes ; titre d’abord', () => {
    const r = rechercher(index, 'RESEAU')
    expect(r.map((x) => x.entree.element.id)).toEqual(['x', 'a', 'b', 'c'])
    expect(r[0].entree.type).toBe('support')
  })

  it('tous les termes doivent correspondre (matière et thème compris)', () => {
    expect(rechercher(index, 'réseau maths').map((x) => x.entree.element.id)).toEqual(['b', 'c'])
    expect(rechercher(index, 'ipv4').map((x) => x.entree.element.id)).toEqual(['a'])
    expect(rechercher(index, 'introuvable')).toEqual([])
    expect(rechercher(index, '   ')).toEqual([])
  })

  it('limite le nombre de résultats', () => {
    const beaucoup = Array.from({ length: 450 }, (_, i) => ({ ...index[0]!, titre: `chapitre ${i}` }))
    expect(rechercher(beaucoup, 'chapitre')).toHaveLength(450)
  })
})

describe('surlignage', () => {
  it('surligne dans le texte d’origine, accents compris', () => {
    expect(segmentsSurlignes('Le réseau local', ['reseau'])).toEqual([
      { texte: 'Le ', surligne: false },
      { texte: 'réseau', surligne: true },
      { texte: ' local', surligne: false }
    ])
  })

  it('ligatures et plusieurs occurrences', () => {
    expect(segmentsSurlignes('Œuvre, oeuvre', ['oeuvre'])).toEqual([
      { texte: 'Œuvre', surligne: true },
      { texte: ', ', surligne: false },
      { texte: 'oeuvre', surligne: true }
    ])
  })

  it('sans terme : texte entier', () => {
    expect(segmentsSurlignes('abc', [])).toEqual([{ texte: 'abc', surligne: false }])
  })
})

describe('sections des devoirs', () => {
  const enRetardAncien = devoir({ id: 'r1', echeance: MAINTENANT - 20 * JOUR })
  const enRetardRecent = devoir({ id: 'r2', echeance: MAINTENANT - JOUR })
  const bientot = devoir({ id: 'f1', echeance: MAINTENANT + 3 * 3600_000 })
  const plusTard = devoir({ id: 'f2', echeance: MAINTENANT + 9 * JOUR })
  const sansDateAncien = devoir({ id: 'f3', echeance: null, creation: MAINTENANT - 30 * JOUR })
  const sansDateRecent = devoir({ id: 'f4', echeance: null, creation: MAINTENANT - JOUR })
  const rendu = devoir({ id: 't1', echeance: MAINTENANT - 3 * JOUR, rendu: { statut: 'rendu', enRetard: false, note: null, piecesJointes: [], lien: null } })
  const note = devoir({ id: 't2', echeance: MAINTENANT - JOUR, rendu: { statut: 'retourne', enRetard: false, note: 16, piecesJointes: [], lien: null } })
  const tous = [sansDateAncien, rendu, plusTard, enRetardAncien, note, bientot, sansDateRecent, enRetardRecent]

  it('trie chaque section par échéance, la plus proche de maintenant d’abord', () => {
    const s = sectionsDevoirs(tous, MAINTENANT, new Set(tous.map(cleDevoir)))
    expect(s.enRetard.map((d) => d.id)).toEqual(['r2', 'r1'])
    expect(s.aFaire.map((d) => d.id)).toEqual(['f1', 'f2', 'f4', 'f3'])
    expect(s.termines.map((d) => d.id)).toEqual(['t2', 't1'])
  })

  it('compte à faire et en retard par matière', () => {
    const avec = [...tous, devoir({ matiereId: 'i', echeance: MAINTENANT + JOUR })]
    expect(compterAFaire(avec, MAINTENANT, new Set()).size).toBe(0)
    const rien = sectionsDevoirs(tous, MAINTENANT, new Set())
    expect([rien.enRetard.length, rien.aFaire.length]).toEqual([0, 0])
    expect(rien.autres).toHaveLength(6)
    expect(rien.termines).toHaveLength(2)
    expect(compterAFaire(avec, MAINTENANT, new Set(avec.map(cleDevoir)))).toEqual(
      new Map([
        ['m', { aFaire: 4, enRetard: 2 }],
        ['i', { aFaire: 1, enRetard: 0 }]
      ])
    )
  })

  it('échéance proche (< 48 h, pas rendu)', () => {
    expect(echeanceProche(bientot, MAINTENANT)).toBe(true)
    expect(echeanceProche(plusTard, MAINTENANT)).toBe(false)
    expect(echeanceProche(enRetardRecent, MAINTENANT)).toBe(false)
  })
})

describe('rubriques Classroom', () => {
  const themes: Theme[] = [
    { id: 't2', matiereId: 'm', nom: 'Chapitre Limites', ordre: 1 },
    { id: 't1', matiereId: 'm', nom: 'Chapitre Suites', ordre: 0 },
    { id: 't3', matiereId: 'm', nom: 'Évaluations', ordre: 2 },
    { id: 't1', matiereId: 'i', nom: 'Réseaux', ordre: 0 }
  ]
  const donnees: DonneesCours = {
    matieres: [MATHS, INFO],
    themes,
    devoirs: [
      devoir({ id: 'dm', themeId: 't1', creation: 3 }),
      devoir({ id: 'qcm', themeId: 't1', creation: 9, miseAJour: 9, genre: 'qcm' }),
      devoir({ id: 'ailleurs', matiereId: 'i', themeId: 't1' })
    ],
    supports: [
      // Vieux support modifié hier : il ne remonte pas.
      support({ id: 'cours', themeId: 't1', creation: 5, miseAJour: 100 }),
      support({ id: 'b', themeId: 't2', creation: 1 }),
      support({ id: 'libre', themeId: null, creation: 2 }),
      support({ id: 'orphelin', themeId: 'supprimee', creation: 1 })
    ]
  }
  const vue = (d: DonneesCours, m: string): Array<[string | null, string[]]> => rubriquesDe(d, m).map((r) => [r.theme?.nom ?? null, r.elements.map((e) => e.element.id)])

  it('sans rubrique d’abord, puis toutes les rubriques, même vides ; devoirs et supports mélangés, plus récents d’abord', () => {
    expect(vue(donnees, 'm')).toEqual([
      [null, ['libre', 'orphelin']],
      ['Chapitre Suites', ['qcm', 'cours', 'dm']],
      ['Chapitre Limites', ['b']],
      ['Évaluations', []]
    ])
  })

  it('une rubrique de même identifiant dans une autre matière n’est pas mélangée ; pas de groupe « sans rubrique » vide', () => {
    expect(vue(donnees, 'i')).toEqual([['Réseaux', ['ailleurs']]])
    expect(vue({ ...donnees, themes: [], devoirs: [], supports: [] }, 'm')).toEqual([])
  })

  it('rien n’est perdu : chaque élément de la matière apparaît une seule fois', () => {
    const ids = rubriquesDe(donnees, 'm').flatMap((r) => r.elements.map((e) => e.element.id))
    expect(ids.sort()).toEqual(['b', 'cours', 'dm', 'libre', 'orphelin', 'qcm'])
  })

  it('empreinte : stable, propre à la matière, sans aucun identifiant lisible', () => {
    expect(cleRubrique('m', 't1')).toBe(cleRubrique('m', 't1'))
    expect(new Set([cleRubrique('m', 't1'), cleRubrique('i', 't1'), cleRubrique('m', 't2'), cleRubrique('m', null)]).size).toBe(4)
    expect(cleRubrique('612345678901', '900000000001')).toMatch(/^[0-9a-f]{16}$/)
  })

  it('mémoire des rubriques repliées : empreintes seulement, contenu abîmé ignoré', () => {
    const cle = cleRubrique('m', 't1')
    expect(lireReplies(JSON.stringify([cle, 'Chapitre Suites', 4, null]))).toEqual(new Set([cle]))
    expect(lireReplies(null)).toEqual(new Set())
    expect(lireReplies('{abîmé')).toEqual(new Set())
    expect(lireReplies('{"a":1}')).toEqual(new Set())
  })

  it('recherche par nom de rubrique (vide comprise) et de professeur, sans accents', () => {
    expect(rechercherLieux(donnees, 'evaluations').rubriques.map((t) => t.id)).toEqual(['t3'])
    expect(rechercherLieux(donnees, 'chapitre exemple').rubriques.map((t) => t.nom)).toEqual(['Chapitre Limites', 'Chapitre Suites'])
    expect(rechercherLieux(donnees, 'MODELE')).toEqual({ matieres: [MATHS], rubriques: [] })
    expect(rechercherLieux(donnees, '  ')).toEqual({ matieres: [], rubriques: [] })
    const index = indexerRecherche(donnees)
    expect(rechercher(index, 'modele limites').map((x) => x.entree.element.id)).toEqual(['b'])
  })

  it('résultats rangés dans leur rubrique ; une rubrique trouvée par son nom apparaît même vide', () => {
    const index = indexerRecherche(donnees)
    const groupes = (q: string): Array<[string, string | null, string[]]> =>
      grouperResultats(donnees, rechercher(index, q), rechercherLieux(donnees, q).rubriques).map((g) => [g.matiere.nom, g.theme?.nom ?? null, g.entrees.map((e) => e.element.id)])
    expect(groupes('evaluations')).toEqual([['Maths', 'Évaluations', []]])
    expect(groupes('suites')).toEqual([['Maths', 'Chapitre Suites', ['cours', 'qcm', 'dm'].sort((x, y) => dateDe(y) - dateDe(x))]])
    expect(groupes('support').map((g) => g[1]).sort()).toEqual([null, 'Chapitre Suites', 'Chapitre Limites'].sort())
  })

  const dateDe = (id: string): number => {
    const e = [...donnees.devoirs, ...donnees.supports].find((x) => x.id === id)!
    return 'echeance' in e && typeof e.echeance === 'number' ? e.echeance : e.creation
  }
})

describe('pièces jointes', () => {
  it('PDF et documents Google → lecteur ; images, Office, liens → navigateur', () => {
    const drive = (titre: string): Parameters<typeof ouvrableDansLecteur>[0] => ({ type: 'drive', titre, url: 'https://drive.google.com/x', driveId: '1abcdefghijk' })
    expect(ouvrableDansLecteur(drive('Cours.pdf'))).toBe(true)
    expect(ouvrableDansLecteur(drive('Fiche méthode limites'))).toBe(true)
    expect(ouvrableDansLecteur(drive('photo.JPG'))).toBe(false)
    expect(ouvrableDansLecteur(drive('rapport.docx'))).toBe(false)
    expect(ouvrableDansLecteur({ type: 'lien', titre: 'a.pdf', url: 'https://a.fr/a.pdf' })).toBe(false)
  })
})

describe('dates', () => {
  it('échéances relatives', () => {
    expect(formaterEcheance(new Date(2026, 11, 11, 23, 59).getTime(), true, MAINTENANT)).toBe('Aujourd’hui, 23:59')
    expect(formaterEcheance(new Date(2026, 11, 12, 8, 5).getTime(), true, MAINTENANT)).toBe('Demain, 08:05')
    expect(formaterEcheance(new Date(2026, 11, 10, 23, 59).getTime(), false, MAINTENANT)).toBe('Hier')
    expect(formaterEcheance(new Date(2026, 11, 15, 23, 59).getTime(), true, MAINTENANT)).toBe('mar. 15 déc., 23:59')
    expect(formaterEcheance(new Date(2027, 0, 10, 23, 59).getTime(), false, MAINTENANT)).toBe('dim. 10 janv. 2027')
    expect(formaterEcheance(new Date(2025, 8, 3).getTime(), false, MAINTENANT)).toBe('3 sept. 2025')
  })

  it('libellé d’échéance d’un devoir', () => {
    const d = devoir({ echeance: new Date(2026, 11, 12, 23, 59).getTime() })
    expect(libelleEcheance(d, 'a_faire', MAINTENANT)).toBe('À rendre : demain, 23:59')
    expect(libelleEcheance(d, 'en_retard', MAINTENANT)).toBe('Était à rendre : demain, 23:59')
    expect(libelleEcheance(devoir({ echeance: null }), 'a_faire', MAINTENANT)).toBe('Sans date limite')
  })

  it('« mis à jour il y a … »', () => {
    expect(ilYa(MAINTENANT - 20_000, MAINTENANT)).toBe('à l’instant')
    expect(ilYa(MAINTENANT - 5 * 60_000, MAINTENANT)).toBe('il y a 5 min')
    expect(ilYa(MAINTENANT - 3 * 3600_000, MAINTENANT)).toBe('il y a 3 h')
    expect(ilYa(MAINTENANT - JOUR, MAINTENANT)).toBe('hier')
    expect(ilYa(new Date(2026, 11, 2, 9).getTime(), MAINTENANT)).toBe('le 2 déc.')
  })
})
