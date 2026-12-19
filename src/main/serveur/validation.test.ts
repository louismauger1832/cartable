import { describe, expect, it } from 'vitest'
import { analyserCorps, validerReponse } from './validation'
import { reponseAlerte, reponseOk, reponseSondesEnEchec } from './contrat.exemple'

function accepte(brut: unknown): Extract<ReturnType<typeof validerReponse>, { ok: true }> {
  const v = validerReponse(brut)
  if (!v.ok) throw new Error(`réponse refusée à tort : ${v.raison}`)
  return v
}

function invalide(brut: unknown): string {
  const v = validerReponse(brut)
  if (v.ok) throw new Error('réponse acceptée à tort')
  return v.raison
}

describe('validerReponse', () => {
  it('accepte la réponse « ok » du contrat', () => {
    const v = validerReponse(reponseOk())
    expect(v.ok).toBe(true)
    if (!v.ok) return
    expect(v.donnees.etat).toBe('ok')
    expect(v.donnees.batterie?.maintien?.bas).toBe(60)
    expect(v.donnees.sites?.[1].pastille).toBe('modif')
    expect(v.donnees.systeme?.uptime_s).toBe(114679)
  })

  it('accepte la réponse « alerte » et garde les problèmes', () => {
    const v = validerReponse(reponseAlerte())
    expect(v.ok && v.donnees.problemes).toEqual(['nginx arrêté', 'Batterie à 18 % sur batterie'])
  })

  it('tolère null partout où une sonde peut échouer', () => {
    expect(validerReponse(reponseSondesEnEchec()).ok).toBe(true)
    const r = reponseOk()
    r.batterie = { pourcent: null, secteur: null, etat: null, energie_wh: null, energie_pleine_wh: null, puissance_w: null, maintien: null }
    r.systeme = { cpu: null, ram: null, disque: null, uptime_s: null, temperature_c: null, conso_w: null }
    r.services = [{ nom: 'x', actif: false, etat_brut: null }]
    expect(validerReponse(r).ok).toBe(true)
  })

  it('ignore les champs inconnus', () => {
    const r = reponseOk()
    r.nouveau = { a: 1 }
    ;(r.systeme as Record<string, unknown>).charge_1m = 0.4
    expect(validerReponse(r).ok).toBe(true)
  })

  it('refuse une version différente de 1', () => {
    expect(invalide({ ...reponseOk(), version: 2 })).toMatch(/version/)
  })

  it('refuse un état hors contrat', () => {
    expect(invalide({ ...reponseOk(), etat: 'panne' })).toMatch(/etat/)
    expect(invalide({ ...reponseOk(), etat: null })).toMatch(/etat/)
  })

  it('accepte un horodatage en Z ou avec décalage (+00:00, +01:00)', () => {
    for (const h of ['2026-12-10T22:03:00Z', '2026-12-10T22:03:00.5Z', '2026-12-10T22:03:00+00:00', '2026-12-10T23:03:00.123456+01:00', '2026-12-10T17:03:00-05:00']) {
      const v = validerReponse({ ...reponseOk(), horodatage: h })
      expect(v.ok, h).toBe(true)
    }
  })

  it('refuse un horodatage sans fuseau ou illisible', () => {
    expect(invalide({ ...reponseOk(), horodatage: '2026-12-10T22:03:00' })).toMatch(/horodatage/)
    expect(invalide({ ...reponseOk(), horodatage: '2026-12-10 22:03:00Z' })).toMatch(/horodatage/)
    expect(invalide({ ...reponseOk(), horodatage: '2026-13-45T99:03:00Z' })).toMatch(/horodatage/)
    expect(invalide({ ...reponseOk(), horodatage: 'hier' })).toMatch(/horodatage/)
    expect(invalide({ ...reponseOk(), horodatage: 1765404180 })).toMatch(/horodatage/)
  })

  it('champ vital manquant : réponse refusée (version, horodatage, état)', () => {
    for (const cle of ['version', 'horodatage', 'etat']) {
      const r = reponseOk()
      delete r[cle]
      expect(invalide(r), cle).toMatch(new RegExp(`${cle} : champ manquant`))
    }
  })

  it('section ou sonde manquante : null + avertissement, le reste est gardé (J5c)', () => {
    const r = reponseOk()
    delete r.systeme
    delete (r.batterie as Record<string, unknown>).puissance_w
    const v = accepte(r)
    expect(v.donnees.systeme).toBeNull()
    expect(v.donnees.batterie?.puissance_w).toBeNull()
    expect(v.donnees.batterie?.pourcent).toBe(87)
    expect(v.ignores).toEqual(['systeme : champ manquant, section ignorée'])
    expect(v.corrections).toEqual(['batterie.puissance_w'])
  })

  it('pastille null (cas du 19/12, sites[4]) : site gardé, pastille « inconnue », avertissement (J5c)', () => {
    const r = reponseOk()
    const sites = r.sites as Array<Record<string, unknown>>
    sites.push(
      { id: 'a', nom: 'A', url: 'https://a.exemple.invalid', code: 200, ms: 10, ok: true, pastille: 'normal' },
      { id: 'b', nom: 'B', url: 'https://b.exemple.invalid', code: 200, ms: 10, ok: true, pastille: 'normal' },
      { id: 'c', nom: 'C', url: 'https://c.exemple.invalid', code: 200, ms: 10, ok: true, pastille: null }
    )
    const v = accepte(r)
    expect(v.donnees.sites).toHaveLength(5)
    expect(v.donnees.sites?.[4]).toMatchObject({ id: 'c', ok: true, pastille: 'inconnue' })
    expect(v.ignores).toEqual(['sites[4].pastille : texte attendu (null), rendue inconnue'])
  })

  it('site incomplet ou invalide : ignoré seul, les autres gardés (J5c)', () => {
    const r = reponseOk()
    const sites = r.sites as Array<unknown>
    sites.push('site', { nom: 'Sans id', ok: true, pastille: 'normal' }, { id: 'devis', nom: 'Doublon', url: '', code: 200, ms: 1, ok: true, pastille: 'normal' })
    ;(sites[1] as Record<string, unknown>).ok = 'oui'
    delete (sites[1] as Record<string, unknown>).url
    const v = accepte(r)
    expect(v.donnees.sites?.map((x) => x.id)).toEqual(['devis', 'orbit'])
    expect(v.donnees.sites?.[1]).toMatchObject({ ok: null, url: '', pastille: 'modif' })
    expect(v.ignores).toEqual([
      'sites[1].url : texte attendu (absent), laissée vide',
      'sites[1].ok : booléen attendu (string), rendu inconnu',
      'sites[2] : objet attendu (string), site ignoré',
      'sites[3].id : texte attendu (absent), site ignoré',
      'sites[4].id : « devis » en double, site ignoré'
    ])
  })

  it('service sans nom ignoré, « actif » illisible rendu inconnu (J5c)', () => {
    const r = reponseOk()
    const services = r.services as Array<Record<string, unknown>>
    services[0].nom = null
    services[1].actif = 'active'
    const v = accepte(r)
    expect(v.donnees.services).toEqual([{ nom: 'cloud-gardien', actif: null, etat_brut: 'active' }])
    expect(v.ignores).toHaveLength(2)
  })

  it('problèmes illisibles : liste vide ou problème ignoré, sans rejeter (J5c)', () => {
    let v = accepte({ ...reponseAlerte(), problemes: null })
    expect(v.donnees.problemes).toEqual([])
    expect(v.donnees.etat).toBe('alerte')
    v = accepte({ ...reponseOk(), problemes: ['ok', 3] })
    expect(v.donnees.problemes).toEqual(['ok'])
    expect(v.ignores).toEqual(['problemes[1] : texte attendu (number), ignoré'])
  })

  it('sections du mauvais type : null + avertissement (J5c)', () => {
    const v = accepte({ ...reponseOk(), services: {}, sites: 'aucun', batterie: [], systeme: 12 })
    expect(v.donnees).toMatchObject({ services: null, sites: null, batterie: null, systeme: null })
    expect(v.ignores).toHaveLength(4)
    const r = reponseOk()
    ;(r.batterie as Record<string, unknown>).maintien = 'maintien'
    const w = accepte(r)
    expect(w.donnees.batterie?.maintien).toBeNull()
    expect(w.ignores).toEqual(['batterie.maintien : objet attendu (string), section ignorée'])
  })

  it('aucun avertissement sur les réponses du contrat', () => {
    expect(accepte(reponseOk()).ignores).toEqual([])
    expect(accepte(reponseAlerte()).ignores).toEqual([])
    expect(accepte(reponseSondesEnEchec()).ignores).toEqual([])
  })

  it('code du relais (code_erreur) gardé tel quel s’il a la forme d’un code, ignoré sinon', () => {
    const r = reponseAlerte()
    r.code_erreur = 'SRV-101'
    ;(r.sites as Array<Record<string, unknown>>)[1].code_erreur = 'SRV-204'
    let v = accepte(r)
    expect(v.donnees.code_erreur).toBe('SRV-101')
    expect(v.donnees.sites?.[1].code_erreur).toBe('SRV-204')
    expect(v.donnees.sites?.[0].code_erreur).toBeUndefined()
    v = accepte({ ...reponseOk(), code_erreur: 'n’importe quoi' })
    expect(v.donnees.code_erreur).toBeUndefined()
    expect(v.ignores).toEqual(['réponse.code_erreur : code illisible, ignoré'])
  })

  it('code du relais en CAR- : refusé (préfixe réservé à Cartable), avec avertissement', () => {
    const r = reponseOk()
    r.code_erreur = 'CAR-100'
    ;(r.sites as Array<Record<string, unknown>>)[0].code_erreur = 'CAR-124'
    const v = accepte(r)
    expect(v.donnees.code_erreur).toBeUndefined()
    expect(v.donnees.sites?.[0].code_erreur).toBeUndefined()
    expect(v.ignores).toEqual([
      'sites[0].code_erreur : préfixe CAR- réservé à Cartable, ignoré',
      'réponse.code_erreur : préfixe CAR- réservé à Cartable, ignoré'
    ])
  })

  it('sonde hors bornes : null (ou bornée), le reste de la réponse est gardé', () => {
    const r = reponseOk()
    const b = r.batterie as Record<string, unknown>
    const sy = r.systeme as Record<string, unknown>
    const si = r.sites as Array<Record<string, unknown>>
    b.pourcent = 100.4 // batterie usée : énergie / énergie pleine > 100 %
    b.energie_wh = -3
    sy.cpu = -1
    sy.ram = 140
    sy.uptime_s = -10
    si[0].code = 0
    si[0].ms = -1
    const v = validerReponse(r)
    expect(v.ok).toBe(true)
    if (!v.ok) return
    expect(v.donnees.batterie?.pourcent).toBe(100)
    expect(v.donnees.batterie?.energie_wh).toBeNull()
    expect(v.donnees.batterie?.energie_pleine_wh).toBe(53.31)
    expect(v.donnees.systeme?.cpu).toBeNull()
    expect(v.donnees.systeme?.ram).toBeNull()
    expect(v.donnees.systeme?.disque).toBe(21.8)
    expect(v.donnees.systeme?.uptime_s).toBeNull()
    expect(v.donnees.sites?.[0].code).toBeNull()
    expect(v.donnees.sites?.[0].ms).toBeNull()
    expect(v.donnees.sites?.[0].ok).toBe(true)
    expect(v.donnees.etat).toBe('ok')
    expect(v.corrections).toEqual([
      'batterie.pourcent',
      'batterie.energie_wh',
      'sites[0].code',
      'sites[0].ms',
      'systeme.cpu',
      'systeme.ram',
      'systeme.uptime_s'
    ])
  })

  it('pourcentage nettement au-dessus de 100 : null ; un peu sous 0 : 0', () => {
    const r = reponseOk()
    ;(r.batterie as Record<string, unknown>).pourcent = 101
    ;(r.systeme as Record<string, unknown>).disque = -0.2
    const v = validerReponse(r)
    expect(v.ok && v.donnees.batterie?.pourcent).toBeNull()
    expect(v.ok && v.donnees.systeme?.disque).toBe(0)
  })

  it('sonde d’un mauvais type : null, sans rejeter la réponse', () => {
    const r = reponseOk()
    const b = r.batterie as Record<string, unknown>
    b.secteur = 'oui'
    b.etat = 3
    b.puissance_w = 'NaN'
    ;(b.maintien as Record<string, unknown>).haut = '90'
    ;(r.systeme as Record<string, unknown>).cpu = '12'
    ;(r.systeme as Record<string, unknown>).temperature_c = {}
    ;(r.services as Array<Record<string, unknown>>)[0].etat_brut = 1
    r.duree_mesure_ms = 'lent'
    const v = validerReponse(r)
    expect(v.ok).toBe(true)
    if (!v.ok) return
    expect(v.donnees.batterie).toMatchObject({ secteur: null, etat: null, puissance_w: null, pourcent: 87 })
    expect(v.donnees.batterie?.maintien).toMatchObject({ bas: 60, haut: null })
    expect(v.donnees.systeme).toMatchObject({ cpu: null, temperature_c: null, ram: 25.6 })
    expect(v.donnees.services?.[0]).toEqual({ nom: 'devis', actif: true, etat_brut: null })
    expect(v.donnees.duree_mesure_ms).toBeNull()
    expect(v.corrections).toHaveLength(8)
  })

  it('aucune correction sur la réponse du contrat', () => {
    const v = validerReponse(reponseOk())
    expect(v.ok && v.corrections).toEqual([])
  })

  it('refuse ce qui n’est pas un objet', () => {
    expect(invalide(null)).toMatch(/objet/)
    expect(invalide([reponseOk()])).toMatch(/objet/)
    expect(invalide('ok')).toMatch(/objet/)
  })
})

describe('analyserCorps', () => {
  it('décode puis valide', () => {
    expect(analyserCorps(JSON.stringify(reponseOk())).ok).toBe(true)
  })
  it('refuse un JSON mal formé', () => {
    const v = analyserCorps('{"version": 1,')
    expect(v.ok).toBe(false)
    expect(!v.ok && v.raison).toBe('JSON mal formé')
  })
})
