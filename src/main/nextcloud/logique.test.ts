import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { exigerMemeOrigine, validerAdresse } from './adresse'
import { dansOuEgal, encoderChemin, encoderSegment, nomLibre, segmentValide, validerNom } from './chemins'
import { etagValide } from './client'
import { Jetons, Registre } from './registre'
import { typeFichier } from './types'
import { NS_DAV, TAILLE_MAX_XML, analyserXml, lireMultistatus } from './xml'

describe('adresse du Nextcloud', () => {
  it('https obligatoire, y compris pour le réseau local', () => {
    for (const a of ['http://cloud.exemple.test', 'http://127.0.0.1:8080', 'http://100.64.1.2', 'ftp://x.test', 'file:///c:/x', 'javascript:alert(1)']) {
      expect(() => validerAdresse(a), a).toThrow()
    }
    expect(validerAdresse('https://cloud.exemple.test/')).toBe('https://cloud.exemple.test')
    expect(validerAdresse('  cloud.exemple.test  ')).toBe('https://cloud.exemple.test')
  })

  it('l’exception des tests ne vaut que pour 127.0.0.1, et le code livré ne la demande jamais', () => {
    expect(validerAdresse('http://127.0.0.1:81/cloud', { httpLocalPourTests: true })).toBe('http://127.0.0.1:81/cloud')
    expect(() => validerAdresse('http://cloud.exemple.test', { httpLocalPourTests: true })).toThrow()
    const livres = readdirSync(__dirname).filter((f) => !/\.test\.ts$|^(?:faux|banc)\.ts$/.test(f))
    expect(livres).toContain('index.ts')
    for (const f of livres) {
      const texte = readFileSync(join(__dirname, f), 'utf-8')
      if (f !== 'adresse.ts') expect(texte, f).not.toContain('httpLocalPourTests')
      expect(texte, f).not.toMatch(/'\.\/(?:faux|banc)'/)
    }
    expect(readFileSync(join(__dirname, 'index.ts'), 'utf-8')).not.toContain('tests:')
  })

  it('un lien copié depuis le navigateur est ramené à l’adresse du Nextcloud', () => {
    expect(validerAdresse('https://c.test/index.php/apps/files/?dir=/Cours')).toBe('https://c.test')
    expect(validerAdresse('https://c.test/nextcloud/apps/files/files/12?dir=/')).toBe('https://c.test/nextcloud')
    expect(() => validerAdresse('https://louis:secret@c.test')).toThrow()
    expect(() => validerAdresse('')).toThrow()
    expect(() => validerAdresse(null)).toThrow()
  })

  it('tout ce que le serveur annonce reste de la même origine', () => {
    expect(exigerMemeOrigine('https://c.test/login/v2/poll', 'https://c.test/cloud')).toBe('https://c.test/login/v2/poll')
    for (const a of ['http://c.test/x', 'https://c.test:8443/x', 'https://c.test.mechant.test/', 'https://u:p@c.test/', '/relatif', null, 3]) {
      expect(() => exigerMemeOrigine(a, 'https://c.test'), String(a)).toThrow()
    }
  })
})

describe('chemins', () => {
  it('segments encodés un par un, sans échappée possible', () => {
    expect(encoderChemin(['Été 2026', '100 % #1?.pdf', "l'a(b)!*"])).toBe('%C3%89t%C3%A9%202026/100%20%25%20%231%3F.pdf/l%27a%28b%29%21%2A')
    for (const s of ['', '.', '..', 'a/b', 'a\u0000b']) {
      expect(segmentValide(s), s).toBe(false)
      expect(() => encoderSegment(s)).toThrow()
    }
    expect(() => encoderSegment('\ud800')).toThrow()
  })

  it('noms saisis', () => {
    expect(validerNom('  Cours  ')).toBe('Cours')
    expect(validerNom('e\u0301')).toBe('é')
    for (const s of ['', '   ', '..', 'a/b', 'a\\b', 'a\nb', 'é'.repeat(126), 12]) expect(() => validerNom(s), String(s)).toThrow()
  })

  it('nom libre', () => {
    expect(nomLibre('a.pdf', ['a.pdf'])).toBe('a (2).pdf')
    expect(nomLibre('a.pdf', ['a.pdf', 'A (2).PDF'])).toBe('a (3).pdf')
    expect(nomLibre('v1.2', ['v1.2'], true)).toBe('v1.2 (2)')
    expect(nomLibre('.env', ['.env'])).toBe('.env (2)')
  })

  it('dans un dossier : par segment, pas par préfixe de texte', () => {
    expect(dansOuEgal(['Cours2'], ['Cours'])).toBe(false)
    expect(dansOuEgal(['Cours', 'a'], ['Cours'])).toBe(true)
    expect(dansOuEgal(['Cours'], ['Cours'])).toBe(true)
  })
})

describe('XML WebDAV', () => {
  it('espaces de noms, CDATA, références, commentaires', () => {
    const n = analyserXml('<?xml version="1.0"?><!-- x --><a xmlns="DAV:" xmlns:o="urn:o"><o:b q=">">1 &lt; 2 &#233;&#x1F392;</o:b><c><![CDATA[<&>]]></c><d/></a>')
    expect(n).toMatchObject({ ns: 'DAV:', nom: 'a' })
    expect(n.enfants.map((e) => [e.ns, e.nom, e.texte])).toEqual([['urn:o', 'b', '1 < 2 é🎒'], [NS_DAV, 'c', '<&>'], [NS_DAV, 'd', '']])
  })

  it('DTD, entités, documents tordus ou trop profonds : refusés', () => {
    const refuses = [
      '<!DOCTYPE a [<!ENTITY x SYSTEM "file:///c:/windows/win.ini">]><a>&x;</a>',
      '<!DOCTYPE a [<!ENTITY a "aaaa"><!ENTITY b "&a;&a;">]><a>&b;</a>',
      '<a>&inconnue;</a>', '<a>&#0;</a>', '<a>&#xD800;</a>', '<a>& </a>', '<a><b></a></b>', '<a>', '<a/><b/>', '', 'texte', '<x:a/>', '<a b=c/>', '<a b="',
      '<a>'.repeat(70) + '</a>'.repeat(70)
    ]
    for (const x of refuses) expect(() => analyserXml(x), x.slice(0, 40)).toThrow('XML refusé')
    expect(() => analyserXml(' '.repeat(TAILLE_MAX_XML + 1))).toThrow('trop gros')
  })

  it('temps linéaire sur un texte hostile', () => {
    const debut = performance.now()
    expect(() => analyserXml(`<a>${'&'.repeat(2_000_000)}`)).toThrow()
    expect(() => analyserXml(`<a ${' '.repeat(2_000_000)}`)).toThrow()
    analyserXml(`<a>${'<b/>'.repeat(300_000)}</a>`)
    expect(performance.now() - debut).toBeLessThan(4000)
  })

  it('seules les propriétés trouvées (statut 200) sont gardées', () => {
    const [r] = lireMultistatus(
      '<d:multistatus xmlns:d="DAV:"><d:response><d:href>/x</d:href><d:propstat><d:prop><d:getetag>"1"</d:getetag></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat>' +
        '<d:propstat><d:prop><d:getcontentlength>9</d:getcontentlength></d:prop><d:status>HTTP/1.1 404 Not Found</d:status></d:propstat></d:response></d:multistatus>'
    )
    expect(r.proprietes.map((p) => p.nom)).toEqual(['getetag'])
    expect(() => lireMultistatus('<html xmlns="DAV:"/>')).toThrow()
  })

  it('une version piégée n’entre jamais dans un en-tête', () => {
    expect(etagValide('"abc-12"')).toBe('"abc-12"')
    for (const e of ['abc', '"a"b"', '"a\r\nX: y"', '', undefined, '*', 'W/"a"']) expect(etagValide(e), String(e)).toBeNull()
  })
})

describe('liste blanche et jetons', () => {
  const infos = (etag: string, chemin = ['a']): never => ({ chemin, nom: 'a', dossier: false, etag, taille: 1, modifie: null, mime: '', fileId: '1', permissions: null }) as never

  it('un identifiant garde la version vue par Louis', () => {
    const r = new Registre()
    const un = r.noter(infos('"1"'))
    const deux = r.noter(infos('"2"'))
    expect(un).not.toBe(deux)
    expect(r.noter(infos('"1"'))).toBe(un)
    expect(r.trouver(un)?.etag).toBe('"1"')
    expect(r.trouver('a')).toBeNull()
    expect(r.trouver({})).toBeNull()
    r.oublier(['a'])
    expect(r.trouver(un) ?? r.trouver(deux)).toBeNull()
  })

  it('mémoire bornée : les plus anciens partent', () => {
    const r = new Registre(2)
    const ids = ['x', 'y', 'z'].map((n) => r.noter(infos('"1"', [n])))
    expect(ids.map((i) => r.trouver(i) !== null)).toEqual([false, true, true])
  })

  it('jeton : une seule fois, et cinq minutes au plus', () => {
    let t = 0
    const j = new Jetons<string>(() => t)
    const a = j.creer('a')
    expect(j.prendre(a)).toBe('a')
    expect(j.prendre(a)).toBeNull()
    const b = j.creer('b')
    t = 5 * 60_000
    expect(j.prendre(b)).toBeNull()
    expect(j.prendre(undefined)).toBeNull()
  })
})

it('type d’un fichier : annoncé, sinon par extension', () => {
  expect(typeFichier({ nom: 'x', dossier: false, mime: 'application/pdf' })).toBe('pdf')
  expect(typeFichier({ nom: 'X.PDF', dossier: false, mime: 'application/octet-stream' })).toBe('pdf')
  expect(typeFichier({ nom: 'a.constructor', dossier: false, mime: '' })).toBe('autre')
  expect(typeFichier({ nom: 'a.pdf', dossier: true, mime: '' })).toBe('dossier')
})
