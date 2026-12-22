import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { EtatED } from '../../shared/ecoledirecte'
import { estCodeCartable } from '../../shared/codes'
import { ErreurClientED, compteDe, type ClientED } from './client'
import type { NouvelleActualite } from './differences'
import { COMPTE_ELEVE, EDT, NOTE_NOUVELLE, NOTES, VIE_SCOLAIRE } from './exemples'
import { ERREURS, ServiceED } from './service'

// Identifiants factices des tests (jamais de vrais identifiants dans le dépôt).
const ID = 'eleve.test'
const MDP = 'mot-de-passe-de-test'

let dossier: string
let journal: [string, string][]
let etats: EtatED[]
let actualites: NouvelleActualite[][]
let retraits = 0
let maintenant: Date
let faux: ReturnType<typeof fauxClient>
let creations: number

/** Faux client : chaque méthode est un vi.fn réglable ; par défaut tout réussit avec les réponses d'exemple. */
function fauxClient() {
  return {
    connexion: vi.fn<ClientED['connexion']>(async () => compteDe(COMPTE_ELEVE)),
    question: vi.fn<ClientED['question']>(async () => ({ question: 'Quel est ton mois de naissance ?', propositions: ['Janvier', 'Février', 'Mars'] })),
    repondre: vi.fn<ClientED['repondre']>(async () => ({ cn: 'cn-test', cv: 'cv-test' })),
    notes: vi.fn<ClientED['notes']>(async () => structuredClone(NOTES)),
    edt: vi.fn<ClientED['edt']>(async () => structuredClone(EDT)),
    vieScolaire: vi.fn<ClientED['vieScolaire']>(async () => structuredClone(VIE_SCOLAIRE)),
    oublier: vi.fn<ClientED['oublier']>()
  }
}

function service(): ServiceED {
  return new ServiceED({
    dossier,
    client: () => {
      creations++
      return faux
    },
    journal: (code, message) => journal.push([code, message]),
    surEtat: (e) => etats.push(e),
    ajouterActualites: (a) => actualites.push(a),
    retirerActualites: () => {
      retraits++
    },
    maintenant: () => maintenant
  })
}

const deuxFA = (): ErreurClientED => new ErreurClientED('double_auth', 'double authentification exigée', 'jeton-2fa-test')

beforeEach(() => {
  dossier = mkdtempSync(join(tmpdir(), 'cartable-ed-'))
  journal = []
  etats = []
  actualites = []
  retraits = 0
  maintenant = new Date(2026, 11, 21, 7, 30) // lundi 21/12/2026
  faux = fauxClient()
  creations = 0
})
afterEach(() => rmSync(dossier, { recursive: true, force: true }))

/** Aucun secret ne doit apparaître en clair dans les fichiers, le journal ni l'état diffusé. */
function sansSecret(): void {
  const textes = [
    ...readdirSync(dossier).map((f) => readFileSync(join(dossier, f)).toString('latin1')),
    JSON.stringify(journal),
    JSON.stringify(etats)
  ]
  for (const t of textes) {
    for (const secret of [MDP, ID, 'cn-test', 'cv-test', 'jeton-2fa-test', 'Camille']) {
      if (secret === 'Camille' || secret === ID) {
        // Le nom de l'élève est diffusé dans l'état (affiché par la carte) : vérifié seulement dans les fichiers.
        if (t === JSON.stringify(etats)) continue
      }
      expect(t, secret).not.toContain(secret)
    }
  }
}

describe('connexion', () => {
  it('sans identifiants : non configuré, aucun client créé, actualiser refuse', async () => {
    const s = service()
    expect(s.etat()).toMatchObject({ phase: 'non_configure', compte: null, question: null, erreur: null, enCours: false, chiffrementDisponible: true })
    expect(await s.actualiser()).toEqual({ ok: false, erreur: ERREURS.nonConfigure })
    expect(s.donnees()).toBeNull()
    expect(await s.edt('2026-12-21', '2026-12-27')).toBeNull()
    expect(creations).toBe(0)
  })

  it('saisie invalide : refusée sans requête', async () => {
    const s = service()
    expect((await s.connecter('', MDP)).erreur?.code).toBe('CAR-616')
    expect((await s.connecter(ID, 42)).erreur?.code).toBe('CAR-616')
    expect((await s.connecter('x'.repeat(201), MDP)).erreur?.code).toBe('CAR-616')
    expect(faux.connexion).not.toHaveBeenCalled()
  })

  it('connexion réussie : identifiants chiffrés, compte affiché, état diffusé', async () => {
    const s = service()
    const e = await s.connecter(` ${ID} `, MDP)
    expect(e).toMatchObject({ phase: 'connecte', compte: { nom: 'Camille EXEMPLE', classe: 'Terminale G1', etablissement: 'Lycée Fictif' }, erreur: null })
    expect(faux.connexion).toHaveBeenCalledWith(ID, MDP, null, expect.any(String))
    expect(etats.map((x) => x.phase)).toEqual(['connexion', 'connecte'])
    expect(existsSync(join(dossier, 'ecoledirecte-compte.chiffre'))).toBe(true)
    sansSecret()
    // Relancement : identifiants relus, toujours « connecté ».
    expect(service().etat()).toMatchObject({ phase: 'connecte', compte: { nom: 'Camille EXEMPLE' } })
  })

  it('identifiants refusés : erreur CAR-605, rien d’enregistré', async () => {
    faux.connexion.mockRejectedValue(new ErreurClientED('identifiants', 'identifiants refusés'))
    const e = await service().connecter(ID, MDP)
    expect(e).toMatchObject({ phase: 'erreur', erreur: { code: 'CAR-605' } })
    expect(existsSync(join(dossier, 'ecoledirecte-compte.chiffre'))).toBe(false)
    expect(journal.some(([c]) => c === 'CAR-605')).toBe(true)
  })

  it('réseau injoignable à la première connexion : erreur CAR-609', async () => {
    faux.connexion.mockRejectedValue(new ErreurClientED('reseau', 'réseau injoignable'))
    expect(await service().connecter(ID, MDP)).toMatchObject({ phase: 'erreur', erreur: { code: 'CAR-609' } })
  })

  it('compte famille : CAR-612', async () => {
    faux.connexion.mockRejectedValue(new ErreurClientED('compte', 'aucun compte élève'))
    expect((await service().connecter(ID, MDP)).erreur?.code).toBe('CAR-612')
  })
})

describe('double authentification', () => {
  it('question, réponse, clés cn/cv chiffrées puis réutilisées', async () => {
    faux.connexion.mockRejectedValueOnce(deuxFA())
    const s = service()
    const e = await s.connecter(ID, MDP)
    expect(e).toMatchObject({ phase: 'double_auth', question: { question: 'Quel est ton mois de naissance ?', propositions: ['Janvier', 'Février', 'Mars'] } })
    expect(existsSync(join(dossier, 'ecoledirecte-compte.chiffre'))).toBe(false)
    expect(faux.question).toHaveBeenCalledWith('jeton-2fa-test')

    // Réponse hors des propositions : refusée sans requête.
    expect((await s.repondre('Avril')).erreur?.code).toBe('CAR-616')
    expect(faux.repondre).not.toHaveBeenCalled()

    const f = await s.repondre('Mars')
    expect(faux.repondre).toHaveBeenCalledWith('Mars', 'jeton-2fa-test')
    expect(f).toMatchObject({ phase: 'connecte', question: null, erreur: null })
    expect(faux.connexion).toHaveBeenLastCalledWith(ID, MDP, { cn: 'cn-test', cv: 'cv-test' }, expect.any(String))
    sansSecret()

    // Reconnexion suivante (autre lancement) : les clés sont renvoyées, pas de nouvelle question.
    const s2 = service()
    await s2.actualiser()
    expect(faux.connexion).toHaveBeenLastCalledWith(ID, MDP, { cn: 'cn-test', cv: 'cv-test' }, expect.any(String))
    expect(faux.question).toHaveBeenCalledTimes(1)
  })

  it('mauvaise réponse : nouvelle question avec l’erreur CAR-606', async () => {
    faux.connexion.mockRejectedValueOnce(deuxFA()).mockRejectedValueOnce(deuxFA())
    faux.repondre.mockRejectedValueOnce(new ErreurClientED('reponse', 'réponse refusée'))
    const s = service()
    await s.connecter(ID, MDP)
    const e = await s.repondre('Janvier')
    expect(e).toMatchObject({ phase: 'double_auth', erreur: { code: 'CAR-606' } })
    expect(faux.question).toHaveBeenCalledTimes(2)
    expect((await s.repondre('Mars')).phase).toBe('connecte')
  })

  it('question reposée juste après la réponse : pas de boucle, erreur CAR-607', async () => {
    faux.connexion.mockRejectedValue(deuxFA())
    const s = service()
    await s.connecter(ID, MDP)
    expect(await s.repondre('Mars')).toMatchObject({ phase: 'erreur', erreur: { code: 'CAR-607' } })
  })

  it('annuler : retour à l’état précédent, la réponse en cours est ignorée', async () => {
    faux.connexion.mockRejectedValueOnce(deuxFA())
    const s = service()
    await s.connecter(ID, MDP)
    expect(s.annuler()).toMatchObject({ phase: 'non_configure', question: null })
    expect((await s.repondre('Mars')).erreur?.code).toBe('CAR-607')
  })
})

describe('actualisation', () => {
  it('premier chargement : données normalisées, cache chiffré, aucune actualité', async () => {
    const s = service()
    await s.connecter(ID, MDP)
    const r = await s.actualiser()
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.donnees.notes).toHaveLength(2)
    expect(r.donnees.edt).toHaveLength(4)
    expect(r.donnees.vieScolaire).toHaveLength(4)
    expect(r.donnees.majLe).toBe(maintenant.toISOString())
    // Deux semaines : lundi 21/12 → dimanche 03/01.
    const [debut, fin] = faux.edt.mock.calls[0]
    expect([debut.getDate(), fin.getDate(), fin.getMonth()]).toEqual([21, 3, 0])
    expect(actualites).toEqual([])
    expect(s.etat()).toMatchObject({ derniereMaj: maintenant.toISOString(), enCours: false })
    expect(etats.some((e) => e.enCours)).toBe(true)
    expect(journal.some(([c]) => c === 'CAR-617')).toBe(true)
    // Lisible sans réseau après relancement.
    expect(service().donnees()?.notes).toHaveLength(2)
    sansSecret()
  })

  it('actualisation suivante : nouvelle note et cours annulé → actualités (une seule fois)', async () => {
    const s = service()
    await s.connecter(ID, MDP)
    await s.actualiser()
    faux.notes.mockImplementation(async () => ({ ...structuredClone(NOTES), notes: [...structuredClone(NOTES).notes, NOTE_NOUVELLE] }))
    faux.edt.mockImplementation(async () => structuredClone(EDT).map((c) => (c.id === 501 ? { ...c, isAnnule: true } : c)))
    maintenant = new Date(2026, 11, 21, 12)
    await s.actualiser()
    expect(actualites).toHaveLength(1)
    expect(actualites[0].map((a) => [a.id, a.titre])).toEqual([
      ['ed-note-n-103', 'Nouvelle note en Mathematiques : 17/20'],
      ['ed-edt-c-501-annule', 'Cours d’anglais lv1 annulé jeudi 10 h']
    ])
    await s.actualiser()
    expect(actualites).toHaveLength(1)
  })

  it('jeton expiré (data vide) : reconnexion automatique et nouvel essai', async () => {
    const s = service()
    await s.connecter(ID, MDP)
    faux.notes.mockResolvedValueOnce({})
    const r = await s.actualiser()
    expect(r.ok).toBe(true)
    expect(faux.connexion).toHaveBeenCalledTimes(2)
    expect(faux.notes).toHaveBeenCalledTimes(2)
  })

  it('une rubrique illisible : les autres passent, elle est signalée et gardée de la copie locale', async () => {
    const s = service()
    await s.connecter(ID, MDP)
    const avant = await s.actualiser()
    if (!avant.ok) throw new Error('première actualisation')
    faux.edt.mockResolvedValue({})
    const r = await s.actualiser()
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.donnees.manquantes).toEqual(['emploi du temps'])
    expect(r.donnees.edt).toEqual(avant.donnees.edt)
    expect(r.donnees.notes).toHaveLength(2)
    expect(s.etat()).toMatchObject({ phase: 'connecte', erreur: null, enCours: false })
  })

  it('toutes les rubriques illisibles : CAR-610, phase reste connectée, forme au journal', async () => {
    const s = service()
    await s.connecter(ID, MDP)
    faux.notes.mockResolvedValue({ code: 1 })
    faux.edt.mockResolvedValue({})
    faux.vieScolaire.mockResolvedValue(null)
    const r = await s.actualiser()
    expect(r).toEqual({ ok: false, erreur: ERREURS.illisible })
    expect(s.etat()).toMatchObject({ phase: 'connecte', erreur: { code: 'CAR-610' }, enCours: false })
  })

  it('réseau coupé : CAR-609, le cache précédent reste lisible', async () => {
    const s = service()
    await s.connecter(ID, MDP)
    await s.actualiser()
    faux.notes.mockRejectedValue(new ErreurClientED('reseau', 'réseau injoignable'))
    const r = await s.actualiser()
    expect(r.ok).toBe(false)
    expect(s.etat()).toMatchObject({ phase: 'connecte', erreur: { code: 'CAR-609' } })
    expect(s.donnees()?.notes).toHaveLength(2)
  })

  it('rubrique non ouverte : vide, sans échec (CAR-620 au journal)', async () => {
    const s = service()
    await s.connecter(ID, MDP)
    faux.vieScolaire.mockRejectedValue(new ErreurClientED('module', 'rubrique non ouverte'))
    const r = await s.actualiser()
    expect(r.ok && r.donnees.vieScolaire).toEqual([])
    expect(journal.some(([c]) => c === 'CAR-620')).toBe(true)
  })

  it('reconnexion automatique qui redemande la question : double_auth + CAR-615', async () => {
    const s = service()
    await s.connecter(ID, MDP)
    const s2 = service() // nouveau lancement : pas de session en mémoire
    faux.connexion.mockRejectedValueOnce(deuxFA())
    const r = await s2.actualiser()
    expect(r).toEqual({ ok: false, erreur: ERREURS.redemande })
    expect(s2.etat()).toMatchObject({ phase: 'double_auth', erreur: { code: 'CAR-615' } })
    expect(faux.notes).not.toHaveBeenCalled()
  })

  it('deux actualisations simultanées : une seule série de requêtes', async () => {
    const s = service()
    await s.connecter(ID, MDP)
    const [a, b] = await Promise.all([s.actualiser(), s.actualiser()])
    expect(a).toBe(b)
    expect(faux.notes).toHaveBeenCalledTimes(1)
  })
})

describe('emploi du temps pour l’Agenda', () => {
  it('dans les deux semaines et cache frais : sans réseau ; cache ancien : actualise', async () => {
    const s = service()
    await s.connecter(ID, MDP)
    await s.actualiser()
    const cours = await s.edt('2026-12-21', '2026-12-27')
    expect(cours?.map((c) => c.id)).toEqual(['c-500', 'c-502', 'c-501'])
    expect(faux.edt).toHaveBeenCalledTimes(1)
    maintenant = new Date(2026, 11, 21, 9)
    await s.edt('2026-12-21', '2026-12-27')
    expect(faux.edt).toHaveBeenCalledTimes(2)
    expect(faux.notes).toHaveBeenCalledTimes(2)
  })

  it('hors des deux semaines : lecture directe de la période, cache inchangé', async () => {
    const s = service()
    await s.connecter(ID, MDP)
    await s.actualiser()
    faux.edt.mockResolvedValueOnce([{ id: 900, start_date: '2027-01-11 08:00', end_date: '2027-01-11 09:00', matiere: 'SVT' }])
    const cours = await s.edt('2027-01-11', '2027-01-17')
    expect(cours?.map((c) => c.id)).toEqual(['c-900'])
    expect(s.donnees()?.edt).toHaveLength(4)
  })

  it('dates invalides ou période trop longue : null', async () => {
    const s = service()
    expect(await s.edt('2026-13-01', '2026-12-31')).toBeNull()
    expect(await s.edt('2026-12-31', '2026-12-01')).toBeNull()
    expect(await s.edt('2026-01-01', '2026-12-31')).toBeNull()
    expect(await s.edt(1, 2)).toBeNull()
  })
})

describe('déconnexion et fichiers', () => {
  it('déconnecter : oubli total (fichiers, client, état)', async () => {
    const s = service()
    await s.connecter(ID, MDP)
    await s.actualiser()
    const e = s.deconnecter()
    expect(e).toMatchObject({ phase: 'non_configure', compte: null, derniereMaj: null })
    expect(readdirSync(dossier)).toEqual([])
    expect(faux.oublier).toHaveBeenCalled()
    expect(s.donnees()).toBeNull()
    expect(retraits).toBe(1) // les actualités École Directe partent avec le compte
  })

  it('identifiants illisibles (autre profil Windows) : CAR-613', () => {
    writeFileSync(join(dossier, 'ecoledirecte-compte.chiffre'), 'pas chiffré')
    expect(service().etat()).toMatchObject({ phase: 'erreur', erreur: { code: 'CAR-613' } })
    expect(journal.some(([c]) => c === 'CAR-613')).toBe(true)
  })

  it('tous les codes utilisés existent dans l’index', () => {
    for (const e of Object.values(ERREURS)) expect(estCodeCartable(e.code), e.code).toBe(true)
    for (const c of ['CAR-602', 'CAR-617', 'CAR-619', 'CAR-620']) expect(estCodeCartable(c), c).toBe(true)
  })
})

describe('v2 : corrections de la relecture', () => {
  it('ED 1 : déconnecter pendant qu’une lecture lointaine attend en file → aucune reconnexion, rien de rendu', async () => {
    const s = service()
    await s.connecter(ID, MDP)
    let lacher!: () => void
    faux.notes.mockImplementationOnce(() => new Promise((r) => (lacher = () => r(structuredClone(NOTES)))))
    faux.connexion.mockClear()
    const p1 = s.actualiser()
    await new Promise((r) => setTimeout(r, 0))
    const p2 = s.edt('2027-02-01', '2027-02-07')
    await new Promise((r) => setTimeout(r, 0))
    s.deconnecter()
    lacher()
    expect((await p1).ok).toBe(false)
    expect(await p2).toBeNull()
    expect(faux.connexion).not.toHaveBeenCalled()
    expect(faux.edt).not.toHaveBeenCalled()
    expect(readdirSync(dossier)).toEqual([])
  })

  it('ED 1 : session perdue pendant une lecture lointaine puis identifiants effacés → pas de repli sur l’ancien', async () => {
    const s = service()
    await s.connecter(ID, MDP)
    faux.edt.mockImplementationOnce(async () => {
      s.deconnecter()
      return {}
    })
    faux.connexion.mockClear()
    expect(await s.edt('2027-02-01', '2027-02-07')).toBeNull()
    expect(faux.connexion).not.toHaveBeenCalled()
  })

  it('ED 2 : changer de compte efface la copie et les actualités de l’ancien ; premier chargement sans actualités', async () => {
    const s = service()
    await s.connecter('ancien.compte', 'mdp-ancien')
    await s.actualiser()
    expect(s.donnees()).not.toBeNull()
    faux.connexion.mockImplementation(async () => ({ nom: 'Autre ELEVE', classe: 'X', etablissement: 'Y' }))
    const e = await s.connecter('nouveau.compte', 'mdp-nouveau')
    expect(e).toMatchObject({ phase: 'connecte', compte: { nom: 'Autre ELEVE' }, derniereMaj: null })
    expect(s.donnees()).toBeNull()
    expect(existsSync(join(dossier, 'ecoledirecte-cache.chiffre'))).toBe(false)
    expect(retraits).toBe(1)
    faux.notes.mockImplementation(async () => ({ ...structuredClone(NOTES), notes: [{ ...NOTE_NOUVELLE, id: 900 }] }))
    expect((await s.actualiser()).ok).toBe(true)
    expect(actualites).toEqual([])
  })

  it('ED 2 : même compte reconnecté → copie et actualités gardées', async () => {
    const s = service()
    await s.connecter(ID, MDP)
    await s.actualiser()
    await s.connecter(ID, MDP)
    expect(s.donnees()).not.toBeNull()
    expect(retraits).toBe(0)
  })

  it('ED 2 : nouveau compte refusé → l’ancien compte et sa copie restent', async () => {
    const s = service()
    await s.connecter(ID, MDP)
    await s.actualiser()
    faux.connexion.mockRejectedValueOnce(new ErreurClientED('identifiants', 'refusés'))
    expect((await s.connecter('autre.compte', 'faux')).erreur?.code).toBe('CAR-605')
    expect(s.donnees()).not.toBeNull()
    expect(retraits).toBe(0)
    // Le refus porte sur l'autre compte : les identifiants enregistrés ne sont pas marqués refusés.
    expect(service().etat()).toMatchObject({ phase: 'connecte', erreur: null })
  })

  it('ED 3 : mot de passe refusé à la reconnexion auto → mémorisé, plus aucune requête, même après redémarrage', async () => {
    const s = service()
    await s.connecter(ID, MDP)
    await s.actualiser()
    maintenant = new Date(2026, 11, 21, 12)
    faux.notes.mockResolvedValueOnce({}) // jeton expiré
    faux.connexion.mockRejectedValue(new ErreurClientED('identifiants', 'refusés'))
    expect(await s.actualiser()).toEqual({ ok: false, erreur: ERREURS.identifiants })
    expect(s.etat()).toMatchObject({ phase: 'erreur', erreur: { code: 'CAR-605' } })
    const n = faux.connexion.mock.calls.length
    expect(await s.actualiser()).toEqual({ ok: false, erreur: ERREURS.identifiants })
    expect((await s.edt('2026-12-21', '2026-12-27'))?.length).toBe(3) // repli sur le cache, sans réseau
    expect(await s.edt('2027-02-01', '2027-02-07')).toEqual([]) // rien du cache pour cette période, sans réseau
    expect(faux.connexion.mock.calls.length).toBe(n)

    // Redémarrage : toujours en erreur, aucune requête.
    const s2 = service()
    expect(s2.etat()).toMatchObject({ phase: 'erreur', erreur: { code: 'CAR-605' } })
    expect(s2.annuler()).toMatchObject({ phase: 'erreur', erreur: { code: 'CAR-605' } })
    expect((await s2.actualiser()).ok).toBe(false)
    expect(faux.connexion.mock.calls.length).toBe(n)
    sansSecret()

    // Nouveau « Se connecter » accepté : refus oublié.
    faux.connexion.mockImplementation(async () => compteDe(COMPTE_ELEVE))
    expect(await s2.connecter(ID, 'nouveau-mot-de-passe')).toMatchObject({ phase: 'connecte', erreur: null })
    expect(service().etat()).toMatchObject({ phase: 'connecte', erreur: null })
    expect((await s2.actualiser()).ok).toBe(true)
  })

  it('ED 3 : compte refusé par École Directe (CAR-618) et double auth reposée (CAR-607) aussi mémorisés', async () => {
    const s = service()
    await s.connecter(ID, MDP)
    const s2 = service()
    faux.connexion.mockRejectedValueOnce(new ErreurClientED('refus', 'sans session'))
    const r = await s2.actualiser()
    expect(r.ok ? null : r.erreur.code).toBe('CAR-618')
    expect(service().etat().erreur?.code).toBe('CAR-618')
  })

  it('emploi du temps lointain gardé 30 min en mémoire, oublié à la déconnexion', async () => {
    const s = service()
    await s.connecter(ID, MDP)
    faux.edt.mockResolvedValue([{ id: 900, start_date: '2027-02-01 08:00', end_date: '2027-02-01 09:00', matiere: 'SVT' }])
    await s.edt('2027-02-01', '2027-02-07')
    await s.edt('2027-02-01', '2027-02-07')
    expect(faux.edt).toHaveBeenCalledTimes(1)
    maintenant = new Date(2026, 11, 21, 8, 1)
    await s.edt('2027-02-01', '2027-02-07')
    expect(faux.edt).toHaveBeenCalledTimes(2)
    s.deconnecter()
    expect(await s.edt('2027-02-01', '2027-02-07')).toBeNull()
  })

  it('double auth exigée pendant une lecture lointaine : question posée, repli sans erreur', async () => {
    const s = service()
    await s.connecter(ID, MDP)
    await s.actualiser()
    faux.edt.mockResolvedValueOnce({})
    faux.connexion.mockRejectedValueOnce(deuxFA())
    expect(await s.edt('2027-02-01', '2027-02-07')).toEqual([])
    expect(s.etat()).toMatchObject({ phase: 'double_auth', erreur: { code: 'CAR-615' } })
  })
})
