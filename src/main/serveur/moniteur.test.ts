import { describe, expect, it } from 'vitest'
import type { InstantaneServeur, ReponseCartable } from '../../shared/serveur'
import type { ResultatRequete } from './client'
import type { Notif } from './etat'
import { creerMoniteur, type ConfigMoniteur } from './moniteur'
import { reponseAlerte, reponseOk } from './contrat.exemple'

const ok = reponseOk() as unknown as ReponseCartable
const alerte = reponseAlerte() as unknown as ReponseCartable

function banc(config: Partial<ConfigMoniteur> = {}) {
  const etat = {
    config: { adresse: 'http://hote:8000', jeton: 'jeton', frequenceS: 30, ...config } as ConfigMoniteur,
    tailnet: true,
    reponses: [] as ResultatRequete[],
    appels: 0,
    publies: [] as InstantaneServeur[],
    notifs: [] as Notif[]
  }
  const moniteur = creerMoniteur({
    lireConfig: () => etat.config,
    surTailnet: () => etat.tailnet,
    interroger: async () => {
      etat.appels++
      return etat.reponses.shift() ?? { type: 'echec', message: 'pas de réponse', sansReponse: true, codeErreur: 'CAR-115', ms: 0 }
    },
    publier: (i) => etat.publies.push(i),
    notifier: (n) => etat.notifs.push(n),
    maintenant: () => new Date('2026-12-11T10:00:00Z')
  })
  return { etat, moniteur }
}

const succes = (donnees: ReponseCartable): ResultatRequete => ({ type: 'succes', donnees, ms: 42, ignores: [], corrections: [] })
const echec: ResultatRequete = { type: 'echec', message: 'délai de 5 s dépassé', sansReponse: true, codeErreur: 'CAR-110', ms: 5000 }
const http500: ResultatRequete = { type: 'echec', message: 'réponse HTTP 500', sansReponse: false, code: 500, codeErreur: 'CAR-120', ms: 8 }
const illisible: ResultatRequete = { type: 'echec', message: 'réponse illisible (JSON mal formé)', sansReponse: false, code: 200, codeErreur: 'CAR-122', ms: 8 }
const refusee: ResultatRequete = { type: 'echec', message: 'connexion refusée', sansReponse: true, codeErreur: 'CAR-111', ms: 2 }

describe('moniteur', () => {
  it('non configuré : « inconnu » sans interroger', async () => {
    const { etat, moniteur } = banc({ jeton: null })
    expect(moniteur.instantane().etat).toBe('inconnu')
    const i = await moniteur.verifier()
    expect(i.etat).toBe('inconnu')
    expect(etat.appels).toBe(0)
  })

  it('hors du tailnet : « hors_reseau » sans interroger le serveur', async () => {
    const { etat, moniteur } = banc()
    etat.tailnet = false
    const i = await moniteur.verifier()
    expect(i.etat).toBe('hors_reseau')
    expect(etat.appels).toBe(0)
  })

  it('succès : données, heure et durée gardées ; premier état sans notification', async () => {
    const { etat, moniteur } = banc()
    expect(moniteur.instantane().etat).toBe('attente')
    etat.reponses.push(succes(ok))
    const i = await moniteur.verifier()
    expect(i).toMatchObject({ etat: 'ok', echecs: 0, enCours: false, dureeRequeteMs: 42, erreur: null })
    expect(i.derniereReponse).toBe('2026-12-11T10:00:00.000Z')
    expect(etat.notifs).toHaveLength(0)
  })

  it('notifie orange, rouge (3 échecs), Tailscale coupé, retour au vert', async () => {
    const { etat, moniteur } = banc()
    etat.reponses.push(succes(ok), succes(alerte), echec, echec, echec)
    await moniteur.verifier()
    await moniteur.verifier()
    expect(etat.notifs.at(-1)?.titre).toBe('Serveur : un problème à voir')
    await moniteur.verifier()
    const apresDeux = await moniteur.verifier()
    expect(apresDeux).toMatchObject({ etat: 'alerte', echecs: 2, erreur: 'délai de 5 s dépassé', erreurSansReponse: true })
    expect(apresDeux.donnees?.etat).toBe('alerte') // dernières données gardées pour le panneau
    expect((await moniteur.verifier()).etat).toBe('hors_tension')
    expect(etat.notifs.at(-1)?.titre).toBe('Serveur : hors tension')
    etat.tailnet = false
    await moniteur.verifier()
    expect(etat.notifs.at(-1)?.titre).toBe('Tailscale coupé')
    etat.tailnet = true
    etat.reponses.push(succes(ok))
    await moniteur.verifier()
    expect(etat.notifs.map((n) => n.titre)).toEqual([
      'Serveur : un problème à voir',
      'Serveur : hors tension',
      'Tailscale coupé',
      'Serveur : retour au vert'
    ])
  })

  it('401 / 403 : « jeton_refuse », pas de rouge, pas de notification', async () => {
    const { etat, moniteur } = banc()
    etat.reponses.push(succes(ok), { type: 'refus', code: 401, ms: 3 }, { type: 'refus', code: 403, ms: 3 }, { type: 'refus', code: 401, ms: 3 })
    await moniteur.verifier()
    for (let n = 0; n < 3; n++) await moniteur.verifier()
    expect(moniteur.instantane()).toMatchObject({ etat: 'jeton_refuse', echecs: 0, erreur: 'jeton refusé (HTTP 401)' })
    expect(etat.notifs).toHaveLength(0)
  })

  it('une seule interrogation à la fois', async () => {
    const { etat, moniteur } = banc()
    etat.reponses.push(succes(ok))
    const [a, b] = await Promise.all([moniteur.verifier(), moniteur.verifier()])
    expect(a).toBe(b)
    expect(etat.appels).toBe(1)
  })

  it('reconfigurer : oublie l’état précédent sans notifier', async () => {
    const { etat, moniteur } = banc()
    etat.reponses.push(succes(alerte), succes(ok))
    await moniteur.verifier()
    await moniteur.reconfigurer()
    expect(moniteur.instantane().etat).toBe('ok')
    expect(etat.notifs).toHaveLength(0)
  })

  it('rouge par 3 × HTTP 500 : la notification donne la vraie cause, pas « aucune réponse »', async () => {
    const { etat, moniteur } = banc()
    etat.reponses.push(succes(ok), http500, http500, http500)
    for (let n = 0; n < 4; n++) await moniteur.verifier()
    expect(moniteur.instantane()).toMatchObject({ etat: 'hors_tension', echecs: 3, erreur: 'réponse HTTP 500', erreurSansReponse: false })
    const notif = etat.notifs.at(-1)
    expect(notif?.titre).toBe('Serveur : réponses en échec')
    expect(notif?.corps).toBe('3 essais en échec : réponse HTTP 500.')
    expect(notif?.corps).toContain('HTTP 500')
    expect(notif?.corps).not.toMatch(/aucune réponse|ne répond plus/i)
  })

  it('rouge par réponse illisible : cause « réponse illisible »', async () => {
    const { etat, moniteur } = banc()
    etat.reponses.push(succes(ok), illisible, illisible, illisible)
    for (let n = 0; n < 4; n++) await moniteur.verifier()
    expect(etat.notifs.at(-1)?.corps).toBe('3 essais en échec : réponse illisible (JSON mal formé).')
  })

  it('rouge par délai dépassé ou connexion refusée : « ne répond plus » + la cause', async () => {
    const delai = banc()
    delai.etat.reponses.push(succes(ok), echec, echec, echec)
    for (let n = 0; n < 4; n++) await delai.moniteur.verifier()
    expect(delai.etat.notifs.at(-1)).toEqual({
      titre: 'Serveur : hors tension',
      corps: 'Le serveur ne répond plus (3 essais en échec : délai de 5 s dépassé).'
    })
    const refus = banc()
    refus.etat.reponses.push(succes(ok), http500, http500, refusee)
    for (let n = 0; n < 4; n++) await refus.moniteur.verifier()
    // C'est la DERNIÈRE cause qui compte.
    expect(refus.etat.notifs.at(-1)?.corps).toBe('Le serveur ne répond plus (3 essais en échec : connexion refusée).')
  })

  it('une réponse valide efface la cause d’échec', async () => {
    const { etat, moniteur } = banc()
    etat.reponses.push(http500, succes(ok))
    await moniteur.verifier()
    expect(moniteur.instantane()).toMatchObject({ erreur: 'réponse HTTP 500', erreurSansReponse: false })
    await moniteur.verifier()
    expect(moniteur.instantane()).toMatchObject({ erreur: null, erreurSansReponse: false, echecs: 0 })
  })

  it('replanifier : nouvelle fréquence publiée sans requête supplémentaire', async () => {
    const { etat, moniteur } = banc()
    etat.reponses.push(succes(ok))
    await moniteur.verifier()
    etat.config = { ...etat.config, frequenceS: 120 }
    moniteur.replanifier()
    expect(moniteur.instantane().frequenceS).toBe(120)
    expect(etat.appels).toBe(1)
  })

  it('fréquence changée pendant une requête : appliquée dès la fin de celle-ci', async () => {
    const { etat, moniteur } = banc()
    etat.reponses.push(succes(ok))
    const promesse = moniteur.verifier()
    etat.config = { ...etat.config, frequenceS: 60 }
    moniteur.replanifier()
    await promesse
    expect(moniteur.instantane().frequenceS).toBe(60)
  })

  it('codes (J5c) : cause du dernier échec gardée, effacée par une réussite ; avertissements de la réponse transmis', async () => {
    const { etat, moniteur } = banc()
    etat.reponses.push(http500)
    let i = await moniteur.verifier()
    expect(i.codeErreur).toBe('CAR-120')
    etat.reponses.push({ type: 'succes', donnees: ok, ms: 3, ignores: ['sites[4].pastille : texte attendu (null), rendue inconnue'], corrections: ['systeme.cpu'] })
    i = await moniteur.verifier()
    expect(i.codeErreur).toBeNull()
    expect(i.avertissements).toEqual(['sites[4].pastille : texte attendu (null), rendue inconnue'])
    etat.reponses.push({ type: 'refus', code: 401, ms: 1 })
    i = await moniteur.verifier()
    expect(i.codeErreur).toBe('CAR-130')
    etat.tailnet = false
    i = await moniteur.verifier()
    expect(i.codeErreur).toBe('CAR-131')
  })
})
