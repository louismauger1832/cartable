import { describe, expect, it } from 'vitest'
import type { EtatGoogle } from '../../shared/connecteurs'
import { analyserErreurApi } from '../connecteurs/google/erreurs'
import type { OptionsRequete } from '../connecteurs/google/requete'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { analyserCache, creerStockageCache, donneesVides, type DonneesAgenda, type StockageCache } from './cache'
import { fenetreCache, INFO_NOUVEL_AGENDA, periodeValide, ServiceAgenda } from './service'

const MAINTENANT = new Date('2026-12-11T09:00:00Z')

function google(phase: EtatGoogle['phase'] = 'connecte', compte = 'louis@lycee.fr'): EtatGoogle {
  return { phase, compte, projet: 'p', erreur: null, porteesManquantes: [], chiffrementDisponible: true }
}

interface Appel {
  methode: string
  url: URL
  corps?: unknown
}

type Reponse = { statut?: number; json?: unknown; attendre?: Promise<unknown> }

/** Faux Google : chaque requête est notée ; les réponses viennent d'une fonction (erreurs typées comme le vrai client). */
function fauxGoogle(repondre: (a: Appel) => Reponse) {
  const appels: Appel[] = []
  const requete = async (url: string, o: OptionsRequete = {}): Promise<Response> => {
    const a: Appel = { methode: o.method ?? 'GET', url: new URL(url), corps: o.json }
    appels.push(a)
    const r = repondre(a)
    await r.attendre
    const statut = r.statut ?? 200
    if (statut >= 400) throw analyserErreurApi(statut, r.json ?? null)
    return new Response(statut === 204 ? null : JSON.stringify(r.json ?? {}), { status: statut })
  }
  return { appels, requete }
}

function memoire(initial: DonneesAgenda = donneesVides()): StockageCache & { valeur: DonneesAgenda; fichier: boolean } {
  const s = {
    valeur: initial,
    fichier: true,
    effacer: () => {
      s.valeur = donneesVides()
      s.fichier = false
    },
    lire: () => s.valeur,
    ecrire: (d: DonneesAgenda) => {
      s.fichier = true
      s.valeur = analyserCache(JSON.stringify(d)) // aller-retour par le format du fichier
    }
  }
  return s
}

function service(repondre: (a: Appel) => Reponse, options: { cache?: DonneesAgenda; etat?: EtatGoogle } = {}) {
  const g = fauxGoogle(repondre)
  const cache = memoire(options.cache)
  let etatG = options.etat ?? google()
  const s = new ServiceAgenda({
    requete: g.requete,
    etatGoogle: () => etatG,
    cache,
    lireDevoirs: async () => null,
    maintenant: () => MAINTENANT
  })
  return { s, appels: g.appels, cache, changerGoogle: (e: EtatGoogle) => (etatG = e) }
}

const vide = { json: { items: [] } }

describe('agenda dédié « Évaluations (Cartable) »', () => {
  it('premier ajout : cherche par le nom, ne trouve pas, crée l’agenda puis l’événement, garde l’identifiant', async () => {
    const { s, appels, cache } = service((a) => {
      if (a.url.pathname.endsWith('/users/me/calendarList')) return { json: { items: [{ id: 'autre', summary: 'Perso' }] } }
      if (a.methode === 'POST' && a.url.pathname.endsWith('/calendars')) return { json: { id: 'eval@group' } }
      if (a.methode === 'POST') return { json: { id: 'ev1', summary: '[Maths] DS', start: { date: '2026-12-18' } } }
      return vide
    })
    const r = await s.ajouter({ matiere: 'Maths', date: '2026-12-18', intitule: 'DS' })
    expect(r).toEqual({ ok: true })
    expect(appels.map((a) => `${a.methode} ${a.url.pathname}`)).toEqual([
      'GET /calendar/v3/users/me/calendarList',
      'POST /calendar/v3/calendars',
      'POST /calendar/v3/calendars/eval%40group/events'
    ])
    expect(appels[1]!.corps).toMatchObject({ summary: 'Évaluations (Cartable)', timeZone: 'Europe/Paris' })
    expect(appels[2]!.corps).toMatchObject({ summary: '[Maths] DS', description: 'Ajouté par Cartable', start: { date: '2026-12-18' }, end: { date: '2026-12-19' } })
    expect(cache.valeur.calendrierId).toBe('eval@group')
    expect(cache.valeur.evaluations).toEqual([{ id: 'ev1', date: '2026-12-18', matiere: 'Maths', intitule: 'DS' }])
    expect((await s.etat()).evaluations).toHaveLength(1)
  })

  it('identifiant gardé : vérifié puis réutilisé, sans recherche ni création', async () => {
    const { s, appels } = service(
      (a) => (a.methode === 'POST' ? { json: { id: 'ev2', summary: '[CGE] Oral', start: { date: '2026-12-20' } } } : { json: { id: 'eval@group' } }),
      { cache: { ...donneesVides('louis@lycee.fr'), calendrierId: 'eval@group' } }
    )
    await s.ajouter({ matiere: 'CGE', date: '2026-12-20', intitule: 'Oral' })
    expect(appels.map((a) => `${a.methode} ${a.url.pathname}`)).toEqual([
      'GET /calendar/v3/calendars/eval%40group',
      'POST /calendar/v3/calendars/eval%40group/events'
    ])
  })

  it('identifiant perdu (agenda supprimé) : retrouvé par son nom', async () => {
    const { s, cache } = service(
      (a) => {
        if (a.url.pathname.endsWith('/calendars/ancien')) return { statut: 404, json: { error: { code: 404, message: 'Not Found' } } }
        if (a.url.pathname.endsWith('/calendarList')) return { json: { items: [{ id: 'nouveau', summary: 'Évaluations (Cartable)' }] } }
        return vide
      },
      { cache: { ...donneesVides('louis@lycee.fr'), calendrierId: 'ancien' } }
    )
    expect(await s.agendaEvaluations(false)).toBe('nouveau')
    expect(cache.valeur.calendrierId).toBe('nouveau')
  })

  it('deux ajouts simultanés ne créent qu’un agenda', async () => {
    let creations = 0
    const { s } = service((a) => {
      if (a.url.pathname.endsWith('/calendarList')) return vide
      if (a.methode === 'POST' && a.url.pathname.endsWith('/calendars')) {
        creations++
        return { json: { id: 'eval' } }
      }
      if (a.methode === 'POST') return { json: { id: `ev${Math.random()}`, summary: '[A] B', start: { date: '2026-12-18' } } }
      return { json: { id: 'eval' } }
    })
    await Promise.all([
      s.ajouter({ matiere: 'A', date: '2026-12-18', intitule: 'B' }),
      s.ajouter({ matiere: 'A', date: '2026-12-18', intitule: 'C' })
    ])
    expect(creations).toBe(1)
  })
})

describe('évaluations : validation, modification, suppression', () => {
  const avecEval = { ...donneesVides('louis@lycee.fr'), calendrierId: 'eval', evaluations: [{ id: 'ev1', date: '2026-12-18', matiere: 'Maths', intitule: 'DS' }] }

  it('saisie invalide : refusée sans appel à Google', async () => {
    const { s, appels } = service(() => vide)
    const r = await s.ajouter({ matiere: '', date: '2026-02-30', intitule: '' })
    expect(r.ok).toBe(false)
    expect(Object.keys(r.champs ?? {}).sort()).toEqual(['date', 'intitule', 'matiere'])
    expect(appels).toHaveLength(0)
  })

  it('pas connecté : message « Google n’est pas connecté »', async () => {
    const { s, appels } = service(() => vide, { etat: google('deconnecte') })
    const r = await s.ajouter({ matiere: 'Maths', date: '2026-12-18', intitule: 'DS' })
    expect(r.erreur?.code).toBe('non_connecte')
    expect(appels).toHaveLength(0)
  })

  it('modifier : PATCH du titre et des dates, liste mise à jour', async () => {
    const { s, appels, cache } = service(
      (a) => (a.methode === 'PATCH' ? { json: { id: 'ev1', summary: '[Maths] DS n°3', start: { date: '2026-12-19' } } } : { json: { id: 'eval' } }),
      { cache: avecEval }
    )
    expect(await s.modifier('ev1', { matiere: 'Maths', date: '2026-12-19', intitule: 'DS n°3' })).toEqual({ ok: true })
    const patch = appels.find((a) => a.methode === 'PATCH')!
    expect(patch.url.pathname).toBe('/calendar/v3/calendars/eval/events/ev1')
    expect(patch.corps).toEqual({ summary: '[Maths] DS n°3', start: { date: '2026-12-19', dateTime: null }, end: { date: '2026-12-20', dateTime: null } })
    expect(cache.valeur.evaluations).toEqual([{ id: 'ev1', date: '2026-12-19', matiere: 'Maths', intitule: 'DS n°3' }])
  })

  it('supprimer : DELETE, et une évaluation déjà supprimée dans Google (410) disparaît aussi', async () => {
    const { s, appels, cache } = service(
      (a) => (a.methode === 'DELETE' ? { statut: 410, json: { error: { code: 410, message: 'Resource has been deleted' } } } : { json: { id: 'eval' } }),
      { cache: avecEval }
    )
    expect(await s.supprimer('ev1')).toEqual({ ok: true })
    expect(appels.some((a) => a.methode === 'DELETE' && a.url.pathname.endsWith('/events/ev1'))).toBe(true)
    expect(cache.valeur.evaluations).toEqual([])
  })

  it('identifiant douteux refusé', async () => {
    const { s, appels } = service(() => vide, { cache: avecEval })
    expect((await s.supprimer('../x')).ok).toBe(false)
    expect(appels).toHaveLength(0)
  })

  it('Google injoignable : erreur lisible, cache intact', async () => {
    const { s, cache } = service(() => ({ statut: 503, json: { error: { code: 503, message: 'Backend Error' } } }), { cache: avecEval })
    const r = await s.supprimer('ev1')
    expect(r.ok).toBe(false)
    expect(r.erreur?.titre).toBeTruthy()
    expect(cache.valeur.evaluations).toHaveLength(1)
  })
})

describe('rafraîchissement et cache', () => {
  const repondre = (a: Appel): Reponse => {
    if (a.url.hostname === 'classroom.googleapis.com') return { json: { courses: [{ name: 'Physique' }, { name: 'Maths' }] } }
    if (a.url.pathname.endsWith('/calendarList')) return { json: { items: [{ id: 'eval', summary: 'Évaluations (Cartable)' }] } }
    if (a.url.pathname.includes('/calendars/primary/events'))
      return { json: { items: [{ id: 'p1', summary: 'Piano', start: { dateTime: '2026-12-12T10:00:00+01:00' }, end: { dateTime: '2026-12-12T11:00:00+01:00' } }] } }
    if (a.url.pathname.includes('/calendars/eval/events')) return { json: { items: [{ id: 'e1', summary: '[Maths] DS', start: { date: '2026-12-15' } }] } }
    return vide
  }

  it('lit matières, agenda principal et évaluations, puis enregistre le cache', async () => {
    const { s, cache, appels } = service(repondre)
    await s.actualiser(true)
    const e = await s.etat()
    expect(e.matieres).toEqual(['Maths', 'Physique'])
    expect(e.evenements).toMatchObject([{ id: 'p1', debut: '2026-12-12', heureDebut: '10:00' }])
    expect(e.evaluations).toEqual([{ id: 'e1', date: '2026-12-15', matiere: 'Maths', intitule: 'DS' }])
    expect(e.majLe).toBe(MAINTENANT.toISOString())
    expect(e.erreur).toBeNull()
    expect(cache.valeur.compte).toBe('louis@lycee.fr')
    // Classes de l'élève seulement, actives.
    const classroom = appels.find((a) => a.url.hostname === 'classroom.googleapis.com')!
    expect(classroom.url.searchParams.get('courseStates')).toBe('ACTIVE')
    expect(classroom.url.searchParams.get('studentId')).toBe('me')
  })

  it('cache récent : pas de nouvel appel sans forcer ; appels simultanés dédoublonnés', async () => {
    const { s, appels } = service(repondre)
    await Promise.all([s.actualiser(true), s.actualiser(true)])
    const n = appels.length
    await s.actualiser(false)
    expect(appels.length).toBe(n)
  })

  it('Classroom en panne : l’agenda se met quand même à jour', async () => {
    const { s } = service((a) =>
      a.url.hostname === 'classroom.googleapis.com' ? { statut: 403, json: { error: { code: 403, message: '@ClassroomApiDisabled' } } } : repondre(a)
    )
    await s.actualiser(true)
    const e = await s.etat()
    expect(e.evaluations).toHaveLength(1)
    expect(e.erreur).toBeNull()
  })

  it('hors ligne : le cache reste affiché, avec l’erreur', async () => {
    const cache = { ...donneesVides('louis@lycee.fr'), evaluations: [{ id: 'e1', date: '2026-12-15', matiere: 'Maths', intitule: 'DS' }] }
    const { s } = service(() => ({ statut: 503 }), { cache })
    await s.actualiser(true)
    const e = await s.etat()
    expect(e.evaluations).toHaveLength(1)
    expect(e.erreur).not.toBeNull()
  })

  it('pas connecté : état « à connecter », aucune requête ; reconnexion expirée : « reconnecter »', async () => {
    const { s, appels, changerGoogle } = service(repondre, { etat: google('deconnecte') })
    await s.actualiser(true)
    expect(appels).toHaveLength(0)
    expect((await s.etat()).connexion).toBe('a_connecter')
    changerGoogle({ ...google('erreur'), erreur: { code: 'reconnexion', titre: 'Reconnecte Google' } })
    expect((await s.etat()).connexion).toBe('reconnecter')
  })

  it('autre compte Google : le cache de l’ancien compte n’est pas montré', async () => {
    const ancien = { ...donneesVides('autre@lycee.fr'), calendrierId: 'x', evaluations: [{ id: 'z', date: '2026-12-15', matiere: 'A', intitule: 'B' }] }
    const { s } = service(repondre, { cache: ancien })
    expect((await s.etat()).evaluations).toEqual([])
    await s.actualiser(true)
    expect((await s.etat()).evaluations.map((e) => e.id)).toEqual(['e1'])
  })

  it('période dans la fenêtre du cache : servie sans appel ; hors fenêtre : demandée à Google', async () => {
    const { s, appels } = service(repondre)
    await s.actualiser(true)
    const n = appels.length
    const p = await s.periode('2026-12-07', '2026-12-13')
    expect(p.evenements.map((e) => e.id)).toEqual(['p1'])
    expect(appels.length).toBe(n)
    await s.periode('2027-09-06', '2027-09-12')
    expect(appels.length).toBe(n + 1)
  })
})

function verrou() {
  let ouvrir = (): void => undefined
  const attendre = new Promise<void>((r) => (ouvrir = r))
  return { attendre, ouvrir: () => ouvrir() }
}
/** Laisse finir les promesses en attente. */
const calme = (): Promise<void> => new Promise((r) => setTimeout(r, 5))

const EV = (id: string, jour: string, titre = '[Maths] DS') => ({ id, summary: titre, start: { date: jour } })
const PLEIN: DonneesAgenda = {
  ...donneesVides('louis@lycee.fr'),
  calendrierId: 'eval',
  evaluations: [{ id: 'e1', date: '2026-12-15', matiere: 'Maths', intitule: 'DS' }],
  matieres: ['Maths'],
  evenements: [{ id: 'p', titre: 'Piano', debut: '2026-12-12', fin: '2026-12-12', journeeEntiere: true }],
  fenetre: { debut: '2026-10-26', fin: '2027-04-20' }
}

describe('déconnexion et changement de compte', () => {
  it('déconnexion : plus rien dans l’état ni sur le disque', async () => {
    const { s, cache, changerGoogle } = service(() => vide, { cache: PLEIN })
    expect((await s.etat()).evaluations).toHaveLength(1)
    const off = google('deconnecte')
    changerGoogle(off)
    s.surGoogle(google(), off)
    expect(await s.etat()).toMatchObject({ connexion: 'a_connecter', evaluations: [], matieres: [], evenements: [], fenetre: null, devoirs: null, majLe: null })
    expect(cache.fichier).toBe(false)
    expect((await s.periode('2026-12-07', '2026-12-13')).evenements).toEqual([])
    // Même en revenant au même compte, rien de l'ancien état ne réapparaît avant une nouvelle lecture.
    changerGoogle(google())
    expect((await s.etat()).evaluations).toEqual([])
  })

  it('le fichier agenda-cache.chiffre est vraiment supprimé', () => {
    const dossier = mkdtempSync(join(tmpdir(), 'cartable-agenda-'))
    try {
      const chemin = join(dossier, 'agenda-cache.chiffre')
      const stockage = creerStockageCache(chemin)
      stockage.ecrire(PLEIN)
      expect(stockage.lire().calendrierId).toBe('eval')
      stockage.effacer()
      expect(existsSync(chemin)).toBe(false)
      expect(stockage.lire()).toEqual(donneesVides())
      stockage.effacer() // déjà absent : sans erreur
    } finally {
      rmSync(dossier, { recursive: true, force: true })
    }
  })

  it('« Reconnecte Google » (jeton expiré) garde le cache', async () => {
    const { s, cache, changerGoogle } = service(() => vide, { cache: PLEIN })
    const g: EtatGoogle = { ...google('erreur'), erreur: { code: 'reconnexion', titre: 'Reconnecte Google' } }
    changerGoogle(g)
    s.surGoogle(google(), g)
    expect((await s.etat()).evaluations).toHaveLength(1)
    expect(cache.fichier).toBe(true)
  })

  it('déconnexion pendant un rafraîchissement : rien n’est écrit', async () => {
    const v = verrou()
    const { s, cache, changerGoogle } = service(
      (a) => (a.url.pathname.includes('/events') ? { json: { items: [EV('x', '2026-12-16')] }, attendre: v.attendre } : { json: { id: 'eval' } }),
      { cache: PLEIN }
    )
    const maj = s.actualiser(true)
    const off = google('deconnecte')
    changerGoogle(off)
    s.surGoogle(google(), off)
    v.ouvrir()
    await maj
    await calme()
    expect(cache.fichier).toBe(false)
    expect(cache.valeur).toEqual(donneesVides())
    changerGoogle(google())
    expect((await s.etat()).evaluations).toEqual([])
  })

  it('déconnexion pendant un ajout : rien n’est écrit non plus', async () => {
    const v = verrou()
    const { s, cache, changerGoogle } = service(
      (a) => (a.methode === 'POST' ? { json: EV('n', '2026-12-18'), attendre: v.attendre } : { json: { id: 'eval' } }),
      { cache: PLEIN }
    )
    const ajout = s.ajouter({ matiere: 'Maths', date: '2026-12-18', intitule: 'DS' })
    await calme()
    const off = google('deconnecte')
    changerGoogle(off)
    s.surGoogle(google(), off)
    v.ouvrir()
    await ajout
    expect(cache.fichier).toBe(false)
  })

  it('autre compte pendant un rafraîchissement : l’ancien est ignoré, le nouveau est lu tout de suite', async () => {
    const v = verrou()
    let compte = 'A'
    const { s, cache, changerGoogle } = service(
      (a) => {
        if (a.url.pathname.endsWith('/calendarList')) return { json: { items: [{ id: 'evalB', summary: 'Évaluations (Cartable)' }] } }
        if (a.url.pathname.includes('/events')) return compte === 'A' ? { json: { items: [EV('deA', '2026-12-16')] }, attendre: v.attendre } : { json: { items: [EV('deB', '2026-12-17')] } }
        return { json: { id: 'eval' } }
      },
      { cache: PLEIN }
    )
    const ancien = s.actualiser(true)
    await calme()
    compte = 'B'
    const b = google('connecte', 'autre@lycee.fr')
    changerGoogle(b)
    s.surGoogle(google(), b)
    await calme()
    v.ouvrir()
    await ancien
    await calme()
    expect(cache.valeur.compte).toBe('autre@lycee.fr')
    expect(cache.valeur.calendrierId).toBe('evalB')
    expect((await s.etat()).evaluations.map((e) => e.id)).toEqual(['deB'])
    expect((await s.etat()).actualisation).toBe(false)
  })
})

describe('écriture pendant un rafraîchissement', () => {
  /** Faux agenda qui garde ses événements ; la première lecture est photographiée puis retenue par le verrou. */
  function scenario() {
    const v = verrou()
    const distants = new Map<string, unknown>([['e1', EV('e1', '2026-12-15')]])
    let lectures = 0
    const r = service(
      (a) => {
        const id = a.url.pathname.split('/events/')[1]
        if (a.url.pathname.includes('/calendars/eval/events')) {
          if (a.methode === 'POST') {
            distants.set('n', EV('n', '2026-12-18'))
            return { json: distants.get('n') }
          }
          if (a.methode === 'PATCH') {
            distants.set(id!, EV(id!, '2026-12-19', '[Maths] Reporté'))
            return { json: distants.get(id!) }
          }
          if (a.methode === 'DELETE') {
            distants.delete(id!)
            return { statut: 204 }
          }
          const photo = { items: [...distants.values()] }
          return ++lectures === 1 ? { json: photo, attendre: v.attendre } : { json: photo }
        }
        return a.url.pathname.endsWith('/calendars/eval') ? { json: { id: 'eval' } } : vide
      },
      { cache: PLEIN }
    )
    return { ...r, ouvrir: v.ouvrir, lectures: () => lectures }
  }

  const cas: Array<[string, (s: ServiceAgenda) => Promise<{ ok: boolean }>, string[]]> = [
    ['ajout', (s) => s.ajouter({ matiere: 'Maths', date: '2026-12-18', intitule: 'DS' }), ['e1:2026-12-15', 'n:2026-12-18']],
    ['modification', (s) => s.modifier('e1', { matiere: 'Maths', date: '2026-12-19', intitule: 'Reporté' }), ['e1:2026-12-19']],
    ['suppression', (s) => s.supprimer('e1'), []]
  ]
  it.each(cas)('%s : pas écrasé par la lecture plus ancienne, puis Google est relu', async (_nom, operation, attendu) => {
    const { s, ouvrir, lectures } = scenario()
    const vus: string[][] = []
    const lire = async (): Promise<string[]> => (await s.etat()).evaluations.map((e) => e.id + ':' + e.date)
    const maj = s.actualiser(true)
    await calme()
    expect(lectures()).toBe(1) // la lecture (ancienne) est partie, sa réponse est retenue
    expect((await operation(s)).ok).toBe(true)
    s.surChangement(() => void lire().then((l) => vus.push(l)))
    ouvrir()
    await maj
    await calme()
    expect(lectures()).toBe(2) // relancé une seule fois
    expect(await lire()).toEqual(attendu)
    for (const l of vus) expect(l).toEqual(attendu) // jamais l'ancienne liste, même un instant
  })
})

describe('agenda du même nom qui refuse l’écriture', () => {
  it('403 : un nouvel agenda est créé (un seul pour deux ajouts) et c’est dit', async () => {
    let creations = 0
    let n = 0
    const { s, cache } = service((a) => {
      const p = a.url.pathname
      if (p.endsWith('/calendarList')) return { json: { items: [{ id: 'etranger', summary: 'Évaluations (Cartable)' }] } }
      if (a.methode === 'POST' && p.endsWith('/calendars')) {
        creations++
        return { json: { id: 'neuf' } }
      }
      if (a.methode === 'POST' && p.includes('/etranger/')) return { statut: 403, json: { error: { code: 403, message: 'Forbidden', errors: [{ reason: 'insufficientPermissions' }] } } }
      if (a.methode === 'POST') return { json: EV(`n${++n}`, '2026-12-18') }
      return vide
    })
    const saisie = { matiere: 'Maths', date: '2026-12-18', intitule: 'DS' }
    const r = await Promise.all([s.ajouter(saisie), s.ajouter(saisie)])
    expect(r).toEqual([{ ok: true, info: INFO_NOUVEL_AGENDA }, { ok: true, info: INFO_NOUVEL_AGENDA }])
    expect(creations).toBe(1)
    expect(cache.valeur.calendrierId).toBe('neuf')
  })

  it('portée décochée : la création échoue aussi, l’erreur est affichée sans boucle', async () => {
    const { s, appels } = service((a) =>
      a.methode === 'POST'
        ? { statut: 403, json: { error: { code: 403, errors: [{ reason: 'insufficientPermissions' }] } } }
        : { json: { items: [{ id: 'etranger', summary: 'Évaluations (Cartable)' }] } }
    )
    const r = await s.ajouter({ matiere: 'Maths', date: '2026-12-18', intitule: 'DS' })
    expect(r).toMatchObject({ ok: false, erreur: { code: 'portee' } })
    expect(appels.filter((a) => a.methode === 'POST')).toHaveLength(2)
  })
})

describe('bornes', () => {
  it('fenêtre du cache : ~5 semaines avant, ~4 mois après', () => {
    expect(fenetreCache('2026-12-11')).toEqual({ debut: '2026-10-26', fin: '2027-04-20' })
  })

  it('période demandée par le rendu', () => {
    expect(periodeValide('2026-12-07', '2026-12-13')).toBe(true)
    expect(periodeValide('2026-12-13', '2026-12-07')).toBe(false)
    expect(periodeValide('2026-01-01', '2026-12-31')).toBe(false)
    expect(periodeValide('x', '2026-12-07')).toBe(false)
  })

  it('cache illisible ou d’une autre version : repart de zéro', () => {
    expect(analyserCache('{pas du json')).toEqual(donneesVides())
    expect(analyserCache(JSON.stringify({ version: 99 }))).toEqual(donneesVides())
    const d = analyserCache(JSON.stringify({ version: 1, compte: 'a', evaluations: [{ id: 'x', date: 'mauvaise' }, { id: 'y', date: '2026-12-01', matiere: 'M', intitule: 'I' }] }))
    expect(d.evaluations.map((e) => e.id)).toEqual(['y'])
  })
})
