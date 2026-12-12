import { describe, expect, it } from 'vitest'
import { analyserFichier, analyserPageListe, cleDemande, demandeValide, echapperRecherche, planListe, typeDeMime, urlListe } from './liste'

describe('typeDeMime', () => {
  it('reconnaît les familles', () => {
    expect(typeDeMime('application/vnd.google-apps.folder')).toBe('dossier')
    expect(typeDeMime('application/pdf')).toBe('pdf')
    expect(typeDeMime('application/vnd.google-apps.document')).toBe('document')
    expect(typeDeMime('application/vnd.openxmlformats-officedocument.wordprocessingml.document')).toBe('document')
    expect(typeDeMime('application/vnd.google-apps.spreadsheet')).toBe('tableur')
    expect(typeDeMime('application/vnd.google-apps.presentation')).toBe('presentation')
    expect(typeDeMime('application/vnd.google-apps.form')).toBe('formulaire')
    expect(typeDeMime('image/jpeg')).toBe('image')
    expect(typeDeMime('video/mp4')).toBe('video')
    expect(typeDeMime('audio/mpeg')).toBe('audio')
    expect(typeDeMime('application/zip')).toBe('archive')
    expect(typeDeMime('text/plain')).toBe('texte')
    expect(typeDeMime('application/vnd.google-apps.shortcut')).toBe('raccourci')
    expect(typeDeMime('application/x-inconnu')).toBe('autre')
  })
})

describe('demandeValide', () => {
  it('accepte une demande correcte et normalise la recherche', () => {
    expect(demandeValide({ espace: 'mon-drive', dossier: null, recherche: '  maths   td ' })).toEqual({ espace: 'mon-drive', dossier: null, recherche: 'maths td' })
    expect(demandeValide({ espace: 'partages', dossier: 'abc_1-2' })).toEqual({ espace: 'partages', dossier: 'abc_1-2', recherche: '' })
  })
  it('refuse espace inconnu, dossier piégé, entrée non objet', () => {
    expect(demandeValide({ espace: 'corbeille', dossier: null, recherche: '' })).toBeNull()
    expect(demandeValide({ espace: 'mon-drive', dossier: "x' or '1'='1", recherche: '' })).toBeNull()
    expect(demandeValide({ espace: 'mon-drive', dossier: 12, recherche: '' })).toBeNull()
    expect(demandeValide('mon-drive')).toBeNull()
    expect(demandeValide(null)).toBeNull()
  })
  it('borne la recherche à 200 caractères', () => {
    expect(demandeValide({ espace: 'recents', dossier: null, recherche: 'a'.repeat(500) })?.recherche).toHaveLength(200)
  })
})

describe('echapperRecherche et planListe', () => {
  it('échappe apostrophes et antislashs (aucune injection dans q)', () => {
    expect(echapperRecherche("l'histoire")).toBe("l\\'histoire")
    expect(echapperRecherche('a\\b')).toBe('a\\\\b')
    expect(echapperRecherche("x' or name contains '")).toBe("x\\' or name contains \\'")
  })
  it('choisit la requête selon l’espace, le dossier et la recherche', () => {
    expect(planListe({ espace: 'mon-drive', dossier: null, recherche: '' }).q).toBe("'root' in parents and trashed = false")
    expect(planListe({ espace: 'partages', dossier: null, recherche: '' }).q).toBe('sharedWithMe = true and trashed = false')
    expect(planListe({ espace: 'partages', dossier: 'D1', recherche: '' }).q).toBe("'D1' in parents and trashed = false")
    const recents = planListe({ espace: 'recents', dossier: null, recherche: '' })
    expect(recents.q).toBe("viewedByMeTime > '1970-01-01T00:00:00' and mimeType != 'application/vnd.google-apps.folder' and trashed = false")
    expect(recents.orderBy).toBe('viewedByMeTime desc')
    expect(recents.pagesMax).toBe(1)
    const cherche = planListe({ espace: 'mon-drive', dossier: 'D1', recherche: "bac d'anglais" })
    expect(cherche.q).toBe("name contains 'bac d\\'anglais' and trashed = false")
    expect(cherche.pagesMax).toBe(1)
  })
  it('urlListe : paramètres encodés, jeton de page', () => {
    const u = new URL(urlListe(planListe({ espace: 'mon-drive', dossier: null, recherche: '' }), 'jeton+/='))
    expect(u.origin + u.pathname).toBe('https://www.googleapis.com/drive/v3/files')
    expect(u.searchParams.get('q')).toBe("'root' in parents and trashed = false")
    expect(u.searchParams.get('pageToken')).toBe('jeton+/=')
    expect(u.searchParams.get('pageSize')).toBe('200')
    expect(u.searchParams.get('fields')).toContain('nextPageToken')
    expect(u.searchParams.get('includeItemsFromAllDrives')).toBe('true')
  })
})

describe('analyserFichier / analyserPageListe', () => {
  const brut = {
    id: 'f1',
    name: 'Sujet bac.pdf',
    mimeType: 'application/pdf',
    modifiedTime: '2026-12-01T10:00:00.000Z',
    viewedByMeTime: '2026-12-10T08:00:00.000Z',
    size: '12345',
    owners: [{ displayName: 'M. Dupont' }],
    capabilities: { canDownload: true }
  }
  it('met en forme un PDF', () => {
    expect(analyserFichier(brut, 'mon-drive')).toEqual({
      id: 'f1',
      nom: 'Sujet bac.pdf',
      mimeType: 'application/pdf',
      type: 'pdf',
      date: '2026-12-01T10:00:00.000Z',
      taille: 12345,
      proprietaire: 'M. Dupont',
      lisible: true,
      dossierCible: null
    })
  })
  it('Récents : date de dernière ouverture', () => {
    expect(analyserFichier(brut, 'recents')?.date).toBe('2026-12-10T08:00:00.000Z')
  })
  it('Docs lisible (export), image non lisible, téléchargement bloqué non lisible', () => {
    expect(analyserFichier({ id: 'd', name: 'D', mimeType: 'application/vnd.google-apps.document' }, 'mon-drive')?.lisible).toBe(true)
    expect(analyserFichier({ id: 'i', name: 'I', mimeType: 'image/png' }, 'mon-drive')?.lisible).toBe(false)
    expect(analyserFichier({ ...brut, capabilities: { canDownload: false } }, 'mon-drive')?.lisible).toBe(false)
  })
  it('raccourcis : vers un dossier (on y entre) et vers un PDF (lisible, icône PDF)', () => {
    const versDossier = analyserFichier(
      { id: 'r1', name: 'Maths', mimeType: 'application/vnd.google-apps.shortcut', shortcutDetails: { targetId: 'dos', targetMimeType: 'application/vnd.google-apps.folder' } },
      'mon-drive'
    )
    expect(versDossier).toMatchObject({ type: 'dossier', dossierCible: 'dos', lisible: false })
    const versPdf = analyserFichier(
      { id: 'r2', name: 'Cours', mimeType: 'application/vnd.google-apps.shortcut', shortcutDetails: { targetId: 'p', targetMimeType: 'application/pdf' } },
      'mon-drive'
    )
    expect(versPdf).toMatchObject({ type: 'pdf', dossierCible: null, lisible: true })
  })
  it('valeurs absentes ou invalides', () => {
    const f = analyserFichier({ id: 'x', mimeType: 'application/vnd.google-apps.folder', modifiedTime: 'pas une date', size: 'abc' }, 'mon-drive')
    expect(f).toMatchObject({ nom: 'Sans titre', type: 'dossier', date: null, taille: null, proprietaire: null })
    expect(analyserFichier({ id: '../x', mimeType: 'application/pdf' }, 'mon-drive')).toBeNull()
    expect(analyserFichier({ id: 'x' }, 'mon-drive')).toBeNull()
  })
  it('page : garde les fichiers valides et le jeton suivant', () => {
    const r = analyserPageListe({ files: [brut, { id: 'bad id' }, 'x', null], nextPageToken: 'p2' }, 'mon-drive')
    expect(r.fichiers.map((f) => f.id)).toEqual(['f1'])
    expect(r.suivant).toBe('p2')
    expect(analyserPageListe({}, 'mon-drive')).toEqual({ fichiers: [], suivant: null })
    expect(analyserPageListe(null, 'mon-drive')).toEqual({ fichiers: [], suivant: null })
  })
})

describe('cleDemande', () => {
  it('une clé par espace et dossier ; la recherche n’est pas mise en cache', () => {
    expect(cleDemande({ espace: 'mon-drive', dossier: null, recherche: '' })).toBe('mon-drive')
    expect(cleDemande({ espace: 'partages', dossier: 'D', recherche: '' })).toBe('partages:D')
    expect(cleDemande({ espace: 'mon-drive', dossier: null, recherche: 'x' })).toBeNull()
  })
})
