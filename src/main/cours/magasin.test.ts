import { describe, expect, it } from 'vitest'
import { VERSION_CACHE_COURS, type CacheCours, type DonneesCours } from '../../shared/cours'
import type { ErreurAffichee } from '../../shared/connecteurs'
import { ErreurGoogle } from '../connecteurs/google/erreurs'
import { doitEffacerCache, resultatAcceptable } from './garde'
import { MagasinCours } from './magasin'
import { avecReessaiQuota } from './recuperation'
import type { SituationGoogle } from './garde'

const COMPTE = 'eleve@lycee.example'
const AUTRE = 'autre@lycee.example'

function donnees(nom: string): DonneesCours {
  return {
    matieres: [{ id: 'm1', nom, section: null, couleur: '#6b8fd6', lien: 'https://classroom.google.com/c/AAA', professeurs: [] }],
    devoirs: [
      {
        id: 'd1',
        matiereId: 'm1',
        titre: 'DM',
        description: '',
        echeance: null,
        echeanceHeure: false,
        creation: 0,
        miseAJour: 0,
        genre: 'devoir',
        points: null,
        themeId: null,
        piecesJointes: [{ type: 'drive', titre: 'a.pdf', url: 'https://drive.google.com/open?id=1abcdefghijk', driveId: '1abcdefghijk' }],
        lien: null,
        rendu: null
      }
    ],
    supports: [],
    themes: []
  }
}

const cacheDe = (compte: string | null): CacheCours => ({ version: VERSION_CACHE_COURS, compte, misAJour: 1, donnees: donnees('Maths'), couleurs: { m1: 0 } })

/** Faux environnement : Google, disque (fichier en mémoire), récupération pilotée à la main. */
function banc(options: { disque?: CacheCours | null; g?: SituationGoogle } = {}) {
  const env = {
    g: options.g ?? ({ phase: 'connecte', compte: COMPTE } as SituationGoogle),
    fichier: options.disque ?? (null as CacheCours | null),
    ecritures: 0,
    effacements: 0,
    /** Résout la récupération en cours. */
    terminer: null as null | ((d: DonneesCours) => void),
    echouer: null as null | ((e: unknown) => void),
    lenteurEcriture: null as null | Promise<void>
  }
  const magasin = new MagasinCours({
    situation: () => env.g,
    recuperer: () =>
      new Promise((ok, ko) => {
        env.terminer = (d) => ok({ donnees: d, couleurs: { m1: 0 }, avertissements: [] })
        env.echouer = ko
      }),
    lireDisque: async () => env.fichier,
    ecrireDisque: async (c) => {
      if (env.lenteurEcriture) await env.lenteurEcriture
      env.ecritures++
      env.fichier = c
    },
    effacerDisque: async () => {
      env.effacements++
      env.fichier = null
    },
    erreurAffichee: (e): ErreurAffichee => ({ code: 'reseau', titre: e instanceof Error ? e.message : 'erreur' }),
    maintenant: () => 1_000_000
  })
  return { env, magasin }
}

const attendreMicro = (): Promise<void> => new Promise((r) => setTimeout(r, 0))

describe('garde du cache', () => {
  it('doitEffacerCache : déconnexion, client oublié, autre compte', () => {
    expect(doitEffacerCache({ phase: 'deconnecte', compte: COMPTE }, COMPTE)).toBe(true)
    expect(doitEffacerCache({ phase: 'non_configure', compte: null }, null)).toBe(true)
    expect(doitEffacerCache({ phase: 'connecte', compte: AUTRE }, COMPTE)).toBe(true)
    expect(doitEffacerCache({ phase: 'connecte', compte: COMPTE }, COMPTE)).toBe(false)
    // Erreur passagère (jeton expiré) ou connexion en cours : le cache reste affiché.
    expect(doitEffacerCache({ phase: 'erreur', compte: COMPTE }, COMPTE)).toBe(false)
    expect(doitEffacerCache({ phase: 'connexion', compte: COMPTE }, COMPTE)).toBe(false)
  })

  it('resultatAcceptable : connecté, même compte, même génération', () => {
    const jeton = { generation: 3, compte: COMPTE }
    expect(resultatAcceptable(jeton, 3, { phase: 'connecte', compte: COMPTE })).toBe(true)
    expect(resultatAcceptable(jeton, 4, { phase: 'connecte', compte: COMPTE })).toBe(false)
    expect(resultatAcceptable(jeton, 3, { phase: 'deconnecte', compte: COMPTE })).toBe(false)
    expect(resultatAcceptable(jeton, 3, { phase: 'connecte', compte: AUTRE })).toBe(false)
  })
})

describe('magasin de Cours', () => {
  it('actualisation normale : mémoire, liste blanche et disque', async () => {
    const { env, magasin } = banc()
    const p = magasin.actualiser(true)
    env.terminer!(donnees('Maths'))
    await p
    await magasin.attendreDisque()
    expect(magasin.donneesVisibles()?.matieres[0].nom).toBe('Maths')
    expect(magasin.driveConnu('1abcdefghijk')).toBe(true)
    expect(magasin.lienConnu('https://classroom.google.com/c/AAA')).toBe(true)
    expect(env.ecritures).toBe(1)
    expect(env.fichier?.compte).toBe(COMPTE)
  })

  it('déconnexion : fichier, mémoire et liste blanche effacés', async () => {
    const { env, magasin } = banc({ disque: cacheDe(COMPTE) })
    await magasin.charger()
    expect(magasin.donneesVisibles()).not.toBeNull()
    const avant = env.g
    env.g = { phase: 'deconnecte', compte: COMPTE }
    expect(magasin.surGoogle(avant, env.g)).toBe(false)
    await magasin.attendreDisque()
    expect(env.fichier).toBeNull()
    expect(env.effacements).toBe(1)
    // Reconnexion au même compte : plus rien en mémoire (le cache ne revient pas).
    env.g = { phase: 'connecte', compte: COMPTE }
    expect(magasin.donneesVisibles()).toBeNull()
    expect(magasin.driveConnu('1abcdefghijk')).toBe(false)
    expect(magasin.lienConnu('https://classroom.google.com/c/AAA')).toBe(false)
  })

  it('déconnexion PENDANT l’actualisation : rien n’est enregistré, ni en mémoire ni sur le disque', async () => {
    const { env, magasin } = banc()
    const p = magasin.actualiser(true)
    const avant = env.g
    env.g = { phase: 'deconnecte', compte: COMPTE }
    magasin.surGoogle(avant, env.g)
    env.terminer!(donnees('Maths'))
    await p
    await magasin.attendreDisque()
    expect(env.ecritures).toBe(0)
    expect(env.fichier).toBeNull()
    // Même si Google est reconnecté avant la fin d'une actualisation commencée avant la déconnexion.
    env.g = { phase: 'connecte', compte: COMPTE }
    expect(magasin.donneesVisibles()).toBeNull()
  })

  it('déconnexion puis reconnexion au même compte pendant l’actualisation : résultat abandonné (génération)', async () => {
    const { env, magasin } = banc()
    const p = magasin.actualiser(true)
    magasin.surGoogle(env.g, { phase: 'deconnecte', compte: COMPTE })
    magasin.surGoogle({ phase: 'deconnecte', compte: COMPTE }, { phase: 'connecte', compte: COMPTE })
    env.terminer!(donnees('Maths'))
    await p
    await magasin.attendreDisque()
    expect(env.ecritures).toBe(0)
    expect(magasin.donneesVisibles()).toBeNull()
  })

  it('changement de compte pendant l’actualisation : rien n’est écrit, le cache de l’ancien compte est effacé', async () => {
    const { env, magasin } = banc({ disque: cacheDe(COMPTE) })
    await magasin.charger()
    const p = magasin.actualiser(true)
    const avant = env.g
    env.g = { phase: 'connecte', compte: AUTRE }
    expect(magasin.surGoogle(avant, env.g)).toBe(true)
    env.terminer!(donnees('Données de l’ancien compte'))
    await p
    await magasin.attendreDisque()
    expect(env.ecritures).toBe(0)
    expect(env.fichier).toBeNull()
    expect(magasin.donneesVisibles()).toBeNull()
  })

  it('déconnexion pendant l’écriture du disque : le fichier est effacé après (jamais recréé)', async () => {
    const { env, magasin } = banc()
    let liberer!: () => void
    env.lenteurEcriture = new Promise((r) => (liberer = r))
    const p = magasin.actualiser(true)
    env.terminer!(donnees('Maths'))
    await p
    await attendreMicro()
    // L'écriture a commencé (bloquée) ; la déconnexion arrive.
    const avant = env.g
    env.g = { phase: 'deconnecte', compte: COMPTE }
    magasin.surGoogle(avant, env.g)
    liberer()
    await magasin.attendreDisque()
    expect(env.fichier).toBeNull()
    expect(env.effacements).toBe(1)
  })

  it('erreur d’une actualisation devenue caduque : pas affichée', async () => {
    const { env, magasin } = banc()
    const p = magasin.actualiser(true)
    magasin.surGoogle(env.g, { phase: 'deconnecte', compte: COMPTE })
    env.echouer!(new Error('réseau'))
    await p
    expect(magasin.erreur).toBeNull()
  })

  it('cache du disque d’un autre compte au démarrage : effacé, pas chargé', async () => {
    const { env, magasin } = banc({ disque: cacheDe(AUTRE) })
    await magasin.charger()
    await magasin.attendreDisque()
    expect(magasin.donneesVisibles()).toBeNull()
    expect(env.fichier).toBeNull()
  })

  it('jeton expiré (phase erreur) : le cache reste affiché', async () => {
    const { env, magasin } = banc({ disque: cacheDe(COMPTE) })
    await magasin.charger()
    const avant = env.g
    env.g = { phase: 'erreur', compte: COMPTE }
    magasin.surGoogle(avant, env.g)
    await magasin.attendreDisque()
    expect(magasin.donneesVisibles()).not.toBeNull()
    expect(env.effacements).toBe(0)
  })

  it('données récentes : pas de nouvelle requête sans « forcer »', async () => {
    const { env, magasin } = banc({ disque: { ...cacheDe(COMPTE), misAJour: 1_000_000 - 30_000 } })
    await magasin.charger()
    await magasin.actualiser(false)
    expect(env.terminer).toBeNull()
  })
})

describe('nouvel essai après un 429', () => {
  it('un seul nouvel essai après une pause, puis l’erreur remonte', async () => {
    const pauses: number[] = []
    let n = 0
    const r = await avecReessaiQuota(
      async () => {
        if (++n === 1) throw new ErreurGoogle('quota', { statut: 429 })
        return 'ok'
      },
      async (ms) => void pauses.push(ms)
    )
    expect(r).toBe('ok')
    expect(pauses).toEqual([1500])

    n = 0
    await expect(
      avecReessaiQuota(async () => {
        n++
        throw new ErreurGoogle('quota', { statut: 429 })
      }, async () => {})
    ).rejects.toMatchObject({ code: 'quota' })
    expect(n).toBe(2)
  })

  it('les autres erreurs ne sont pas réessayées', async () => {
    let n = 0
    await expect(
      avecReessaiQuota(async () => {
        n++
        throw new ErreurGoogle('permission', { statut: 403 })
      }, async () => {})
    ).rejects.toMatchObject({ code: 'permission' })
    expect(n).toBe(1)
  })
})
