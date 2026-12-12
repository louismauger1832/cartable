import { describe, expect, it } from 'vitest'
import { PdfTropGros } from '../google/flux'
import {
  analyserMetadonnees,
  choisirOuverture,
  idDriveValide,
  lienGoogleSur,
  lireReponseBornee,
  nomPdf,
  telechargerFichierDrive,
  urlExport,
  urlMedia,
  type Requete
} from './telechargement'

const PDF = new TextEncoder().encode('%PDF-1.7\n…')

/** Flux de `n` morceaux de `taille` octets (sans fin si n = Infinity), qui compte les lectures et l'annulation. */
function fluxDe(taille: number, n: number): { flux: ReadableStream<Uint8Array>; lus: () => number; annule: () => boolean } {
  let lus = 0
  let annule = false
  const flux = new ReadableStream<Uint8Array>({
    pull(c) {
      if (lus >= n) return c.close()
      lus++
      c.enqueue(new Uint8Array(taille))
    },
    cancel() {
      annule = true
    }
  })
  return { flux, lus: () => lus, annule: () => annule }
}

const json = (o: unknown): Response => new Response(JSON.stringify(o), { headers: { 'content-type': 'application/json' } })

/** Fausse requête Google : métadonnées par id, corps de téléchargement fourni par une fabrique ; garde les appels. */
function fausseRequete(metas: Record<string, unknown>, corps: () => Response = () => new Response(PDF)) {
  const appels: Array<{ url: string; signal?: AbortSignal; delaiMs?: number; accept?: string }> = []
  const requete: Requete = async (url, options) => {
    appels.push({ url, signal: options?.signal, delaiMs: options?.delaiMs, accept: options?.headers?.Accept })
    const u = new URL(url)
    if (u.searchParams.has('fields')) {
      const id = decodeURIComponent(u.pathname.split('/').pop() ?? '')
      return json(metas[id] ?? {})
    }
    return corps()
  }
  return { requete, appels }
}

describe('choisirOuverture', () => {
  it('PDF → alt=media, Docs/Sheets/Slides/Dessins → export, raccourci → cible, le reste → pas-pdf', () => {
    expect(choisirOuverture('application/pdf')).toBe('media')
    expect(choisirOuverture('application/vnd.google-apps.document')).toBe('export')
    expect(choisirOuverture('application/vnd.google-apps.spreadsheet')).toBe('export')
    expect(choisirOuverture('application/vnd.google-apps.presentation')).toBe('export')
    expect(choisirOuverture('application/vnd.google-apps.drawing')).toBe('export')
    expect(choisirOuverture('application/vnd.google-apps.shortcut')).toBe('raccourci')
    for (const m of ['application/vnd.google-apps.folder', 'application/vnd.google-apps.form', 'image/png', 'video/mp4', 'application/zip', '', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document']) {
      expect(choisirOuverture(m)).toBe('pas-pdf')
    }
  })
})

describe('idDriveValide et adresses', () => {
  it('n’accepte que des identifiants opaques', () => {
    expect(idDriveValide('1AbC-_x9')).toBe(true)
    for (const id of ['', '../x', 'a/b', 'a?b', 'a b', '%2e%2e', 'a'.repeat(201), 42, null, undefined]) expect(idDriveValide(id)).toBe(false)
  })
  it('construit les adresses de l’API Drive', () => {
    expect(urlMedia('abc')).toBe('https://www.googleapis.com/drive/v3/files/abc?alt=media&supportsAllDrives=true')
    expect(urlExport('abc')).toBe('https://www.googleapis.com/drive/v3/files/abc/export?mimeType=application%2Fpdf')
  })
  it('lienGoogleSur : https vers google.com seulement', () => {
    expect(lienGoogleSur('https://drive.google.com/file/d/x/view')).toBe('https://drive.google.com/file/d/x/view')
    expect(lienGoogleSur('https://docs.google.com/document/d/x/edit')).toBe('https://docs.google.com/document/d/x/edit')
    for (const l of ['http://drive.google.com/x', 'https://drive.google.com.evil.io/', 'https://evil.io/#drive.google.com', 'javascript:alert(1)', 'https://u:p@drive.google.com/', 42]) {
      expect(lienGoogleSur(l)).toBeNull()
    }
  })
  it('nomPdf : nettoyé, avec .pdf', () => {
    expect(nomPdf('Cours de maths')).toBe('Cours de maths.pdf')
    expect(nomPdf('sujet.PDF')).toBe('sujet.PDF')
    expect(nomPdf('a/b\\c:d')).toBe('c_d.pdf')
    expect(nomPdf('')).toBe('Document.pdf')
  })
})

describe('analyserMetadonnees', () => {
  it('lit les champs utiles', () => {
    expect(
      analyserMetadonnees({
        id: 'f1',
        name: ' TD 3 ',
        mimeType: 'application/pdf',
        size: '2048',
        webViewLink: 'https://drive.google.com/file/d/f1/view',
        capabilities: { canDownload: true }
      })
    ).toEqual({ id: 'f1', nom: 'TD 3', mimeType: 'application/pdf', taille: 2048, lien: 'https://drive.google.com/file/d/f1/view', telechargeable: true, raccourci: null })
  })
  it('refuse une réponse inutilisable et un id piégé', () => {
    expect(analyserMetadonnees(null)).toBeNull()
    expect(analyserMetadonnees({ id: '../x', mimeType: 'application/pdf' })).toBeNull()
    expect(analyserMetadonnees({ id: 'x' })).toBeNull()
  })
  it('téléchargement bloqué et raccourci', () => {
    const m = analyserMetadonnees({ id: 'r', mimeType: 'application/vnd.google-apps.shortcut', capabilities: { canDownload: false }, shortcutDetails: { targetId: 'cible', targetMimeType: 'application/pdf' } })
    expect(m?.telechargeable).toBe(false)
    expect(m?.raccourci).toEqual({ cible: 'cible', mimeType: 'application/pdf' })
    expect(analyserMetadonnees({ id: 'r', mimeType: 'x', shortcutDetails: { targetId: '../evil' } })?.raccourci).toBeNull()
  })
})

describe('telechargerFichierDrive', () => {
  it('PDF : alt=media, délai long, abandon possible, nom et source', async () => {
    const { requete, appels } = fausseRequete({ p1: { id: 'p1', name: 'Chapitre 2', mimeType: 'application/pdf', size: '20', webViewLink: 'https://drive.google.com/file/d/p1/view' } })
    const r = await telechargerFichierDrive('p1', requete)
    expect(r).not.toBe('pas-pdf')
    if (r === 'pas-pdf') return
    expect([...r.octets.slice(0, 5)]).toEqual([...PDF.slice(0, 5)])
    expect(r).toMatchObject({ nom: 'Chapitre 2.pdf', source: 'https://drive.google.com/file/d/p1/view', id: 'p1' })
    expect(appels[1].url).toBe(urlMedia('p1'))
    expect(appels[1].delaiMs).toBeGreaterThanOrEqual(60_000)
    expect(appels[1].signal).toBeInstanceOf(AbortSignal)
    expect(appels[1].accept).toBe('*/*')
  })
  it('Google Docs : export PDF', async () => {
    const { requete, appels } = fausseRequete({ d1: { id: 'd1', name: 'Exposé', mimeType: 'application/vnd.google-apps.document' } })
    const r = await telechargerFichierDrive('d1', requete)
    expect(appels[1].url).toBe(urlExport('d1'))
    expect(r !== 'pas-pdf' && r.nom).toBe('Exposé.pdf')
    expect(r !== 'pas-pdf' && r.source).toBe('https://drive.google.com/file/d/d1/view')
  })
  it('autre type ou téléchargement bloqué → pas-pdf, sans téléchargement', async () => {
    const { requete, appels } = fausseRequete({
      i: { id: 'i', name: 'photo.png', mimeType: 'image/png' },
      b: { id: 'b', name: 'b.pdf', mimeType: 'application/pdf', capabilities: { canDownload: false } }
    })
    expect(await telechargerFichierDrive('i', requete)).toBe('pas-pdf')
    expect(await telechargerFichierDrive('b', requete)).toBe('pas-pdf')
    expect(appels.every((a) => new URL(a.url).searchParams.has('fields'))).toBe(true)
  })
  it('raccourci : suit la cible une fois (clé = id de la cible)', async () => {
    const { requete, appels } = fausseRequete({
      r: { id: 'r', name: 'raccourci', mimeType: 'application/vnd.google-apps.shortcut', shortcutDetails: { targetId: 'c', targetMimeType: 'application/pdf' } },
      c: { id: 'c', name: 'Cible', mimeType: 'application/pdf' }
    })
    const res = await telechargerFichierDrive('r', requete)
    expect(res !== 'pas-pdf' && res.id).toBe('c')
    expect(appels.map((a) => a.url)).toContain(urlMedia('c'))
  })
  it('raccourci vers un raccourci : pas de boucle', async () => {
    const { requete } = fausseRequete({
      a: { id: 'a', mimeType: 'application/vnd.google-apps.shortcut', shortcutDetails: { targetId: 'b' } },
      b: { id: 'b', mimeType: 'application/vnd.google-apps.shortcut', shortcutDetails: { targetId: 'a' } }
    })
    expect(await telechargerFichierDrive('a', requete)).toBe('pas-pdf')
  })
  it('taille annoncée par Drive au-delà de la limite : refus avant tout téléchargement', async () => {
    const { requete, appels } = fausseRequete({ g: { id: 'g', mimeType: 'application/pdf', size: String(200 * 1024 * 1024) } })
    await expect(telechargerFichierDrive('g', requete)).rejects.toBeInstanceOf(PdfTropGros)
    expect(appels).toHaveLength(1)
  })
  it('flux sans Content-Length qui dépasse : arrêt immédiat, requête abandonnée', async () => {
    const f = fluxDe(1024, Number.POSITIVE_INFINITY)
    const { requete, appels } = fausseRequete({ x: { id: 'x', mimeType: 'application/vnd.google-apps.presentation' } }, () => new Response(f.flux))
    await expect(telechargerFichierDrive('x', requete, 10 * 1024)).rejects.toBeInstanceOf(PdfTropGros)
    expect(appels[1].signal?.aborted).toBe(true)
    expect(f.annule()).toBe(true)
    expect(f.lus()).toBeLessThan(16)
  })
  it('identifiant invalide : refus sans requête', async () => {
    const { requete, appels } = fausseRequete({})
    await expect(telechargerFichierDrive('../../evil', requete)).rejects.toThrow('identifiant Drive invalide')
    expect(appels).toHaveLength(0)
  })
  it('métadonnées illisibles : erreur', async () => {
    const requete: Requete = async () => new Response('pas du json')
    await expect(telechargerFichierDrive('ok', requete)).rejects.toThrow('métadonnées Drive illisibles')
  })
})

describe('lireReponseBornee', () => {
  it('Content-Length trop grand : abandon sans lecture', async () => {
    const f = fluxDe(10, 5)
    let abandon = false
    const r = new Response(f.flux, { headers: { 'content-length': '999999' } })
    await expect(lireReponseBornee(r, 100, () => (abandon = true))).rejects.toBeInstanceOf(PdfTropGros)
    expect(abandon).toBe(true)
    expect(f.lus()).toBeLessThanOrEqual(1)
  })
  it('lit un corps sous la limite', async () => {
    const r = new Response(fluxDe(10, 5).flux)
    expect((await lireReponseBornee(r, 100, () => undefined)).byteLength).toBe(50)
  })
})
