import { describe, expect, it } from 'vitest'
import { ErreurGoogle } from '../connecteurs/google/erreurs'
import { enParallele, listerTout, recupererCours, type RequeteJson } from './recuperation'
import {
  CLASSES,
  DEVOIRS_MATHS,
  DEVOIRS_MATHS_PAGE2,
  DEVOIRS_PHYSIQUE,
  PROFESSEURS_MATHS,
  RENDUS_MATHS,
  RENDUS_PHYSIQUE,
  SUPPORTS_MATHS,
  THEMES_MATHS
} from './fixtures'

const MATHS = '612345678901'
const PHYSIQUE = '712345678902'

/** Faux Classroom : répond selon le chemin et le pageToken, note chaque appel. */
function fauxClassroom(pannes: Array<(url: URL) => boolean> = []): { requete: RequeteJson; appels: string[] } {
  const appels: string[] = []
  const requete = (async (url: string) => {
    appels.push(url)
    const u = new URL(url)
    if (pannes.some((p) => p(u))) throw new ErreurGoogle('permission', { statut: 403 })
    const chemin = u.pathname.replace('/v1/', '')
    const page = u.searchParams.get('pageToken')
    switch (chemin) {
      case 'courses':
        return CLASSES
      case `courses/${MATHS}/teachers`:
        return PROFESSEURS_MATHS
      case `courses/${MATHS}/topics`:
        return THEMES_MATHS
      case `courses/${MATHS}/courseWork`:
        return page === 'page2' ? DEVOIRS_MATHS_PAGE2 : DEVOIRS_MATHS
      case `courses/${MATHS}/courseWorkMaterials`:
        return SUPPORTS_MATHS
      case `courses/${MATHS}/courseWork/-/studentSubmissions`:
        return RENDUS_MATHS
      case `courses/${PHYSIQUE}/courseWork`:
        return DEVOIRS_PHYSIQUE
      case `courses/${PHYSIQUE}/courseWork/-/studentSubmissions`:
        return RENDUS_PHYSIQUE
      default:
        return {} // liste vide : Classroom omet le champ
    }
  }) as RequeteJson
  return { requete, appels }
}

describe('listerTout', () => {
  it('suit nextPageToken jusqu’au bout', async () => {
    const { requete, appels } = fauxClassroom()
    const l = await listerTout<{ id: string }>(requete, `https://classroom.googleapis.com/v1/courses/${MATHS}/courseWork?pageSize=100`, 'courseWork')
    expect(l.map((d) => d.id)).toEqual(['700000000001', '700000000002', '700000000003', '700000000004', '700000000005'])
    expect(appels).toHaveLength(2)
    expect(new URL(appels[1]).searchParams.get('pageToken')).toBe('page2')
    expect(new URL(appels[1]).searchParams.get('pageSize')).toBe('100')
  })

  it('s’arrête sur une pagination sans fin', async () => {
    let n = 0
    const requete = (async () => {
      n++
      return { x: [1], nextPageToken: 'encore' }
    }) as RequeteJson
    const l = await listerTout(requete, 'https://classroom.googleapis.com/v1/courses', 'x')
    expect(n).toBe(30)
    expect(l).toHaveLength(30)
  })
})

describe('enParallele', () => {
  it('respecte la limite et l’ordre des résultats', async () => {
    let enCours = 0
    let max = 0
    const taches = Array.from({ length: 9 }, (_, i) => async () => {
      enCours++
      max = Math.max(max, enCours)
      await new Promise((r) => setTimeout(r, 2))
      enCours--
      if (i === 4) throw new Error('quatre')
      return i
    })
    const r = await enParallele(taches, 3)
    expect(max).toBe(3)
    expect(r.map((x) => (x.status === 'fulfilled' ? x.value : 'x'))).toEqual([0, 1, 2, 3, 'x', 5, 6, 7, 8])
  })
})

describe('recupererCours', () => {
  it('récupère tout : classes actives, devoirs avec rendus, supports, thèmes, couleurs', async () => {
    const { requete, appels } = fauxClassroom()
    const r = await recupererCours(requete, { donnees: null, couleurs: {} })
    expect(r.avertissements).toEqual([])
    expect(r.donnees.matieres.map((m) => m.nom)).toEqual(['Maths', 'Physique'])
    expect(r.donnees.devoirs.map((d) => d.id)).toEqual(['700000000001', '700000000002', '700000000003', '700000000005', '710000000001'])
    expect(r.donnees.devoirs.find((d) => d.id === '710000000001')?.rendu?.statut).toBe('nouveau')
    expect(r.donnees.supports).toHaveLength(3)
    expect(r.donnees.themes).toHaveLength(3)
    expect(Object.keys(r.couleurs).sort()).toEqual([MATHS, PHYSIQUE])
    expect(r.donnees.matieres[0].couleur).not.toBe(r.donnees.matieres[1].couleur)
    expect(r.donnees.matieres.map((m) => m.professeurs)).toEqual([['Claire Exemple', 'Paul Modèle'], []])
    // 1 (classes) + 2 classes × 5 listes + 1 page 2 des devoirs de Maths ; jamais la classe archivée.
    expect(appels).toHaveLength(12)
    // Vie privée : jamais la liste des élèves, et seulement le nom des professeurs (ni adresse ni photo).
    expect(appels.every((a) => !/\/students|userProfiles/.test(new URL(a).pathname))).toBe(true)
    expect(new URL(appels.find((a) => a.includes('/teachers'))!).searchParams.get('fields')).toBe('nextPageToken,teachers(userId,profile(name))')
    expect(appels.some((a) => a.includes('812345678903'))).toBe(false)
    const classes = new URL(appels[0])
    expect(classes.searchParams.get('courseStates')).toBe('ACTIVE')
    expect(classes.searchParams.get('studentId')).toBe('me')
    expect(appels.find((a) => a.includes('studentSubmissions'))).toContain('userId=me')
  })

  it('une catégorie en échec garde les données précédentes et produit un avertissement', async () => {
    const precedent = await recupererCours(fauxClassroom().requete, { donnees: null, couleurs: {} })
    const { requete } = fauxClassroom([(u) => u.pathname.endsWith(`${MATHS}/courseWorkMaterials`)])
    const r = await recupererCours(requete, { donnees: precedent.donnees, couleurs: precedent.couleurs })
    expect(r.donnees.supports).toEqual(precedent.donnees.supports)
    expect(r.avertissements).toHaveLength(1)
    expect(r.avertissements[0]).toMatch(/^Maths : supports de cours pas à jour/)
    expect(r.couleurs).toEqual(precedent.couleurs)
  })

  it('noms des professeurs refusés ou bloqués : matière sans nom, ni erreur ni avertissement', async () => {
    const { requete } = fauxClassroom([(u) => u.pathname.endsWith('/teachers')])
    const r = await recupererCours(requete, { donnees: null, couleurs: {} })
    expect(r.avertissements).toEqual([])
    expect(r.donnees.matieres.map((m) => m.professeurs)).toEqual([[], []])
    expect(r.donnees.devoirs).toHaveLength(5)
  })

  it('panne passagère sur les professeurs : noms déjà connus gardés', async () => {
    const precedent = await recupererCours(fauxClassroom().requete, { donnees: null, couleurs: {} })
    const { requete } = fauxClassroom()
    const coupee = (async (url: string) => {
      if (url.includes('/teachers')) throw new ErreurGoogle('reseau')
      return requete(url)
    }) as RequeteJson
    const r = await recupererCours(coupee, { donnees: precedent.donnees, couleurs: precedent.couleurs })
    expect(r.donnees.matieres[0].professeurs).toEqual(['Claire Exemple', 'Paul Modèle'])
    expect(r.avertissements).toEqual([])
  })

  it('tout échoue sauf les professeurs → erreur globale quand même', async () => {
    const { requete } = fauxClassroom([(u) => u.pathname !== '/v1/courses' && !u.pathname.endsWith('/teachers')])
    await expect(recupererCours(requete, { donnees: null, couleurs: {} })).rejects.toBeInstanceOf(ErreurGoogle)
  })

  it('rendus inaccessibles : les devoirs sont à jour, l’état connu des rendus est gardé', async () => {
    const precedent = await recupererCours(fauxClassroom().requete, { donnees: null, couleurs: {} })
    const { requete } = fauxClassroom([(u) => u.pathname.endsWith('studentSubmissions') && u.pathname.includes(MATHS)])
    const r = await recupererCours(requete, { donnees: precedent.donnees, couleurs: precedent.couleurs })
    expect(r.donnees.devoirs.find((d) => d.id === '700000000002')?.rendu?.note).toBe(7.5)
    expect(r.avertissements[0]).toMatch(/état des rendus/)
  })

  it('liste des classes en échec → erreur globale', async () => {
    const { requete } = fauxClassroom([(u) => u.pathname === '/v1/courses'])
    await expect(recupererCours(requete, { donnees: null, couleurs: {} })).rejects.toBeInstanceOf(ErreurGoogle)
  })

  it('tout échoue après la liste des classes → erreur globale (pas de données vides enregistrées)', async () => {
    const { requete } = fauxClassroom([(u) => u.pathname !== '/v1/courses'])
    await expect(recupererCours(requete, { donnees: null, couleurs: {} })).rejects.toBeInstanceOf(ErreurGoogle)
  })

  it('aucune classe active', async () => {
    const requete = (async () => ({})) as RequeteJson
    const r = await recupererCours(requete, { donnees: null, couleurs: {} })
    expect(r.donnees).toEqual({ matieres: [], devoirs: [], supports: [], themes: [] })
  })
})
