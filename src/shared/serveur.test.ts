import { describe, expect, it } from 'vitest'
import {
  bornerFrequence,
  estSiteAnnonce,
  formaterMs,
  formaterPourcent,
  formaterUnite,
  formaterUptime,
  fractionJauge,
  libelleEncart,
  libellePastille,
  majuscule,
  phraseEchecs,
  tonSite
} from './serveur'

describe('formaterUptime', () => {
  it('rend une durée lisible', () => {
    expect(formaterUptime(114679)).toBe('1 j 7 h')
    expect(formaterUptime(86400)).toBe('1 j')
    expect(formaterUptime(3 * 3600 + 12 * 60 + 5)).toBe('3 h 12 min')
    expect(formaterUptime(7200)).toBe('2 h')
    expect(formaterUptime(240)).toBe('4 min')
    expect(formaterUptime(12.7)).toBe('12 s')
    expect(formaterUptime(0)).toBe('0 s')
  })
  it('tiret si la sonde a échoué', () => {
    expect(formaterUptime(null)).toBe('—')
    expect(formaterUptime(-5)).toBe('—')
    expect(formaterUptime(Number.NaN)).toBe('—')
  })
})

describe('formaterPourcent / formaterUnite / formaterMs', () => {
  it('pourcentages à la française, à 0,1 près', () => {
    expect(formaterPourcent(12.5)).toBe('12,5 %')
    expect(formaterPourcent(87)).toBe('87 %')
    expect(formaterPourcent(25.649)).toBe('25,6 %')
    expect(formaterPourcent(null)).toBe('—')
  })
  it('unités', () => {
    expect(formaterUnite(2.71, 'W')).toBe('2,7 W')
    expect(formaterUnite(39.0, '°C')).toBe('39 °C')
    expect(formaterUnite(53.31, 'Wh')).toBe('53,3 Wh')
    expect(formaterUnite(1234.5, 'Wh')).toBe('1234,5 Wh')
    expect(formaterUnite(null, 'W')).toBe('—')
  })
  it('temps de réponse', () => {
    expect(formaterMs(279)).toBe('279 ms')
    expect(formaterMs(1240)).toBe('1,2 s')
    expect(formaterMs(null)).toBe('—')
  })
})

describe('fractionJauge', () => {
  it('borne entre 0 et 1', () => {
    expect(fractionJauge(25)).toBe(0.25)
    expect(fractionJauge(140)).toBe(1)
    expect(fractionJauge(-3)).toBe(0)
    expect(fractionJauge(null)).toBe(0)
  })
})

describe('bornerFrequence', () => {
  it('30 s par défaut, réglable de 10 à 300 s', () => {
    expect(bornerFrequence(undefined)).toBe(30)
    expect(bornerFrequence('abc')).toBe(30)
    expect(bornerFrequence(5)).toBe(10)
    expect(bornerFrequence(1000)).toBe(300)
    expect(bornerFrequence(45.4)).toBe(45)
  })
})

describe('sites', () => {
  it('cas annoncés affichés à part, jamais en panne', () => {
    for (const p of ['modif', 'relance', 'gardien', 'eteint']) {
      expect(estSiteAnnonce({ pastille: p })).toBe(true)
      expect(tonSite({ ok: false, pastille: p })).toBe('annonce')
    }
    expect(tonSite({ ok: true, pastille: 'normal' })).toBe('ok')
    expect(tonSite({ ok: false, pastille: 'normal' })).toBe('panne')
    expect(libellePastille('eteint')).toBe('Éteint par Louis')
    expect(libellePastille('nouvelle')).toBe('nouvelle')
  })
})

describe('libelleEncart', () => {
  it('donne le texte de chaque état', () => {
    expect(libelleEncart({ etat: 'ok', donnees: null }).detail).toBe('Tout va bien')
    expect(libelleEncart({ etat: 'inconnu', donnees: null }).detail).toBe('Configurer le serveur')
    expect(libelleEncart({ etat: 'jeton_refuse', donnees: null }).detail).toBe('Jeton refusé')
    expect(libelleEncart({ etat: 'hors_reseau', donnees: null }).titre).toBe('Hors du tailnet')
    expect(libelleEncart({ etat: 'hors_tension', donnees: null }).detail).toBe('Hors tension')
  })
})

describe('textes d’échec', () => {
  it('phraseEchecs reprend la vraie cause', () => {
    expect(phraseEchecs(3, 'réponse HTTP 500')).toBe('3 essais en échec : réponse HTTP 500')
    expect(phraseEchecs(1, 'délai de 5 s dépassé')).toBe('1 essai en échec : délai de 5 s dépassé')
    expect(phraseEchecs(2, null)).toBe('2 essais en échec')
  })
  it('majuscule', () => {
    expect(majuscule('réponse HTTP 500')).toBe('Réponse HTTP 500')
    expect(majuscule('')).toBe('')
  })
  it('encart rouge : « Hors tension » seulement sans réponse', () => {
    expect(libelleEncart({ etat: 'hors_tension', donnees: null, erreurSansReponse: true }).detail).toBe('Hors tension')
    expect(libelleEncart({ etat: 'hors_tension', donnees: null, erreurSansReponse: false }).detail).toBe('Réponses en échec')
  })
})

describe('site illisible (J5c)', () => {
  it('ok illisible : ton « inconnu » ; pastille inconnue : libellé neutre, jamais annoncée', () => {
    expect(tonSite({ ok: null, pastille: 'normal' })).toBe('inconnu')
    expect(tonSite({ ok: true, pastille: 'inconnue' })).toBe('ok')
    expect(tonSite({ ok: false, pastille: 'inconnue' })).toBe('panne')
    expect(tonSite({ ok: null, pastille: 'modif' })).toBe('annonce')
    expect(libellePastille('inconnue')).toBe('Pastille inconnue')
  })
})
