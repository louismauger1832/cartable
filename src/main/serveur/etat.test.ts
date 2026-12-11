import { describe, expect, it } from 'vitest'
import { ETAT_INITIAL, decisionNotification, reduire, texteNotification, type EtatCalcul, type Evenement } from './etat'

const succes = (etat: 'ok' | 'alerte'): Evenement => ({ type: 'succes', donnees: { etat } })
const echec: Evenement = { type: 'echec' }

function suite(evenements: Evenement[], depart: EtatCalcul = ETAT_INITIAL): EtatCalcul {
  return evenements.reduce(reduire, depart)
}

describe('reduire', () => {
  it('reprend l’état du serveur à chaque réponse', () => {
    expect(suite([succes('ok')])).toEqual({ etat: 'ok', echecs: 0 })
    expect(suite([succes('ok'), succes('alerte')])).toEqual({ etat: 'alerte', echecs: 0 })
  })

  it('passe au rouge seulement au 3e échec consécutif', () => {
    expect(suite([succes('ok'), echec])).toEqual({ etat: 'ok', echecs: 1 })
    expect(suite([succes('ok'), echec, echec])).toEqual({ etat: 'ok', echecs: 2 })
    expect(suite([succes('ok'), echec, echec, echec])).toEqual({ etat: 'hors_tension', echecs: 3 })
    expect(suite([succes('ok'), echec, echec, echec, echec]).etat).toBe('hors_tension')
  })

  it('une réponse remet le compteur à zéro', () => {
    expect(suite([echec, echec, succes('ok'), echec, echec])).toEqual({ etat: 'ok', echecs: 2 })
    expect(suite([echec, echec, echec, succes('alerte')])).toEqual({ etat: 'alerte', echecs: 0 })
  })

  it('garde l’orange pendant 1 ou 2 échecs', () => {
    expect(suite([succes('alerte'), echec, echec]).etat).toBe('alerte')
  })

  it('reste « attente » pendant les premiers échecs au démarrage', () => {
    expect(suite([echec]).etat).toBe('attente')
    expect(suite([echec, echec]).etat).toBe('attente')
    expect(suite([echec, echec, echec]).etat).toBe('hors_tension')
  })

  it('401 / 403 : jeton refusé, jamais rouge, compteur remis à zéro', () => {
    expect(suite([echec, echec, { type: 'refus' }])).toEqual({ etat: 'jeton_refuse', echecs: 0 })
    expect(suite([{ type: 'refus' }, { type: 'refus' }, { type: 'refus' }, { type: 'refus' }]).etat).toBe('jeton_refuse')
  })

  it('hors réseau : immédiat, sans compter d’échec', () => {
    expect(suite([succes('ok'), echec, echec, { type: 'hors_reseau' }])).toEqual({ etat: 'hors_reseau', echecs: 0 })
    // De retour sur le tailnet : il faut 3 nouveaux échecs avant le rouge.
    expect(suite([echec, echec, { type: 'hors_reseau' }, echec, echec]).etat).toBe('attente')
  })

  it('non configuré : gris, quel que soit l’état précédent', () => {
    expect(suite([succes('alerte'), { type: 'non_configure' }])).toEqual({ etat: 'inconnu', echecs: 0 })
  })
})

describe('decisionNotification', () => {
  it('ne notifie pas le premier état', () => {
    const d = decisionNotification(null, 'alerte', { problemes: ['nginx arrêté'] })
    expect(d).toEqual({ dernier: 'alerte', notif: null })
  })

  it('notifie chaque changement : orange, rouge, Tailscale coupé, retour au vert', () => {
    expect(decisionNotification('ok', 'alerte', { problemes: ['nginx arrêté', 'x'] }).notif).toEqual({
      titre: 'Serveur : un problème à voir',
      corps: 'nginx arrêté (+1)'
    })
    expect(decisionNotification('alerte', 'hors_tension').notif?.titre).toBe('Serveur : hors tension')
    expect(decisionNotification('ok', 'hors_reseau').notif?.titre).toBe('Tailscale coupé')
    expect(decisionNotification('hors_tension', 'ok').notif?.titre).toBe('Serveur : retour au vert')
  })

  it('ne renotifie pas le même état', () => {
    expect(decisionNotification('alerte', 'alerte', { problemes: ['autre'] }).notif).toBeNull()
  })

  it('ignore inconnu, attente et jeton refusé (référence inchangée)', () => {
    expect(decisionNotification('ok', 'jeton_refuse')).toEqual({ dernier: 'ok', notif: null })
    expect(decisionNotification('ok', 'attente')).toEqual({ dernier: 'ok', notif: null })
    expect(decisionNotification(null, 'inconnu')).toEqual({ dernier: null, notif: null })
    // ok → jeton refusé → ok : pas de « retour au vert ».
    expect(decisionNotification('ok', 'ok').notif).toBeNull()
  })

  it('rouge : titre et texte selon la vraie cause', () => {
    expect(texteNotification('hors_tension', { echecs: 3, erreur: 'réponse HTTP 500', sansReponse: false })).toEqual({
      titre: 'Serveur : réponses en échec',
      corps: '3 essais en échec : réponse HTTP 500.'
    })
    expect(texteNotification('hors_tension', { echecs: 3, erreur: 'délai de 5 s dépassé', sansReponse: true })).toEqual({
      titre: 'Serveur : hors tension',
      corps: 'Le serveur ne répond plus (3 essais en échec : délai de 5 s dépassé).'
    })
    expect(decisionNotification('ok', 'hors_tension', { echecs: 3, erreur: 'réponse illisible (JSON mal formé)', sansReponse: false }).notif?.corps).toBe(
      '3 essais en échec : réponse illisible (JSON mal formé).'
    )
  })
})
