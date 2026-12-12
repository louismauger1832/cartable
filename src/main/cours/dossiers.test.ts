import { describe, expect, it } from 'vitest'
import type { FichierDrive } from '../../shared/drive'
import { AccesDossiers, dossierDe, listerContenuDossier } from './dossiers'
import type { RequeteJson } from './recuperation'

const JOINT = '1DossierJoint0000'
const PIECE = '1PieceOpaque00000'
const SOUS = '1SousDossier00000'
const PDF = '1FichierPdf000000'
const MIME_DOSSIER = 'application/vnd.google-apps.folder'
const MIME_RACCOURCI = 'application/vnd.google-apps.shortcut'

const fichier = (id: string, type: FichierDrive['type'], dossierCible: string | null = null): FichierDrive => ({
  id, nom: id, mimeType: 'x/y', type, date: null, taille: null, proprietaire: null, lisible: type === 'pdf', dossierCible
})

function banc(max?: number): { acces: AccesDossiers; env: { pieces: Set<string>; joints: Set<string>; generation: number } } {
  const env = { pieces: new Set([JOINT, PIECE]), joints: new Set([JOINT]), generation: 0 }
  const acces = new AccesDossiers(
    { pieceConnue: (id) => env.pieces.has(id), dossierJoint: (id) => env.pieces.has(id) && env.joints.has(id), generation: () => env.generation },
    max
  )
  return { acces, env }
}

describe('accès aux dossiers joints', () => {
  it('au départ, seul le dossier joint peut être listé', () => {
    const { acces } = banc()
    expect(acces.peutLister(JOINT)).toBe(true)
    for (const id of [PIECE, SOUS, PDF, 'root', '../..', '', null, 42]) expect(acces.peutLister(id)).toBe(false)
    expect(acces.peutOuvrir(PDF)).toBe(false)
  })

  it('contenu servi : fichiers ouvrables (pas listables), sous-dossiers listables de proche en proche', () => {
    const { acces } = banc()
    acces.servir(JOINT, [fichier(SOUS, 'dossier'), fichier(PDF, 'pdf')])
    expect(acces.peutLister(SOUS)).toBe(true)
    expect(acces.peutOuvrir(PDF)).toBe(true)
    expect(acces.peutLister(PDF)).toBe(false)
    acces.servir(SOUS, [fichier('1Profond000000000', 'dossier')])
    expect(acces.peutLister('1Profond000000000')).toBe(true)
  })

  it('un parent non autorisé ne donne accès à rien', () => {
    const { acces } = banc()
    acces.servir('1DossierEtranger0', [fichier(PDF, 'pdf')])
    expect(acces.peutOuvrir(PDF)).toBe(false)
  })

  it('dossier retiré de Classroom : tout ce qui en venait est refusé', () => {
    const { acces, env } = banc()
    acces.servir(JOINT, [fichier(SOUS, 'dossier'), fichier(PDF, 'pdf')])
    env.pieces.delete(JOINT)
    for (const id of [JOINT, SOUS]) expect(acces.peutLister(id)).toBe(false)
    expect(acces.peutOuvrir(PDF)).toBe(false)
  })

  it('déconnexion ou autre compte : oubli complet, même si le nouveau compte a le même dossier joint', () => {
    const { acces, env } = banc()
    acces.servir(JOINT, [fichier(SOUS, 'dossier'), fichier(PDF, 'pdf')])
    env.generation++
    expect(acces.peutLister(SOUS)).toBe(false)
    expect(acces.peutOuvrir(PDF)).toBe(false)
    expect(acces.peutLister(JOINT)).toBe(true)
  })

  it('pièce jointe découverte comme dossier, ou raccourci vers un dossier', () => {
    const { acces, env } = banc()
    acces.declarerDossier(PIECE, PIECE)
    expect(acces.peutLister(PIECE)).toBe(true)
    acces.declarerDossier(PIECE, SOUS)
    expect(acces.peutLister(SOUS)).toBe(true)
    acces.declarerDossier('1PasDansClassroom', '1Autre00000000000')
    expect(acces.peutLister('1Autre00000000000')).toBe(false)
    env.pieces.delete(PIECE)
    expect(acces.peutLister(SOUS)).toBe(false)
  })

  it('raccourci vers un dossier rangé dans un dossier joint : la cible se déplie', () => {
    const { acces } = banc()
    acces.servir(JOINT, [fichier('1Raccourci0000000', 'dossier', SOUS)])
    expect(acces.peutLister(SOUS)).toBe(true)
    expect(acces.peutLister('1Raccourci0000000')).toBe(false)
  })

  it('mémoire bornée : les plus anciens partent d’abord', () => {
    const { acces } = banc(2)
    acces.servir(JOINT, ['1Fichier0000000A', '1Fichier0000000B', '1Fichier0000000C'].map((id) => fichier(id, 'pdf')))
    expect(acces.peutOuvrir('1Fichier0000000A')).toBe(false)
    expect(acces.peutOuvrir('1Fichier0000000C')).toBe(true)
  })
})

describe('lecture d’un dossier', () => {
  it('demande seulement le contenu de ce dossier, toutes pages comprises', async () => {
    const appels: URL[] = []
    const requete = (async (url: string) => {
      const u = new URL(url)
      appels.push(u)
      return u.searchParams.get('pageToken')
        ? { files: [{ id: PDF, name: 'Cours.pdf', mimeType: 'application/pdf' }] }
        : { files: [{ id: SOUS, name: 'TP', mimeType: MIME_DOSSIER }], nextPageToken: 'suite' }
    }) as RequeteJson
    const l = await listerContenuDossier(JOINT, requete)
    expect(l.fichiers.map((f) => [f.nom, f.type, f.lisible])).toEqual([['TP', 'dossier', false], ['Cours.pdf', 'pdf', true]])
    expect(l.complet).toBe(true)
    expect(appels).toHaveLength(2)
    expect(appels.every((u) => u.searchParams.get('q') === `'${JOINT}' in parents and trashed = false`)).toBe(true)
  })

  it('dossier énorme : arrêt à 5 pages, signalé incomplet', async () => {
    let n = 0
    const l = await listerContenuDossier(JOINT, (async () => ({ files: [], nextPageToken: `p${++n}` })) as RequeteJson)
    expect(n).toBe(5)
    expect(l.complet).toBe(false)
  })

  it('dossierDe : dossier, raccourci vers un dossier, ou ni l’un ni l’autre', async () => {
    const avec = (r: unknown): RequeteJson => (async () => r) as RequeteJson
    expect(await dossierDe(PIECE, avec({ id: PIECE, mimeType: MIME_DOSSIER }))).toBe(PIECE)
    expect(await dossierDe(PIECE, avec({ id: PIECE, mimeType: MIME_RACCOURCI, shortcutDetails: { targetId: SOUS, targetMimeType: MIME_DOSSIER } }))).toBe(SOUS)
    expect(await dossierDe(PIECE, avec({ id: PIECE, mimeType: 'image/png' }))).toBeNull()
    expect(await dossierDe(PIECE, avec(null))).toBeNull()
  })
})
