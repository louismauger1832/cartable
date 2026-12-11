import type { NetworkInterfaceInfo } from 'node:os'
import { describe, expect, it } from 'vitest'
import { estAdresseTailscale, nettoyerEnTete, surTailnet, urlCartable, validerAdresse, validerJeton } from './reseau'

function iface(address: string, options: Partial<NetworkInterfaceInfo> = {}): NetworkInterfaceInfo {
  return {
    address,
    netmask: '255.255.255.255',
    family: 'IPv4',
    mac: '00:00:00:00:00:00',
    internal: false,
    cidr: `${address}/32`,
    ...options
  } as NetworkInterfaceInfo
}

describe('estAdresseTailscale', () => {
  it('reconnaît 100.64.0.0/10', () => {
    expect(estAdresseTailscale('100.64.0.0')).toBe(true)
    expect(estAdresseTailscale('100.101.2.3')).toBe(true)
    expect(estAdresseTailscale('100.127.255.255')).toBe(true)
  })
  it('refuse le reste', () => {
    expect(estAdresseTailscale('100.63.255.255')).toBe(false)
    expect(estAdresseTailscale('100.128.0.1')).toBe(false)
    expect(estAdresseTailscale('192.168.1.10')).toBe(false)
    expect(estAdresseTailscale('10.100.64.1')).toBe(false)
    expect(estAdresseTailscale('100.64.0.256')).toBe(false)
    expect(estAdresseTailscale('fd7a:115c:a1e0::1')).toBe(false)
    expect(estAdresseTailscale('')).toBe(false)
  })
})

describe('surTailnet', () => {
  it('vrai si une interface a une adresse Tailscale', () => {
    expect(
      surTailnet({
        Ethernet: [iface('192.168.1.20'), iface('fe80::1', { family: 'IPv6' })],
        Tailscale: [iface('100.90.1.2'), iface('fd7a:115c:a1e0::2', { family: 'IPv6' })]
      })
    ).toBe(true)
  })
  it('faux sans adresse Tailscale (Tailscale coupé)', () => {
    expect(surTailnet({ Ethernet: [iface('192.168.1.20')], 'Loopback Pseudo-Interface 1': [iface('127.0.0.1', { internal: true })] })).toBe(false)
    expect(surTailnet({})).toBe(false)
  })
  it('ignore les interfaces internes et l’IPv6', () => {
    expect(surTailnet({ x: [iface('100.90.1.2', { internal: true })] })).toBe(false)
    expect(surTailnet({ x: [iface('100.90.1.2', { family: 'IPv6' })] })).toBe(false)
  })
  it('accepte family = 4 (anciennes versions de Node)', () => {
    expect(surTailnet({ x: [iface('100.90.1.2', { family: 4 as unknown as 'IPv4' })] })).toBe(true)
  })
})

describe('validerAdresse', () => {
  it('normalise une adresse http(s)', () => {
    expect(validerAdresse('  http://100.70.0.1:8000/ ')).toEqual({ ok: true, adresse: 'http://100.70.0.1:8000' })
    expect(validerAdresse('https://serveur.exemple.invalid')).toEqual({ ok: true, adresse: 'https://serveur.exemple.invalid' })
    expect(validerAdresse('http://hote:9000/relais//')).toEqual({ ok: true, adresse: 'http://hote:9000/relais' })
  })
  it('refuse les adresses incomplètes ou piégées', () => {
    expect(validerAdresse('').ok).toBe(false)
    expect(validerAdresse('100.70.0.1:8000').ok).toBe(false)
    expect(validerAdresse('ftp://hote').ok).toBe(false)
    expect(validerAdresse('http://').ok).toBe(false)
    expect(validerAdresse('http://moi:secret@hote:8000').ok).toBe(false)
    expect(validerAdresse('http://hote:8000/?x=1').ok).toBe(false)
    expect(validerAdresse('http://hote:8000/v2/cartable').ok).toBe(false)
  })
})

describe('urlCartable', () => {
  it('ajoute /v2/cartable', () => {
    expect(urlCartable('http://hote:8000')).toBe('http://hote:8000/v2/cartable')
    expect(urlCartable('http://hote:8000/')).toBe('http://hote:8000/v2/cartable')
  })
})

describe('validerJeton', () => {
  it('accepte un jeton ASCII imprimable (espaces autour retirés)', () => {
    expect(validerJeton('  abc-DEF_123.~+/=  ')).toEqual({ ok: true, jeton: 'abc-DEF_123.~+/=' })
  })
  it('refuse vide, espaces internes, accents, trop long', () => {
    expect(validerJeton('   ').ok).toBe(false)
    expect(validerJeton('ab cd').ok).toBe(false)
    expect(validerJeton('jéton').ok).toBe(false)
    expect(validerJeton('a'.repeat(5000)).ok).toBe(false)
  })
})

describe('nettoyerEnTete', () => {
  it('garde un nom de PC lisible en ASCII', () => {
    expect(nettoyerEnTete('PC-DE-LOUIS')).toBe('PC-DE-LOUIS')
    expect(nettoyerEnTete('Bureau-Élève')).toBe('Bureau-Eleve')
    expect(nettoyerEnTete('PC中')).toBe('PC?')
    expect(nettoyerEnTete('')).toBe('inconnu')
  })
})
