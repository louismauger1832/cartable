import { describe, expect, it } from 'vitest'
import {
  analyserAdresse,
  analyserListeAdresses,
  analyserMessage,
  decoderBase64Url,
  decoderMotsEncodes,
  decoderTexte,
  nomFichierSur,
  parametre,
  type PartieGmail
} from './mime'

const b64url = (octets: Uint8Array | string): string =>
  Buffer.from(typeof octets === 'string' ? Buffer.from(octets, 'utf-8') : octets).toString('base64url')

describe('décodage', () => {
  it('base64url (avec ou sans remplissage, alphabet URL)', () => {
    const octets = new Uint8Array([0xfb, 0xff, 0xbf, 0x00, 0x41])
    expect(decoderBase64Url(b64url(octets))).toEqual(octets)
    expect(decoderBase64Url('-_-_')).toEqual(new Uint8Array([0xfb, 0xff, 0xbf]))
    expect(decoderBase64Url('QUI=')).toEqual(new Uint8Array([0x41, 0x42]))
  })

  it('texte UTF-8, même si le charset annoncé est autre (Gmail transcode)', () => {
    const octets = new Uint8Array(Buffer.from('Élève : réponse à côté', 'utf-8'))
    expect(decoderTexte(octets, 'iso-8859-1')).toBe('Élève : réponse à côté')
    expect(decoderTexte(octets)).toBe('Élève : réponse à côté')
  })

  it('texte ISO-8859-1 / windows-1252 quand les octets ne sont pas de l’UTF-8', () => {
    const latin1 = new Uint8Array([0xc9, 0x6c, 0xe8, 0x76, 0x65, 0x20, 0x80]) // « Élève € » en windows-1252
    expect(decoderTexte(latin1, 'ISO-8859-1')).toBe('Élève €')
    expect(decoderTexte(latin1, '"windows-1252"')).toBe('Élève €')
    expect(decoderTexte(latin1)).toBe('Élève €')
    expect(decoderTexte(latin1, 'utf-8')).toBe('Élève €')
    expect(decoderTexte(latin1, 'charset-inconnu')).toBe('Élève €')
  })

  it('mots encodés RFC 2047 (B et Q, mots adjacents recollés)', () => {
    expect(decoderMotsEncodes('=?UTF-8?B?w4l2YWx1YXRpb24=?= de maths')).toBe('Évaluation de maths')
    expect(decoderMotsEncodes('=?iso-8859-1?Q?R=E9union_parents?=')).toBe('Réunion parents')
    expect(decoderMotsEncodes('=?utf-8?Q?a?= =?utf-8?Q?b?=')).toBe('ab')
    expect(decoderMotsEncodes('pas encodé')).toBe('pas encodé')
  })

  it('paramètres d’en-tête', () => {
    expect(parametre('text/html; charset="ISO-8859-1"', 'charset')).toBe('ISO-8859-1')
    expect(parametre('text/plain;charset=utf-8; format=flowed', 'charset')).toBe('utf-8')
    expect(parametre('attachment; filename="Cours 3.pdf"', 'filename')).toBe('Cours 3.pdf')
    expect(parametre(undefined, 'charset')).toBeUndefined()
  })
})

describe('adresses', () => {
  it('nom + adresse, guillemets, adresse seule', () => {
    expect(analyserAdresse('Mme Martin <martin@lycee.example>')).toEqual({ nom: 'Mme Martin', adresse: 'martin@lycee.example' })
    expect(analyserAdresse('"Durand, Paul" <p.durand@lycee.example>')).toEqual({ nom: 'Durand, Paul', adresse: 'p.durand@lycee.example' })
    expect(analyserAdresse('eleve@lycee.example')).toEqual({ nom: 'eleve', adresse: 'eleve@lycee.example' })
    expect(analyserAdresse('<x@y.example>')).toEqual({ nom: 'x', adresse: 'x@y.example' })
    expect(analyserAdresse('=?UTF-8?Q?Vie_scolaire_=C3=A9l=C3=A8ves?= <vs@lycee.example>').nom).toBe('Vie scolaire élèves')
  })

  it('liste d’adresses (virgules dans les guillemets ignorées)', () => {
    expect(analyserListeAdresses('"Durand, Paul" <p@l.example>, a@b.example ,  Léa <lea@c.example>')).toEqual([
      { nom: 'Durand, Paul', adresse: 'p@l.example' },
      { nom: 'a', adresse: 'a@b.example' },
      { nom: 'Léa', adresse: 'lea@c.example' }
    ])
    expect(analyserListeAdresses(undefined)).toEqual([])
  })
})

describe('analyse MIME d’un message Gmail', () => {
  const message: PartieGmail = {
    partId: '',
    mimeType: 'multipart/mixed',
    parts: [
      {
        partId: '0',
        mimeType: 'multipart/related',
        parts: [
          {
            partId: '0.0',
            mimeType: 'multipart/alternative',
            parts: [
              { partId: '0.0.0', mimeType: 'text/plain', headers: [{ name: 'Content-Type', value: 'text/plain; charset=UTF-8' }], body: { size: 5, data: b64url('Salut') } },
              { partId: '0.0.1', mimeType: 'text/html', headers: [{ name: 'Content-Type', value: 'text/html; charset="UTF-8"' }], body: { size: 12, data: b64url('<p>Salut</p>') } }
            ]
          },
          {
            partId: '0.1',
            mimeType: 'image/png',
            filename: '',
            headers: [{ name: 'Content-ID', value: '<logo@lycee>' }, { name: 'Content-Disposition', value: 'inline' }],
            body: { size: 120, attachmentId: 'ANGjdJ_logo' }
          }
        ]
      },
      {
        partId: '1',
        mimeType: 'application/pdf',
        filename: 'Sujet DS.pdf',
        headers: [{ name: 'Content-Disposition', value: 'attachment; filename="Sujet DS.pdf"' }],
        body: { size: 52_000, attachmentId: 'ANGjdJ_pdf' }
      },
      {
        partId: '2',
        mimeType: 'application/octet-stream',
        filename: 'corrige.PDF',
        body: { size: 1000, attachmentId: 'ANGjdJ_oct' }
      },
      {
        partId: '3',
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        filename: 'Exercices.docx',
        body: { size: 9000, attachmentId: 'ANGjdJ_docx' }
      },
      { partId: '4', mimeType: 'text/plain', filename: 'notes.txt', body: { size: 3, data: b64url('abc') } }
    ]
  }

  it('choisit le HTML et le texte, sépare images intégrées et pièces jointes', () => {
    const a = analyserMessage(message)
    expect(a.html).toMatchObject({ partId: '0.0.1', charset: 'UTF-8' })
    expect(a.texte).toMatchObject({ partId: '0.0.0', charset: 'UTF-8' })
    expect(a.images).toEqual([{ cid: 'logo@lycee', type: 'image/png', partId: '0.1', taille: 120, attachmentId: 'ANGjdJ_logo', data: undefined }])
    expect(a.piecesJointes.map((p) => [p.partId, p.nom, p.pdf])).toEqual([
      ['1', 'Sujet DS.pdf', true],
      ['2', 'corrige.PDF', true],
      ['3', 'Exercices.docx', false],
      ['4', 'notes.txt', false]
    ])
  })

  it('mail texte seul, sans partie', () => {
    const a = analyserMessage({ partId: '', mimeType: 'text/plain', body: { size: 3, data: b64url('abc') } })
    expect(a.html).toBeNull()
    expect(a.texte?.data).toBe(b64url('abc'))
    expect(a.piecesJointes).toEqual([])
  })

  it('message transféré (message/rfc822) : ses pièces jointes sont listées', () => {
    const a = analyserMessage({
      partId: '',
      mimeType: 'multipart/mixed',
      parts: [
        { partId: '0', mimeType: 'text/plain', body: { size: 1, data: b64url('x') } },
        {
          partId: '1',
          mimeType: 'message/rfc822',
          parts: [{ partId: '1.0', mimeType: 'application/pdf', filename: 'transfere.pdf', body: { size: 10, attachmentId: 'A' } }]
        }
      ]
    })
    expect(a.piecesJointes.map((p) => p.nom)).toEqual(['transfere.pdf'])
  })

  it('arbre vide ou absent', () => {
    expect(analyserMessage(undefined)).toEqual({ html: null, texte: null, piecesJointes: [], images: [] })
  })
})

describe('nom de fichier', () => {
  it('caractères interdits par Windows et noms réservés', () => {
    expect(nomFichierSur('Cours: chap 1/2?.pdf')).toBe('Cours_ chap 1_2_.pdf')
    expect(nomFichierSur('..\\..\\evil.exe')).toBe('_.._evil.exe')
    expect(nomFichierSur('CON.txt')).toBe('_CON.txt')
    expect(nomFichierSur('   ')).toBe('Pièce jointe')
  })
})
