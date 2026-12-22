import { describe, expect, it } from 'vitest'
import { brouiller, debrouiller, decider, empreinte, noterAppliques, noterLocaux, type Distant, type Local } from './fusion'

const COMPTE = { base: 'https://cloud.exemple', uid: 'eleve' }

describe('synchronisation des connecteurs', () => {
  it('PC 1 a une clé, le Nextcloud est vide : la clé part', () => {
    const local = noterLocaux({}, { wolfram: 'CLE-1' }, 1000)
    const d = decider(local, { wolfram: 'CLE-1' }, {})
    expect(d.appliquer).toEqual({})
    expect(d.envoyer).toEqual({ wolfram: { valeur: 'CLE-1', maj: 1000 } })
  })

  it('PC 2 n’a rien : il reçoit la clé, puis ne renvoie rien', () => {
    const distant: Distant = { wolfram: { valeur: 'CLE-1', maj: 1000 } }
    const local = noterLocaux({}, { wolfram: null }, 5000)
    expect(local.wolfram.maj).toBe(0)
    const d = decider(local, { wolfram: null }, distant)
    expect(d.appliquer).toEqual({ wolfram: 'CLE-1' })
    expect(d.envoyer).toBeNull()
    const apres = noterAppliques(local, distant, { wolfram: 'CLE-1' }, ['wolfram'])
    const ensuite = noterLocaux(apres, { wolfram: 'CLE-1' }, 6000)
    expect(decider(ensuite, { wolfram: 'CLE-1' }, distant)).toEqual({ appliquer: {}, envoyer: null })
  })

  it('changement plus récent sur ce PC : il gagne et part', () => {
    const distant: Distant = { wolfram: { valeur: 'ANCIENNE', maj: 1000 } }
    let local: Local = { wolfram: { empreinte: empreinte('ANCIENNE'), maj: 1000 } }
    local = noterLocaux(local, { wolfram: 'NOUVELLE' }, 2000)
    const d = decider(local, { wolfram: 'NOUVELLE' }, distant)
    expect(d.appliquer).toEqual({})
    expect(d.envoyer?.wolfram).toEqual({ valeur: 'NOUVELLE', maj: 2000 })
  })

  it('effacé sur l’autre PC (plus récent) : effacé ici aussi', () => {
    const distant: Distant = { serveur: { valeur: null, maj: 3000 } }
    const local: Local = { serveur: { empreinte: empreinte({ adresse: 'a', jeton: 'j' }), maj: 1000 } }
    const d = decider(local, { serveur: { adresse: 'a', jeton: 'j' } }, distant)
    expect(d.appliquer).toEqual({ serveur: null })
  })

  it('brouillage : relu avec le même compte, refusé avec un autre ou abîmé', () => {
    const distant: Distant = { wolfram: { valeur: 'CLE', maj: 1 }, ecoledirecte: { valeur: { identifiant: 'x' }, maj: 2 } }
    const octets = brouiller(distant, COMPTE)
    expect(Buffer.from(octets).includes(Buffer.from('CLE'))).toBe(false)
    expect(debrouiller(octets, COMPTE)).toEqual(distant)
    expect(debrouiller(octets, { ...COMPTE, uid: 'autre' })).toBeNull()
    const abime = new Uint8Array(octets)
    abime[abime.length - 1] ^= 1
    expect(debrouiller(abime, COMPTE)).toBeNull()
    expect(debrouiller(new Uint8Array([1, 2, 3]), COMPTE)).toBeNull()
  })
})
