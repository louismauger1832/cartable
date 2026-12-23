import { describe, expect, it } from 'vitest'
import { classerErreur, compteDe, creerClientMaison, ErreurClientED, indexCompteEleve, jourApi, moduleOuvert, type Recuperateur } from './client'
import { COMPTE_ELEVE } from './exemples'

interface Appel {
  url: string
  corps: Record<string, unknown>
  entetes: Record<string, string>
}

/** Faux École Directe : chaque réponse est donnée par `repondre` selon l'adresse appelée. */
function faux(repondre: (a: Appel) => { statut?: number; json?: unknown; entetes?: Record<string, string> }) {
  const appels: Appel[] = []
  const recuperer: Recuperateur = async (url, init) => {
    const brut = String(init.body ?? '')
    const corps = JSON.parse(decodeURIComponent(brut.replace(/^data=/, ''))) as Record<string, unknown>
    const a = { url, corps, entetes: init.headers as Record<string, string> }
    appels.push(a)
    const r = repondre(a)
    return new Response(JSON.stringify(r.json ?? {}), { status: r.statut ?? 200, headers: r.entetes })
  }
  return { appels, recuperer }
}

const COMPTE = { id: 4242, typeCompte: 'E', prenom: 'Camille', nom: 'Exemple', nomEtablissement: 'Lycée Fictif', modules: [{ code: 'NOTES', enable: true }, { code: 'EDT', enable: true }, { code: 'VIE_SCOLAIRE', enable: false }], profile: { classe: { libelle: 'BTS 1' } } }

describe('client École Directe maison', () => {
  it('connexion, puis lecture avec le jeton renouvelé à chaque réponse', async () => {
    let n = 0
    const f = faux((a) => {
      if (a.url.includes('/login.awp')) return { json: { code: 200, token: 'J1', data: { accounts: [{ typeCompte: '1' }, COMPTE] } } }
      n++
      return { json: { code: 200, token: `J${n + 1}`, data: { notes: [], periodes: [] } } }
    })
    const c = creerClientMaison(f.recuperer)
    expect(await c.connexion('eleve', 'mdp', null, 'uuid-1')).toEqual({ nom: 'Camille Exemple', classe: 'BTS 1', etablissement: 'Lycée Fictif' })
    expect(f.appels[0].url).toMatch(/^https:\/\/api\.ecoledirecte\.com\/v3\/login\.awp\?v=/)
    expect(f.appels[0].corps).toMatchObject({ identifiant: 'eleve', motdepasse: 'mdp', uuid: 'uuid-1', isReLogin: false })
    expect('cn' in f.appels[0].corps).toBe(false)
    await c.notes()
    await c.edt(new Date(2026, 11, 21), new Date(2027, 0, 3))
    expect(f.appels[1].url).toContain('/v3/eleves/4242/notes.awp?verbe=get&v=')
    expect(f.appels[1].entetes['X-Token']).toBe('J1')
    expect(f.appels[2].url).toContain('/v3/E/4242/emploidutemps.awp')
    expect(f.appels[2].entetes['X-Token']).toBe('J2')
    expect(f.appels[2].corps).toEqual({ dateDebut: '2026-12-21', dateFin: '2027-01-03', avecTrous: false })
  })

  it('question de sécurité : jeton 2FA, question en base64, réponse encodée, clés rendues', async () => {
    const b64 = (s: string): string => Buffer.from(s, 'utf8').toString('base64')
    const f = faux((a) => {
      if (a.url.includes('/login.awp')) return { json: { code: 250, token: '' }, entetes: { '2fa-token': 'T2FA' } }
      if (a.url.includes('verbe=get')) return { json: { code: 200, data: { question: b64('Quel est votre mois de naissance ?'), propositions: [b64('Mars'), b64('Août')] } } }
      return a.corps.choix === b64('Août') ? { json: { code: 200, data: { cn: 'CN', cv: 'CV' } } } : { json: { code: 505 } }
    })
    const c = creerClientMaison(f.recuperer)
    const e = await c.connexion('eleve', 'mdp', null, 'u').catch((x: unknown) => x)
    expect(e).toMatchObject({ type: 'double_auth', jeton: 'T2FA' })
    expect(await c.question('T2FA')).toEqual({ question: 'Quel est votre mois de naissance ?', propositions: ['Mars', 'Août'] })
    expect(f.appels[1].entetes['2fa-token']).toBe('T2FA')
    expect(await c.repondre('Août', 'T2FA')).toEqual({ cn: 'CN', cv: 'CV' })
    await expect(c.repondre('Mars', 'T2FA')).rejects.toMatchObject({ type: 'reponse' })
  })

  it('refus, compte non élève, session expirée, rubrique fermée, proxy', async () => {
    const c1 = creerClientMaison(faux(() => ({ json: { code: 505 } })).recuperer)
    await expect(c1.connexion('a', 'b', null, 'u')).rejects.toMatchObject({ type: 'identifiants' })
    const c2 = creerClientMaison(faux(() => ({ json: { code: 200, token: 'J', data: { accounts: [{ typeCompte: '1' }] } } })).recuperer)
    await expect(c2.connexion('a', 'b', null, 'u')).rejects.toMatchObject({ type: 'compte' })
    const c3 = creerClientMaison(faux(() => ({ json: { code: 517, message: 'secret' } })).recuperer)
    const refus = await c3.connexion('a', 'b', null, 'u').catch((x: ErreurClientED) => x)
    expect(refus).toMatchObject({ type: 'refus' })
    expect((refus as Error).message).not.toContain('secret')

    const f = faux((a) => (a.url.includes('/login.awp') ? { json: { code: 200, token: 'J', data: { accounts: [COMPTE] } } } : { json: { code: 525 } }))
    const c4 = creerClientMaison(f.recuperer)
    await c4.connexion('a', 'b', { cn: 'CN', cv: 'CV' }, 'u')
    expect(f.appels[0].corps).toMatchObject({ cn: 'CN', cv: 'CV' })
    await expect(c4.vieScolaire()).rejects.toMatchObject({ type: 'module' })
    await expect(c4.notes()).rejects.toMatchObject({ type: 'session' })
    await expect(c4.notes()).rejects.toMatchObject({ type: 'session' })
    expect(f.appels).toHaveLength(2)

    const c5 = creerClientMaison(faux(() => ({ statut: 407 })).recuperer)
    await expect(c5.connexion('a', 'b', null, 'u')).rejects.toMatchObject({ type: 'reseau' })
  })

  it('traduction des erreurs réseau, sans recopier les messages', () => {
    expect(classerErreur(new TypeError('fetch failed')).type).toBe('reseau')
    expect(classerErreur(new Error('net::ERR_PROXY_CONNECTION_FAILED')).type).toBe('reseau')
    const delai = new Error('x')
    delai.name = 'TimeoutError'
    expect(classerErreur(delai).type).toBe('delai')
    expect(classerErreur(new Error('Mot de passe : secret')).message).not.toContain('secret')
    expect(classerErreur('bizarre').type).toBe('illisible')
  })

  it('comptes et rubriques', () => {
    expect(indexCompteEleve([{ typeCompte: '1' }, { typeCompte: 'E' }])).toBe(1)
    expect(indexCompteEleve(null)).toBe(-1)
    expect(compteDe(COMPTE_ELEVE).nom).toBeTruthy()
    expect(moduleOuvert(COMPTE, 'NOTES')).toBe(true)
    expect(moduleOuvert(COMPTE, 'VIE_SCOLAIRE')).toBe(false)
    expect(moduleOuvert(COMPTE, 'CAHIER_DE_TEXTES')).toBe(false)
    expect(moduleOuvert({ id: 1 }, 'NOTES')).toBe(true)
    expect(jourApi(new Date(2027, 0, 4))).toBe('2027-01-04')
  })
})
