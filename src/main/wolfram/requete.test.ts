import { describe, expect, it } from 'vitest'
import {
  QUESTION_MAX,
  classerErreurReseau,
  classerStatut,
  construireUrl,
  imageAutorisee,
  lienPage,
  lireReponse,
  masquerUrl,
  messageLecture,
  typeImage,
  validerCle,
  validerQuestion
} from './requete'
import { REPONSE_CLE_INVALIDE, REPONSE_DERIVEE, REPONSE_RIEN, REPONSE_RIEN_SANS_PROPOSITION } from './exemples'

const CLE = 'ABCD12-EFGH34IJKL'

describe('URL de l’API', () => {
  it('Full Results v2 en JSON, texte et images, question encodée', () => {
    const u = new URL(construireUrl(CLE, 'derivative of x^2 ln(x) & co'))
    expect(u.origin + u.pathname).toBe('https://api.wolframalpha.com/v2/query')
    expect(u.searchParams.get('appid')).toBe(CLE)
    expect(u.searchParams.get('input')).toBe('derivative of x^2 ln(x) & co')
    expect(u.searchParams.get('output')).toBe('json')
    expect(u.searchParams.get('format')).toBe('plaintext,image')
  })

  it('la forme journalisée ne contient jamais la clé', () => {
    const url = construireUrl(CLE, 'domain of 1/x')
    const masquee = masquerUrl(url)
    expect(masquee).not.toContain(CLE)
    expect(masquee).toContain('appid=•••')
    expect(masquee).toContain('input=domain')
    expect(masquerUrl('https://x.test/?a=1&AppID=secret&b=2')).toBe('https://x.test/?a=1&AppID=•••&b=2')
  })

  it('lien vers la page wolframalpha.com de la question, sans clé', () => {
    expect(lienPage('limit of sin(x)/x as x->0')).toBe('https://www.wolframalpha.com/input?i=limit%20of%20sin(x)%2Fx%20as%20x-%3E0')
    expect(lienPage('  ')).toBe('https://www.wolframalpha.com/')
  })
})

describe('validation', () => {
  it('question : vide, trop longue, espaces ramenés', () => {
    expect(validerQuestion('   ')).toMatchObject({ ok: false })
    expect(validerQuestion(42)).toMatchObject({ ok: false })
    expect(validerQuestion('a'.repeat(QUESTION_MAX + 1))).toMatchObject({ ok: false, erreur: expect.stringContaining('300') })
    expect(validerQuestion('a'.repeat(QUESTION_MAX))).toMatchObject({ ok: true })
    expect(validerQuestion(' x^2 \n\t + 1 ')).toEqual({ ok: true, question: 'x^2 + 1' })
  })

  it('clé : forme d’un AppID, espaces autour retirés', () => {
    expect(validerCle(`  ${CLE} `)).toBe(CLE)
    expect(validerCle('abc')).toBeNull()
    expect(validerCle('ABCD12 EFGH34')).toBeNull()
    expect(validerCle('ABCD12&x=1')).toBeNull()
    expect(validerCle(null)).toBeNull()
  })

  it('images : https et domaines de Wolfram seulement', () => {
    expect(imageAutorisee('https://www6b3.wolframalpha.com/Calculate/MSP/MSP1?s=1')).toBe(true)
    expect(imageAutorisee('https://public6.wolframalpha.com/files/a.gif')).toBe(true)
    expect(imageAutorisee('http://www6b3.wolframalpha.com/a.gif')).toBe(false)
    expect(imageAutorisee('https://wolframalpha.com.piege.test/a.gif')).toBe(false)
    expect(imageAutorisee('https://piegewolframalpha.com/a.gif')).toBe(false)
    expect(imageAutorisee('https://user:pw@www.wolframalpha.com/a.gif')).toBe(false)
    expect(imageAutorisee('data:image/gif;base64,AAAA')).toBe(false)
    expect(typeImage('image/gif')).toBe('image/gif')
    expect(typeImage('image/svg+xml')).toBeNull()
    expect(typeImage(null)).toBeNull()
  })
})

describe('lecture de la réponse JSON', () => {
  it('réponse type : un pod par sous-pod, images hors Wolfram ignorées', () => {
    const l = lireReponse(REPONSE_DERIVEE)
    expect(l.type).toBe('pods')
    if (l.type !== 'pods') return
    // Plot 2 : image d'un autre domaine et aucun texte, rien à montrer.
    expect(l.pods).toHaveLength(3)
    expect(l.pods[1]).toEqual({
      titre: 'Derivative',
      texte: 'd/dx(x^2 log(x)) = x + 2 x log(x)',
      imageUrl: 'https://www6b3.wolframalpha.com/Calculate/MSP/MSP2?MSPStoreType=image/gif&s=1'
    })
    expect(l.pods[2]).toMatchObject({ titre: 'Plots · Plot 1', texte: '' })
    expect(l.pods.some((p) => p.imageUrl?.includes('piege'))).toBe(false)
  })

  it('clé refusée, rien trouvé (avec ou sans proposition), JSON abîmé', () => {
    expect(lireReponse(REPONSE_CLE_INVALIDE)).toEqual({ type: 'cle' })
    expect(lireReponse(REPONSE_RIEN)).toEqual({ type: 'rien', suggestion: 'derivative of x^2' })
    expect(lireReponse(REPONSE_RIEN_SANS_PROPOSITION)).toEqual({ type: 'rien' })
    expect(lireReponse('<html>')).toEqual({ type: 'illisible' })
    expect(lireReponse('{"autre":1}')).toEqual({ type: 'illisible' })
  })

  it('erreurs de quota et autres codes', () => {
    const quota = JSON.stringify({ queryresult: { success: false, error: { code: '1', msg: 'Monthly limit exceeded' } } })
    expect(lireReponse(quota)).toEqual({ type: 'quota' })
    const autre = JSON.stringify({ queryresult: { success: false, error: { code: '1000', msg: 'Internal' } } })
    expect(lireReponse(autre)).toEqual({ type: 'illisible' })
  })

  it('statuts HTTP et erreurs réseau', () => {
    expect(classerStatut(403, 'Error 1: Invalid appid')).toBe('cle')
    expect(classerStatut(403, 'rate limit exceeded')).toBe('quota')
    expect(classerStatut(429, '')).toBe('quota')
    expect(classerStatut(500, '')).toBe('illisible')
    expect(classerErreurReseau(new DOMException('x', 'TimeoutError'))).toBe('delai')
    expect(classerErreurReseau(new TypeError('fetch failed'))).toBe('reseau')
  })

  it('messages clairs, en français', () => {
    expect(messageLecture({ type: 'cle' })).toMatch(/refuse ta clé/)
    expect(messageLecture({ type: 'quota' })).toMatch(/quota/)
    expect(messageLecture({ type: 'rien' })).toMatch(/rien trouvé/)
    expect(messageLecture({ type: 'rien', suggestion: 'x^2' })).toMatch(/Essaie plutôt : « x\^2 »/)
  })
})
