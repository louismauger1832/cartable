/**
 * Réponses d'exemple du contrat `GET /v2/cartable` (version 1), pour les tests uniquement.
 * Valeurs fictives : aucune adresse, aucun nom de machine réel.
 */

export function reponseOk(): Record<string, unknown> {
  return {
    version: 1,
    horodatage: '2026-12-10T22:03:00Z',
    duree_mesure_ms: 382,
    etat: 'ok',
    problemes: [],
    batterie: {
      pourcent: 87,
      secteur: false,
      etat: 'decharge',
      energie_wh: 46.9,
      energie_pleine_wh: 53.31,
      puissance_w: 2.71,
      maintien: { mode: 'maintien', bas: 60, haut: 90, phase: 'charge arrêtée, reprise à 60 %' }
    },
    services: [
      { nom: 'devis', actif: true, etat_brut: 'active' },
      { nom: 'cloud-gardien', actif: true, etat_brut: 'active' }
    ],
    sites: [
      { id: 'devis', nom: 'Serveur de devis', url: 'https://devis.exemple.invalid', code: 200, ms: 279, ok: true, pastille: 'normal' },
      { id: 'orbit', nom: 'Orbit', url: 'https://orbit.exemple.invalid', code: null, ms: null, ok: false, pastille: 'modif' }
    ],
    systeme: { cpu: 12.5, ram: 25.6, disque: 21.8, uptime_s: 114679, temperature_c: 39.0, conso_w: 2.7 }
  }
}

export function reponseAlerte(): Record<string, unknown> {
  const r = reponseOk()
  r.etat = 'alerte'
  r.problemes = ['nginx arrêté', 'Batterie à 18 % sur batterie']
  r.services = [
    { nom: 'nginx', actif: false, etat_brut: 'failed' },
    { nom: 'devis', actif: true, etat_brut: 'active' }
  ]
  return r
}

/** Toutes les sondes en échec : null partout où le contrat le permet. */
export function reponseSondesEnEchec(): Record<string, unknown> {
  return {
    version: 1,
    horodatage: '2026-12-10T22:03:00.123Z',
    duree_mesure_ms: null,
    etat: 'ok',
    problemes: [],
    batterie: null,
    services: null,
    sites: null,
    systeme: null
  }
}
