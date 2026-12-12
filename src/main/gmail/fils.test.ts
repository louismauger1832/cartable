import { describe, expect, it } from 'vitest'
import {
  SANS_OBJET,
  cacheVide,
  construireMessage,
  dossierValide,
  idValide,
  lienGmail,
  lireCache,
  marquerDansListes,
  memoriserFil,
  MAX_FILS_EN_CACHE,
  partieValide,
  resumerFil,
  type FilBrut,
  type MessageBrut
} from './fils'
import { analyserMessage } from './mime'

const entetes = (de: string, objet: string, type = 'multipart/alternative'): MessageBrut['payload'] => ({
  mimeType: type,
  headers: [
    { name: 'From', value: de },
    { name: 'Subject', value: objet },
    { name: 'Date', value: 'Thu, 10 Dec 2026 08:00:00 +0100' }
  ]
})

const FIL: FilBrut = {
  id: '18c0ffee0001',
  historyId: '4242',
  messages: [
    { id: '18c0ffee0003', labelIds: ['INBOX', 'UNREAD'], snippet: 'C&#39;est not&eacute; &amp; rendu', internalDate: '1797000300000', payload: entetes('Mme Martin <martin@lycee.example>', 'Re: DS n°3', 'multipart/mixed') },
    { id: '18c0ffee0001', labelIds: ['INBOX'], snippet: 'Bonjour', internalDate: '1797000100000', payload: entetes('Mme Martin <martin@lycee.example>', '=?UTF-8?Q?DS_n=C2=B03?=') },
    { id: '18c0ffee0002', labelIds: ['SENT'], snippet: 'Merci', internalDate: '1797000200000', payload: entetes('Louis <louis@lycee.example>', 'Re: DS n°3') }
  ]
}

describe('résumé d’un fil', () => {
  it('objet du premier message, extrait et date du dernier, « moi », non lu, pièce jointe', () => {
    expect(resumerFil(FIL, 'LOUIS@lycee.example')).toEqual({
      id: '18c0ffee0001',
      expediteurs: 'Mme Martin, moi',
      objet: 'DS n°3',
      extrait: 'C\'est noté & rendu',
      date: 1797000300000,
      nonLu: true,
      pieceJointe: true,
      nbMessages: 3,
      version: '4242'
    })
  })

  it('sans objet, sans expéditeur, sans message', () => {
    const r = resumerFil({ id: 'abcdef12', messages: [{ id: 'abcdef12', payload: { headers: [] } }] }, null)
    expect(r.objet).toBe(SANS_OBJET)
    expect(r.expediteurs).toBe('(expéditeur inconnu)')
    expect(r.nonLu).toBe(false)
    expect(resumerFil({ id: 'abcdef12' }, null).nbMessages).toBe(0)
  })

  it('plus de trois expéditeurs : le premier et les deux derniers', () => {
    const messages = ['A', 'B', 'C', 'D'].map((n, i) => ({ id: `abcdef0${i}`, internalDate: String(1000 + i), payload: entetes(`${n} <${n}@x.example>`, 'x') }))
    expect(resumerFil({ id: 'abcdef00', messages }, null).expediteurs).toBe('A … C, D')
  })
})

describe('message lu', () => {
  it('HTML assaini sur fond clair, images distantes comptées, pièces jointes sans identifiants Gmail', () => {
    const m: MessageBrut = {
      id: 'abcdef99',
      labelIds: ['UNREAD'],
      internalDate: '1797000000000',
      payload: {
        mimeType: 'multipart/mixed',
        headers: [
          { name: 'From', value: 'Vie scolaire <vs@lycee.example>' },
          { name: 'To', value: 'Louis <louis@lycee.example>, "Parents, Famille" <p@x.example>' }
        ],
        parts: [{ partId: '1', mimeType: 'application/pdf', filename: 'Bulletin.pdf', body: { size: 9, attachmentId: 'SECRET_ID' } }]
      }
    }
    const { message, imagesDistantes } = construireMessage(
      m,
      analyserMessage(m.payload),
      { html: '<p onclick="x()">Bonjour <img src="https://t.example/p.gif"></p><script>alert(1)</script>', texte: 'Bonjour' },
      {}
    )
    expect(message.html).toBe('<p>Bonjour <img data-cartable-bloquee=""></p>')
    expect(message.fond).toBe('clair')
    expect(message.imagesBloquees).toBe(1)
    expect(imagesDistantes).toEqual(['https://t.example/p.gif'])
    expect(message.a.map((p) => p.nom)).toEqual(['Louis', 'Parents, Famille'])
    expect(message.nonLu).toBe(true)
    expect(message.piecesJointes).toEqual([{ partId: '1', nom: 'Bulletin.pdf', type: 'application/pdf', taille: 9, pdf: true }])
    expect(JSON.stringify(message)).not.toContain('SECRET_ID')
  })

  it('mail texte : fond sombre, liens cliquables, rien d’interprété', () => {
    const m: MessageBrut = { id: 'abcdef98', payload: { mimeType: 'text/plain', headers: [] } }
    const { message } = construireMessage(m, analyserMessage(m.payload), { html: null, texte: '<b>x</b> https://a.example' }, {})
    expect(message.fond).toBe('sombre')
    expect(message.html).toContain('&lt;b&gt;x&lt;/b&gt;')
    expect(message.html).toContain('<a href="https://a.example" target="_blank" rel="noopener noreferrer">')
  })
})

describe('validation et liens', () => {
  it('identifiants reçus du rendu', () => {
    expect(idValide('18c0ffee0001')).toBe(true)
    expect(idValide('../../x')).toBe(false)
    expect(idValide('18c0ffee0001?format=raw')).toBe(false)
    expect(dossierValide('INBOX')).toBe(true)
    expect(dossierValide('Label_123')).toBe(true)
    expect(dossierValide('Label/../x')).toBe(false)
    expect(partieValide('0.1.2')).toBe(true)
    expect(partieValide('1;x')).toBe(false)
    expect(partieValide('')).toBe(false)
  })

  it('lien Gmail web', () => {
    expect(lienGmail('18c0ffee0001')).toBe('https://mail.google.com/mail/u/0/#all/18c0ffee0001')
    expect(lienGmail(null)).toBe('https://mail.google.com/mail/u/0/#inbox')
  })
})

describe('cache local', () => {
  const resume = resumerFil(FIL, null)

  it('aller-retour JSON, entrées invalides écartées', () => {
    const c = cacheVide('louis@lycee.example')
    c.majA = 123
    c.historyId = '99'
    c.boiteNonLus = 4
    c.libelles = [{ id: 'Label_1', name: 'Prof', type: 'user', threadsUnread: 1 }]
    c.listes.INBOX = { dossierId: 'INBOX', fils: [resume], suivante: true, majA: 5, pageSuivante: 'jeton' }
    const relu = lireCache(JSON.stringify(c))
    expect(relu).toEqual(c)
    const abime = JSON.parse(JSON.stringify(c))
    abime.listes.INBOX.fils.push({ id: '../x' }, null)
    abime.fils = [{ id: 'zz' }]
    expect(lireCache(JSON.stringify(abime))?.listes.INBOX.fils).toEqual([resume])
    expect(lireCache(JSON.stringify(abime))?.fils).toEqual([])
  })

  it('cache illisible ou d’une autre version : ignoré', () => {
    expect(lireCache('{pas du json')).toBeNull()
    expect(lireCache(JSON.stringify({ ...cacheVide(null), version: 1 }))).toBeNull()
    expect(lireCache('[]')).toBeNull()
  })

  it('fils lus gardés (limite), marquer lu reporté partout', () => {
    const c = cacheVide(null)
    c.listes.INBOX = { dossierId: 'INBOX', fils: [{ ...resume }], suivante: false, majA: 1, pageSuivante: null }
    for (let i = 0; i < MAX_FILS_EN_CACHE + 3; i++) {
      memoriserFil(c, { id: `abcdef${String(i).padStart(2, '0')}`, objet: 'x', messages: [] })
    }
    expect(c.fils).toHaveLength(MAX_FILS_EN_CACHE)
    expect(c.fils.at(-1)?.id).toBe(`abcdef${MAX_FILS_EN_CACHE + 2}`)
    marquerDansListes(c, resume.id, false)
    expect(c.listes.INBOX.fils[0].nonLu).toBe(false)
  })
})
