import { describe, expect, it } from 'vitest'
import {
  agentUtilisateurChrome,
  analyserLienPdf,
  commenceParPdf,
  compteDuLien,
  deballerRedirection,
  deciderLien,
  decoderSur,
  domaineAutorise,
  estPageConnexionGoogle,
  estRefusConnexion,
  idFichierDrive,
  navigationSsoPermise,
  messageErreurReseau,
  nettoyerNomFichier,
  nomDepuisContentDisposition,
  nomDepuisUrl,
  ouvrableDehors,
  secChUaChrome,
  urlTelechargementDrive
} from './liens'

const ID = '1AbCdEfGhIjKlMnOpQrStUvWxYz_-0123'

describe('domaineAutorise', () => {
  it('accepte les domaines Google du contrat', () => {
    for (const u of [
      'https://accounts.google.com/v3/signin/identifier',
      'https://classroom.google.com/u/0/h',
      'https://mail.google.com/mail/u/0/#inbox',
      `https://drive.google.com/file/d/${ID}/view`,
      'https://docs.google.com/document/d/abc/edit',
      'https://lh3.googleusercontent.com/a/photo',
      'https://ssl.gstatic.com/x.png',
      'https://accounts.youtube.com/accounts/SetSID',
      'https://accounts.google.fr/accounts/SetSID',
      'https://www.google.com/url?q=https://exemple.fr'
    ]) {
      expect(domaineAutorise(u), u).toBe(true)
    }
  })
  it('refuse le reste', () => {
    for (const u of [
      'http://classroom.google.com/', // pas https
      'https://exemple.fr/',
      'https://classroom.google.com.exemple.fr/',
      'https://googleusercontent.com/', // suffixe sans sous-domaine
      'https://evilgstatic.com/',
      'https://meet.google.com/abc-defg-hij',
      'https://user:mdp@mail.google.com/',
      'file:///C:/Windows/win.ini',
      'javascript:alert(1)',
      'pas une adresse'
    ]) {
      expect(domaineAutorise(u), u).toBe(false)
    }
  })
  it('connexion SSO : tolérée seulement depuis la page de connexion Google', () => {
    expect(estPageConnexionGoogle('https://accounts.google.com/v3/signin/identifier')).toBe(true)
    expect(estPageConnexionGoogle('https://classroom.google.com/')).toBe(false)
    expect(navigationSsoPermise('https://accounts.google.com/v3/signin/x', 'https://ent.exemple.fr/sso', false)).toBe(true)
    expect(navigationSsoPermise('https://classroom.google.com/', 'https://ent.exemple.fr/sso', false)).toBe(false)
    expect(navigationSsoPermise('https://ent.exemple.fr/sso', 'https://login.exemple.fr/', true)).toBe(true)
    expect(navigationSsoPermise('https://accounts.google.com/', 'http://ent.exemple.fr/', false)).toBe(false)
  })
  it('ouvrableDehors : http(s) seulement', () => {
    expect(ouvrableDehors('https://exemple.fr')).toBe(true)
    expect(ouvrableDehors('http://exemple.fr')).toBe(true)
    expect(ouvrableDehors('file:///C:/x')).toBe(false)
    expect(ouvrableDehors('ms-settings:')).toBe(false)
  })
})

describe('liens Drive', () => {
  it('reconnaît les formes de liens fichier', () => {
    expect(idFichierDrive(`https://drive.google.com/file/d/${ID}/view?usp=drive_web&authuser=0`)).toBe(ID)
    expect(idFichierDrive(`https://drive.google.com/file/u/1/d/${ID}/preview`)).toBe(ID)
    expect(idFichierDrive(`https://docs.google.com/file/d/${ID}/edit`)).toBe(ID)
    expect(idFichierDrive(`https://drive.google.com/open?id=${ID}`)).toBe(ID)
    expect(idFichierDrive(`https://drive.google.com/uc?id=${ID}&export=download`)).toBe(ID)
    expect(idFichierDrive(`https://drive.google.com/u/0/uc?id=${ID}`)).toBe(ID)
    expect(idFichierDrive(`https://drive.usercontent.google.com/download?id=${ID}&export=download`)).toBe(ID)
  })
  it('ignore les documents Google natifs, dossiers et autres domaines', () => {
    expect(idFichierDrive(`https://docs.google.com/document/d/${ID}/edit`)).toBeNull()
    expect(idFichierDrive(`https://docs.google.com/presentation/d/${ID}/edit`)).toBeNull()
    expect(idFichierDrive(`https://drive.google.com/drive/folders/${ID}`)).toBeNull()
    expect(idFichierDrive(`https://exemple.fr/file/d/${ID}/view`)).toBeNull()
    expect(idFichierDrive('https://drive.google.com/file/d/court/view')).toBeNull()
  })
  it('lit le compte visé', () => {
    expect(compteDuLien(`https://drive.google.com/file/d/${ID}/view?authuser=1`)).toBe(1)
    expect(compteDuLien(`https://drive.google.com/file/u/2/d/${ID}/view`)).toBe(2)
    expect(compteDuLien(`https://drive.google.com/file/d/${ID}/view`)).toBeNull()
  })
  it('construit l’adresse de téléchargement', () => {
    expect(urlTelechargementDrive(ID)).toBe(`https://drive.google.com/uc?export=download&id=${ID}`)
    expect(urlTelechargementDrive(ID, 1)).toBe(`https://drive.google.com/uc?export=download&id=${ID}&authuser=1`)
  })
})

describe('analyserLienPdf', () => {
  it('lien Drive (y compris derrière le redirecteur Google)', () => {
    expect(analyserLienPdf(`https://drive.google.com/file/d/${ID}/view?authuser=0`)).toEqual({
      type: 'drive',
      id: ID,
      telechargement: `https://drive.google.com/uc?export=download&id=${ID}&authuser=0`
    })
    const redirige = `https://www.google.com/url?q=${encodeURIComponent(`https://drive.google.com/file/d/${ID}/view`)}&sa=D`
    expect(analyserLienPdf(redirige)).toMatchObject({ type: 'drive', id: ID })
  })
  it('lien direct en .pdf', () => {
    expect(analyserLienPdf('https://exemple.fr/cours/Chapitre%201.PDF?v=2')).toEqual({
      type: 'direct',
      telechargement: 'https://exemple.fr/cours/Chapitre%201.PDF?v=2'
    })
  })
  it('rien pour le reste', () => {
    expect(analyserLienPdf('https://classroom.google.com/u/0/c/123')).toBeNull()
    expect(analyserLienPdf('http://exemple.fr/a.pdf')).toBeNull()
    expect(analyserLienPdf('https://exemple.fr/pdf')).toBeNull()
  })
  it('deballerRedirection', () => {
    expect(deballerRedirection('https://www.google.com/url?q=https%3A%2F%2Fexemple.fr%2Fa&sa=D')).toBe('https://exemple.fr/a')
    expect(deballerRedirection('https://www.google.com/url?q=javascript:alert(1)')).toBe('https://www.google.com/url?q=javascript:alert(1)')
    expect(deballerRedirection('https://classroom.google.com/')).toBe('https://classroom.google.com/')
  })
})

describe('refus de connexion', () => {
  it('reconnaît la page de refus', () => {
    expect(estRefusConnexion('https://accounts.google.com/v3/signin/rejected?continue=x')).toBe(true)
    expect(estRefusConnexion('https://accounts.google.com/signin/v2/deniedsigninrejected?flowName=x')).toBe(true)
    expect(estRefusConnexion('https://accounts.google.com/signin/oauth/error?authError=disallowed_useragent')).toBe(true)
  })
  it('ne confond pas la connexion normale', () => {
    expect(estRefusConnexion('https://accounts.google.com/v3/signin/identifier?continue=x')).toBe(false)
    expect(estRefusConnexion('https://exemple.fr/signin/rejected')).toBe(false)
  })
})

describe('agent utilisateur', () => {
  it('format Chrome réduit, sans Electron', () => {
    const ua = agentUtilisateurChrome('140.0.7339.80')
    expect(ua).toBe('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36')
    expect(ua).not.toMatch(/Electron|Cartable/)
  })
  it('Sec-CH-UA cite Google Chrome', () => {
    expect(secChUaChrome('141.0.1.2')).toContain('"Google Chrome";v="141"')
  })
})

describe('noms de fichiers', () => {
  it('Content-Disposition', () => {
    expect(nomDepuisContentDisposition('attachment; filename="Cours 3.pdf"')).toBe('Cours 3.pdf')
    expect(nomDepuisContentDisposition("attachment; filename=\"a.pdf\"; filename*=UTF-8''%C3%89nonc%C3%A9.pdf")).toBe('Énoncé.pdf')
    expect(nomDepuisContentDisposition('inline; filename=plan.pdf')).toBe('plan.pdf')
    expect(nomDepuisContentDisposition('inline')).toBeNull()
    expect(nomDepuisContentDisposition(null)).toBeNull()
  })
  it('nettoyage (pas de dossier ni de caractère interdit)', () => {
    expect(nettoyerNomFichier('..\\..\\Windows\\a:b?.pdf')).toBe('a_b_.pdf')
    expect(nettoyerNomFichier('...')).toBeNull()
  })
  it('nom de fichier : noms réservés de Windows, fin de nom, longueur', () => {
    for (const n of ['CON', 'con', 'nul.txt', 'NUL.tar.gz', 'COM1.pdf', 'com9', 'LPT1.docx', 'lpt9.txt', 'Aux.PNG', 'prn', 'CON .txt']) {
      expect(nettoyerNomFichier(n), n).toBe(`_${n}`)
    }
    for (const n of ['CONSOLE.txt', 'nulle.pdf', 'COM10.txt', 'au.x', 'icon.png']) expect(nettoyerNomFichier(n), n).toBe(n)
    expect(nettoyerNomFichier('a.')).toBe('a')
    expect(nettoyerNomFichier('rapport final .pdf. . ')).toBe('rapport final .pdf')
    expect(nettoyerNomFichier('nul.')).toBe('_nul')
    expect(nettoyerNomFichier('...  ')).toBeNull()
    const long = nettoyerNomFichier(`${'é'.repeat(200)}.pdf`) as string
    expect([long.length, long.endsWith('é.pdf')]).toEqual([120, true])
    expect(nettoyerNomFichier('x'.repeat(300))).toBe('x'.repeat(120))
    expect(nettoyerNomFichier(`${'a'.repeat(118)} .pdf`)).toBe(`${'a'.repeat(116)}.pdf`)
  })
  it('nom depuis l’adresse', () => {
    expect(nomDepuisUrl('https://exemple.fr/x/Chapitre%202.pdf')).toBe('Chapitre 2.pdf')
    expect(nomDepuisUrl('https://exemple.fr/')).toBeNull()
  })
  it('signature PDF', () => {
    expect(commenceParPdf(new TextEncoder().encode('%PDF-1.7 ...'))).toBe(true)
    expect(commenceParPdf(new TextEncoder().encode('<html>'))).toBe(false)
    expect(commenceParPdf(new TextEncoder().encode('\r\n%PDF-1.4'))).toBe(true)
    expect(commenceParPdf(new Uint8Array(0))).toBe(false)
  })
  it('messages d’erreur réseau', () => {
    expect(messageErreurReseau(-106, 'ERR_INTERNET_DISCONNECTED')).toBe('Pas de connexion Internet.')
    expect(messageErreurReseau(-999, 'ERR_X')).toBe('Chargement impossible (ERR_X).')
  })
})

// ------------------------------------------------------------------------------------------------ Corrections v2
describe('v2 – correction 1 : liens mal encodés (aucune exception, échec fermé)', () => {
  const ctx = { nonPdf: new Set<string>(), urlActuelle: 'https://mail.google.com/mail/u/0/#inbox', enSso: false, nouvelleFenetre: false }
  const pieges = [
    'https://evil.io/%ZZ',
    'https://evil.io/a%E0%A4.html',
    'https://evil.io/%',
    'https://evil.io/%E0%A4%A.pdf',
    'https://www.google.com/url?q=https://site-pirate/%ZZ',
    'https://www.google.com/url?q=https%3A%2F%2Fsite-pirate%2F%25ZZ&sa=D',
    'https://www.google.com/url?q=https://site-pirate/a%E0%A4.html',
    'https://drive.google.com/file/d/%ZZ/view',
    'https://evil.io/%ZZ/x.pdf%',
    'https://mail.google.com./',
    'https://evil.io#@mail.google.com',
    'https://evil.io%2f@mail.google.com',
    'https://x.googleusercontent.com.evil.io/',
    '%ZZ',
    '',
    'javascript:alert(1)//%ZZ'
  ]
  it('analyserLienPdf, nomDepuisUrl, deballerRedirection, domaineAutorise ne lèvent jamais', () => {
    for (const u of pieges) {
      expect(() => analyserLienPdf(u), u).not.toThrow()
      expect(() => nomDepuisUrl(u), u).not.toThrow()
      expect(() => deballerRedirection(u), u).not.toThrow()
      expect(() => domaineAutorise(u), u).not.toThrow()
      expect(() => deciderLien(u, ctx), u).not.toThrow()
    }
  })
  it('un lien externe mal encodé part au navigateur (ou est bloqué), jamais dans la vue', () => {
    for (const u of pieges) {
      const d = deciderLien(u, ctx)
      if (d.type === 'google') expect(domaineAutorise(d.cible), u).toBe(true)
      expect(d.type === 'sso', u).toBe(false)
    }
    expect(deciderLien('https://evil.io/%ZZ', ctx)).toEqual({ type: 'dehors', cible: 'https://evil.io/%ZZ' })
    expect(deciderLien('https://www.google.com/url?q=https://site-pirate/%ZZ', ctx)).toEqual({
      type: 'dehors',
      cible: 'https://site-pirate/%ZZ'
    })
    expect(deciderLien('https://evil.io#@mail.google.com', ctx).type).toBe('dehors')
    expect(deciderLien('javascript:alert(1)//%ZZ', ctx).type).toBe('bloquer')
  })
  it('décodage protégé : chemin brut testé en cas d’échec', () => {
    expect(decoderSur('a%ZZb')).toBe('a%ZZb')
    expect(decoderSur('%C3%A9')).toBe('é')
    expect(analyserLienPdf('https://evil.io/%ZZ/cours.pdf')).toEqual({ type: 'direct', telechargement: 'https://evil.io/%ZZ/cours.pdf' })
    expect(analyserLienPdf('https://evil.io/a%E0%A4.html')).toBeNull()
    expect(nomDepuisUrl('https://exemple.fr/x/Le%ZZ.pdf')).toBe('Le%ZZ.pdf')
  })
  it('décisions normales', () => {
    expect(deciderLien(`https://drive.google.com/file/d/${ID}/view`, ctx)).toMatchObject({ type: 'pdf' })
    const dejaVu = { ...ctx, nonPdf: new Set([`drive:${ID}`]) }
    expect(deciderLien(`https://drive.google.com/file/d/${ID}/view`, dejaVu)).toEqual({
      type: 'google',
      cible: `https://drive.google.com/file/d/${ID}/view`
    })
    expect(deciderLien('https://classroom.google.com/u/0/c/1', ctx)).toEqual({ type: 'google', cible: 'https://classroom.google.com/u/0/c/1' })
    const connexion = { ...ctx, urlActuelle: 'https://accounts.google.com/v3/signin/identifier' }
    expect(deciderLien('https://ent.exemple.fr/sso', connexion)).toEqual({ type: 'sso' })
    expect(deciderLien('https://ent.exemple.fr/sso', { ...connexion, nouvelleFenetre: true }).type).toBe('dehors')
  })
})

describe('v2 – correction 2 : accounts.google.<pays> à 2 lettres seulement', () => {
  it('accepte les domaines de pays', () => {
    for (const h of ['accounts.google.fr', 'accounts.google.de', 'accounts.google.co.uk', 'accounts.google.com.br']) {
      expect(domaineAutorise(`https://${h}/accounts/SetSID`), h).toBe(true)
      expect(estPageConnexionGoogle(`https://${h}/`), h).toBe(true)
    }
  })
  it('refuse les domaines génériques de 3 lettres et plus', () => {
    for (const h of ['accounts.google.top', 'accounts.google.xyz', 'accounts.google.biz', 'accounts.google.app', 'accounts.google.co.xyz', 'accounts.google.com.top']) {
      expect(domaineAutorise(`https://${h}/`), h).toBe(false)
      expect(estPageConnexionGoogle(`https://${h}/`), h).toBe(false)
      expect(estRefusConnexion(`https://${h}/v3/signin/rejected`), h).toBe(false)
      expect(navigationSsoPermise(`https://${h}/`, 'https://ent.exemple.fr/', false), h).toBe(false)
    }
  })
})
