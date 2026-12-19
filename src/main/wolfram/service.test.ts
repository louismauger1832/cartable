import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { EtatWolfram } from '../../shared/wolfram'
import { CODES, estCodeCartable } from '../../shared/codes'
import { REPONSE_CLE_INVALIDE, REPONSE_DERIVEE, REPONSE_DEUX_PLUS_DEUX, REPONSE_RIEN } from './exemples'
import { MESSAGES } from './requete'
import { ServiceWolfram, type Recuperateur } from './service'

const CLE = 'ABCD12-EFGH34IJKL'
const GIF = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 1, 0, 1, 0])

let dossier: string
let journal: string[]
let etats: EtatWolfram[]
let reseau: ReturnType<typeof vi.fn<Recuperateur>>
let maintenant: Date

function service(delaiMs?: number): ServiceWolfram {
  return new ServiceWolfram({
    dossier,
    recuperer: reseau,
    journal: { info: (m) => journal.push(m), warn: (m) => journal.push(m) },
    surEtat: (e) => etats.push(e),
    maintenant: () => maintenant,
    delaiMs
  })
}

const json = (corps: string, statut = 200): Response => new Response(corps, { status: statut, headers: { 'content-type': 'application/json' } })
const image = (octets: Uint8Array, type = 'image/gif'): Response => new Response(octets, { headers: { 'content-type': type } })

/** Faux Wolfram : l'API répond `corps`, chaque image répond un petit GIF. */
function wolfram(corps: string, statut = 200): void {
  reseau.mockImplementation(async (url) => (url.startsWith('https://api.wolframalpha.com/') ? json(corps, statut) : image(GIF)))
}

beforeEach(() => {
  dossier = mkdtempSync(join(tmpdir(), 'cartable-wolfram-'))
  journal = []
  etats = []
  reseau = vi.fn<Recuperateur>()
  maintenant = new Date(2026, 11, 18, 10)
})
afterEach(() => rmSync(dossier, { recursive: true, force: true }))

describe('clé', () => {
  it('sans clé : état non configuré, aucune requête', async () => {
    const s = service()
    expect(s.etat()).toEqual({ configure: false, chiffrementDisponible: true, requetesCeMois: 0, limiteMois: 2000 })
    expect(await s.demander('2+2')).toEqual({ ok: false, erreur: MESSAGES.sansCle, lien: 'https://www.wolframalpha.com/input?i=2%2B2', code: 'CAR-401' })
    expect((await s.tester()).ok).toBe(false)
    expect(reseau).not.toHaveBeenCalled()
  })

  it('clé mal formée : refusée avec un message lisible, rien d’écrit', () => {
    const s = service()
    expect(() => s.enregistrer('pas une clé')).toThrow(MESSAGES.cleInvalide)
    expect(() => s.enregistrer(42)).toThrow(MESSAGES.cleInvalide)
    expect(existsSync(join(dossier, 'wolfram-cle.chiffre'))).toBe(false)
  })

  it('enregistrée chiffrée, relue par une autre instance, jamais en clair ni dans le journal', () => {
    const etat = service().enregistrer(`  ${CLE} `)
    expect(etat.configure).toBe(true)
    expect(etats.at(-1)?.configure).toBe(true)
    expect(JSON.stringify(etat)).not.toContain(CLE)
    const fichier = readFileSync(join(dossier, 'wolfram-cle.chiffre'))
    expect(fichier.toString('utf-8')).not.toContain(CLE)
    expect(fichier.toString('latin1')).not.toContain(CLE)
    expect(service().etat().configure).toBe(true)
    expect(journal.join('\n')).not.toContain(CLE)
  })

  it('oublier efface le fichier et prévient les fenêtres', () => {
    const s = service()
    s.enregistrer(CLE)
    expect(s.oublier().configure).toBe(false)
    expect(existsSync(join(dossier, 'wolfram-cle.chiffre'))).toBe(false)
    expect(etats.at(-1)?.configure).toBe(false)
    expect(service().etat().configure).toBe(false)
  })

  it('fichier de clé illisible : traité comme absent', () => {
    writeFileSync(join(dossier, 'wolfram-cle.chiffre'), 'abîmé')
    expect(service().etat().configure).toBe(false)
  })
})

describe('demander', () => {
  it('réponse type : pods, images en data: URL, lien, compteur, clé absente du journal', async () => {
    const s = service()
    s.enregistrer(CLE)
    wolfram(REPONSE_DERIVEE)
    const r = await s.demander('derivative of x^2 ln(x)')
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.lien).toBe('https://www.wolframalpha.com/input?i=derivative%20of%20x%5E2%20ln(x)')
    expect(r.pods.map((p) => p.titre)).toEqual(['Input interpretation', 'Derivative', 'Plots · Plot 1'])
    expect(r.pods[1].texte).toBe('d/dx(x^2 log(x)) = x + 2 x log(x)')
    for (const p of r.pods) expect(p.image).toBe(`data:image/gif;base64,${Buffer.from(GIF).toString('base64')}`)

    const urls = reseau.mock.calls.map((c) => c[0])
    expect(urls[0]).toContain(`appid=${CLE}`)
    expect(reseau.mock.calls[0][1]).toMatchObject({ redirect: 'error' })
    // Une requête à l'API, trois images, toutes chez Wolfram ; l'image du domaine piège n'est jamais demandée.
    expect(urls).toHaveLength(4)
    expect(urls.some((u) => u.includes('piege'))).toBe(false)
    expect(urls.slice(1).every((u) => !u.includes(CLE))).toBe(true)

    expect(s.etat().requetesCeMois).toBe(1)
    expect(JSON.parse(readFileSync(join(dossier, 'wolfram-compteur.json'), 'utf-8'))).toEqual({ mois: '2026-12', n: 1 })
    expect(etats.at(-1)?.requetesCeMois).toBe(1)
    expect(journal.join('\n')).not.toContain(CLE)
    expect(journal.join('\n')).toContain('appid=•••')
  })

  it('question vide ou trop longue : refusée sans requête', async () => {
    const s = service()
    s.enregistrer(CLE)
    expect(await s.demander('  ')).toMatchObject({ ok: false, erreur: MESSAGES.questionVide })
    expect(await s.demander('x'.repeat(301))).toMatchObject({ ok: false, erreur: MESSAGES.questionLongue })
    expect(await s.demander({ question: 'x' })).toMatchObject({ ok: false })
    expect(reseau).not.toHaveBeenCalled()
  })

  it('clé refusée (JSON ou HTTP 403), rien trouvé, réponse abîmée', async () => {
    const s = service()
    s.enregistrer(CLE)
    wolfram(REPONSE_CLE_INVALIDE)
    expect(await s.demander('2+2')).toMatchObject({ ok: false, erreur: MESSAGES.cleRefusee })
    wolfram('Error 1: Invalid appid', 403)
    expect(await s.demander('2+2')).toMatchObject({ ok: false, erreur: MESSAGES.cleRefusee })
    wolfram(REPONSE_RIEN)
    expect(await s.demander('derivatve of x^2')).toMatchObject({ ok: false, erreur: expect.stringContaining('derivative of x^2') })
    wolfram('<html>erreur</html>')
    expect(await s.demander('2+2')).toMatchObject({ ok: false, erreur: MESSAGES.illisible })
    wolfram('quota', 429)
    expect(await s.demander('2+2')).toMatchObject({ ok: false, erreur: MESSAGES.quotaWolfram })
  })

  it('réseau coupé et délai dépassé', async () => {
    const s = service(30)
    s.enregistrer(CLE)
    reseau.mockRejectedValueOnce(new TypeError('fetch failed'))
    expect(await s.demander('2+2')).toMatchObject({ ok: false, erreur: MESSAGES.reseau })
    reseau.mockImplementationOnce(
      (_url, init) =>
        new Promise((_ok, ko) => init.signal?.addEventListener('abort', () => ko(init.signal?.reason)))
    )
    expect(await s.demander('2+2')).toMatchObject({ ok: false, erreur: MESSAGES.delai })
  })

  it('une requête à la fois, file limitée', async () => {
    const s = service()
    s.enregistrer(CLE)
    let enCours = 0
    let max = 0
    reseau.mockImplementation(async () => {
      enCours++
      max = Math.max(max, enCours)
      await new Promise((r) => setTimeout(r, 5))
      enCours--
      return json(REPONSE_DEUX_PLUS_DEUX)
    })
    const reponses = await Promise.all(Array.from({ length: 6 }, (_, i) => s.demander(`${i}+${i}`)))
    expect(max).toBe(1)
    expect(reponses.filter((r) => r.ok)).toHaveLength(4)
    expect(reponses.filter((r) => !r.ok && r.erreur === MESSAGES.occupe)).toHaveLength(2)
    expect(s.etat().requetesCeMois).toBe(4)
  })

  it('images : redirections refusées ; trop grosse, SVG ou redirection → pod gardé sans image', async () => {
    const s = service()
    s.enregistrer(CLE)
    let n = 0
    reseau.mockImplementation(async (url, init) => {
      if (url.startsWith('https://api.wolframalpha.com/')) return json(REPONSE_DERIVEE)
      n++
      if (n === 1) return image(new Uint8Array(1024 * 1024 + 1))
      if (n === 2) return image(GIF, 'image/svg+xml')
      // Ce que fait net.fetch avec redirect: 'error' face à une redirection.
      if (init.redirect === 'error') throw new TypeError('fetch failed: redirect mode is set to error')
      return image(GIF)
    })
    const r = await s.demander('derivative of x^2 ln(x)')
    expect(r.ok).toBe(true)
    if (!r.ok) return
    // Toutes les requêtes, images comprises, refusent les redirections.
    expect(reseau.mock.calls.every(([, init]) => init.redirect === 'error')).toBe(true)
    // Les deux pods avec texte restent ; le graphe sans texte ni image disparaît.
    expect(r.pods.map((p) => p.titre)).toEqual(['Input interpretation', 'Derivative'])
    expect(r.pods.every((p) => p.image === undefined)).toBe(true)
  })

  it('image dont l’adresse finale sort de Wolfram (filet de sécurité) : ignorée', async () => {
    const s = service()
    s.enregistrer(CLE)
    reseau.mockImplementation(async (url) => {
      if (url.startsWith('https://api.wolframalpha.com/')) return json(REPONSE_DEUX_PLUS_DEUX.replace('"plaintext":"4"', '"plaintext":"4","img":{"src":"https://www6b3.wolframalpha.com/MSP4"}'))
      const r = image(GIF)
      Object.defineProperty(r, 'url', { value: 'https://ailleurs.test/x.gif' })
      return r
    })
    const r = await s.demander('2+2')
    expect(r.ok && r.pods.find((p) => p.titre === 'Result')).toEqual({ titre: 'Result', texte: '4' })
  })
})

describe('compteur mensuel', () => {
  it('avertissement journalisé à 1 800, refus poli à 2 000 sans requête', async () => {
    writeFileSync(join(dossier, 'wolfram-compteur.json'), JSON.stringify({ mois: '2026-12', n: 1799 }))
    const s = service()
    s.enregistrer(CLE)
    wolfram(REPONSE_DEUX_PLUS_DEUX)
    await s.demander('2+2')
    expect(journal.some((m) => m.includes('1800 requêtes'))).toBe(true)

    writeFileSync(join(dossier, 'wolfram-compteur.json'), JSON.stringify({ mois: '2026-12', n: 2000 }))
    const plein = service()
    reseau.mockClear()
    expect(await plein.demander('2+2')).toMatchObject({ ok: false, erreur: MESSAGES.quotaLocal })
    expect(await plein.tester()).toMatchObject({ ok: false, titre: 'Limite du mois atteinte' })
    expect(reseau).not.toHaveBeenCalled()

    // Nouveau mois : compteur remis à zéro.
    maintenant = new Date(2027, 0, 1, 8)
    expect(plein.etat().requetesCeMois).toBe(0)
    expect((await plein.demander('2+2')).ok).toBe(true)
  })
  it('compteur non enregistrable : avertissement au journal avec un code de la plage Wolfram (CAR-415)', async () => {
    const s = service()
    s.enregistrer(CLE)
    // Un dossier à la place du fichier provisoire : l'écriture du compteur échoue.
    mkdirSync(join(dossier, 'wolfram-compteur.json.tmp'))
    wolfram(REPONSE_DEUX_PLUS_DEUX)
    expect((await s.demander('2+2')).ok).toBe(true)
    expect(journal).toContain('[CAR-415] Wolfram : compteur du mois non enregistré')
    expect(estCodeCartable('CAR-415') && CODES['CAR-415'].titre).toMatch(/Wolfram/)
  })
})

describe('tester', () => {
  it('clé acceptée : résultat de 2 + 2 et requête comptée', async () => {
    const s = service()
    s.enregistrer(CLE)
    wolfram(REPONSE_DEUX_PLUS_DEUX)
    expect(await s.tester()).toEqual({ ok: true, titre: 'Clé acceptée : Wolfram|Alpha répond', detail: '2 + 2 = 4. Requête comptée : 1 sur 2000 ce mois-ci.', code: 'CAR-414' })
  })

  it('clé refusée', async () => {
    const s = service()
    s.enregistrer(CLE)
    wolfram(REPONSE_CLE_INVALIDE)
    expect(await s.tester()).toEqual({ ok: false, titre: 'Clé refusée', detail: MESSAGES.cleRefusee, code: 'CAR-408' })
  })
})
