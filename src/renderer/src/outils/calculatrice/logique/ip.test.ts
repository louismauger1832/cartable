import { describe, expect, it } from 'vitest'
import {
  analyser,
  bitsAdresse,
  classe,
  convertir,
  decouperParHotes,
  decouperParNombre,
  hotesUtilisables,
  lireAdresse,
  lireBesoins,
  lireMasque,
  lireSaisie,
  masqueDepuisPrefixe,
  nature,
  prefixeDepuisMasque,
  prefixePourHotes,
  texteAdresse,
  vlsm,
  type Resultat
} from './ip'

const A = (t: string): number => {
  const r = lireAdresse(t)
  if (!r.ok) throw new Error(r.erreur)
  return r.valeur
}
function valeur<T>(r: Resultat<T>): T {
  if (!r.ok) throw new Error(r.erreur)
  return r.valeur
}
function erreur<T>(r: Resultat<T>): string {
  if (r.ok) throw new Error('aurait dû échouer')
  return r.erreur
}

describe('lecture des adresses', () => {
  it('adresses valides', () => {
    expect(A('192.168.1.10')).toBe(0xc0a8010a)
    expect(A('0.0.0.0')).toBe(0)
    expect(A('255.255.255.255')).toBe(0xffffffff)
    expect(A(' 10.0.0.1 ')).toBe(0x0a000001)
    expect(texteAdresse(0xc0a8010a)).toBe('192.168.1.10')
    expect(texteAdresse(0xffffffff)).toBe('255.255.255.255')
  })

  it('adresses invalides avec un message clair', () => {
    expect(erreur(lireAdresse(''))).toMatch(/Saisis/)
    expect(erreur(lireAdresse('192.168.1'))).toMatch(/4 octets/)
    expect(erreur(lireAdresse('192.168.1.1.1'))).toMatch(/4 octets/)
    expect(erreur(lireAdresse('192.168..1'))).toMatch(/manque un octet/)
    expect(erreur(lireAdresse('192.168.1.256'))).toMatch(/« 256 » dépasse 255/)
    expect(erreur(lireAdresse('192.168.1.a'))).toMatch(/n'est pas un nombre/)
    expect(erreur(lireAdresse('192.168.1.-1'))).toMatch(/n'est pas un nombre/)
    expect(erreur(lireAdresse('1.2.3.0001'))).toMatch(/dépasse 255/)
  })

  it('binaire octet par octet', () => {
    expect(bitsAdresse(A('192.168.1.10'))).toEqual(['11000000', '10101000', '00000001', '00001010'])
  })
})

describe('masques', () => {
  it('préfixe → masque', () => {
    expect(texteAdresse(masqueDepuisPrefixe(0))).toBe('0.0.0.0')
    expect(texteAdresse(masqueDepuisPrefixe(8))).toBe('255.0.0.0')
    expect(texteAdresse(masqueDepuisPrefixe(20))).toBe('255.255.240.0')
    expect(texteAdresse(masqueDepuisPrefixe(24))).toBe('255.255.255.0')
    expect(texteAdresse(masqueDepuisPrefixe(30))).toBe('255.255.255.252')
    expect(texteAdresse(masqueDepuisPrefixe(31))).toBe('255.255.255.254')
    expect(texteAdresse(masqueDepuisPrefixe(32))).toBe('255.255.255.255')
  })

  it('masque → préfixe, refus des masques non contigus', () => {
    expect(prefixeDepuisMasque(A('255.255.255.0'))).toBe(24)
    expect(prefixeDepuisMasque(A('0.0.0.0'))).toBe(0)
    expect(prefixeDepuisMasque(A('255.255.255.255'))).toBe(32)
    expect(prefixeDepuisMasque(A('255.255.255.128'))).toBe(25)
    expect(prefixeDepuisMasque(A('255.0.255.0'))).toBe(null)
    expect(prefixeDepuisMasque(A('0.255.255.255'))).toBe(null)
    for (let p = 0; p <= 32; p++) expect(prefixeDepuisMasque(masqueDepuisPrefixe(p))).toBe(p)
  })

  it('lecture d’un masque ou d’un préfixe', () => {
    expect(valeur(lireMasque('255.255.255.0'))).toBe(24)
    expect(valeur(lireMasque('/26'))).toBe(26)
    expect(valeur(lireMasque('0'))).toBe(0)
    expect(erreur(lireMasque('/33'))).toMatch(/\/0 à \/32/)
    expect(erreur(lireMasque('255.255.0.255'))).toMatch(/contigus/)
    expect(erreur(lireMasque('255.255.300.0'))).toMatch(/Masque invalide/)
  })
})

describe('saisie complète', () => {
  it('formes acceptées', () => {
    expect(valeur(lireSaisie('192.168.1.10/24'))).toEqual({ ip: A('192.168.1.10'), prefixe: 24, masqueDeduit: false })
    expect(valeur(lireSaisie('192.168.1.10 / 24')).prefixe).toBe(24)
    expect(valeur(lireSaisie('192.168.1.10/255.255.255.0')).prefixe).toBe(24)
    expect(valeur(lireSaisie('192.168.1.10 255.255.252.0')).prefixe).toBe(22)
    expect(valeur(lireSaisie('192.168.1.10', '255.255.255.192')).prefixe).toBe(26)
    expect(valeur(lireSaisie('192.168.1.10', '/27')).prefixe).toBe(27)
    expect(valeur(lireSaisie('192.168.1.10/24', '255.255.255.0')).prefixe).toBe(24)
  })

  it('sans masque : celui de la classe, signalé', () => {
    expect(valeur(lireSaisie('10.1.2.3'))).toEqual({ ip: A('10.1.2.3'), prefixe: 8, masqueDeduit: true })
    expect(valeur(lireSaisie('172.16.0.1')).prefixe).toBe(16)
    expect(valeur(lireSaisie('192.168.0.1')).prefixe).toBe(24)
    expect(erreur(lireSaisie('224.0.0.1'))).toMatch(/classe D/)
  })

  it('erreurs', () => {
    expect(erreur(lireSaisie('192.168.1.10/'))).toMatch(/manque le préfixe/)
    expect(erreur(lireSaisie('192.168.1.10/40'))).toMatch(/\/0 à \/32/)
    expect(erreur(lireSaisie('192.168.1.10/24', '/25'))).toMatch(/Deux masques différents/)
    expect(erreur(lireSaisie('192.168.1.300/24'))).toMatch(/dépasse 255/)
  })
})

describe('analyse d’un réseau', () => {
  it('/24 classique', () => {
    const r = analyser(A('192.168.1.10'), 24)
    expect(texteAdresse(r.masque)).toBe('255.255.255.0')
    expect(texteAdresse(r.inverse)).toBe('0.0.0.255')
    expect(texteAdresse(r.reseau)).toBe('192.168.1.0')
    expect(texteAdresse(r.broadcast as number)).toBe('192.168.1.255')
    expect(texteAdresse(r.premiere)).toBe('192.168.1.1')
    expect(texteAdresse(r.derniere)).toBe('192.168.1.254')
    expect(r.nbAdresses).toBe(256)
    expect(r.hotes).toBe(254)
    expect(r.classe).toBe('C')
    expect(r.categorie).toBe('privée')
    expect(r.role).toBe('hôte')
  })

  it('/8', () => {
    const r = analyser(A('10.20.30.40'), 8)
    expect(texteAdresse(r.reseau)).toBe('10.0.0.0')
    expect(texteAdresse(r.broadcast as number)).toBe('10.255.255.255')
    expect(texteAdresse(r.premiere)).toBe('10.0.0.1')
    expect(texteAdresse(r.derniere)).toBe('10.255.255.254')
    expect(r.hotes).toBe(16777214)
    expect(r.classe).toBe('A')
  })

  it('/0', () => {
    const r = analyser(A('8.8.8.8'), 0)
    expect(texteAdresse(r.masque)).toBe('0.0.0.0')
    expect(texteAdresse(r.inverse)).toBe('255.255.255.255')
    expect(texteAdresse(r.reseau)).toBe('0.0.0.0')
    expect(texteAdresse(r.broadcast as number)).toBe('255.255.255.255')
    expect(texteAdresse(r.premiere)).toBe('0.0.0.1')
    expect(texteAdresse(r.derniere)).toBe('255.255.255.254')
    expect(r.nbAdresses).toBe(4294967296)
    expect(r.hotes).toBe(4294967294)
    expect(r.categorie).toBe('publique')
  })

  it('/30', () => {
    const r = analyser(A('192.168.1.225'), 30)
    expect(texteAdresse(r.reseau)).toBe('192.168.1.224')
    expect(texteAdresse(r.broadcast as number)).toBe('192.168.1.227')
    expect(texteAdresse(r.premiere)).toBe('192.168.1.225')
    expect(texteAdresse(r.derniere)).toBe('192.168.1.226')
    expect(r.hotes).toBe(2)
  })

  it('/31 : lien point à point (RFC 3021), pas de broadcast, 2 hôtes', () => {
    const r = analyser(A('10.0.0.1'), 31)
    expect(texteAdresse(r.reseau)).toBe('10.0.0.0')
    expect(r.broadcast).toBe(null)
    expect(texteAdresse(r.premiere)).toBe('10.0.0.0')
    expect(texteAdresse(r.derniere)).toBe('10.0.0.1')
    expect(r.hotes).toBe(2)
    expect(r.role).toBe('hôte')
    expect(analyser(A('10.0.0.0'), 31).role).toBe('hôte')
  })

  it('/32 : un seul hôte', () => {
    const r = analyser(A('1.2.3.4'), 32)
    expect(texteAdresse(r.reseau)).toBe('1.2.3.4')
    expect(r.broadcast).toBe(null)
    expect(texteAdresse(r.premiere)).toBe('1.2.3.4')
    expect(texteAdresse(r.derniere)).toBe('1.2.3.4')
    expect(r.hotes).toBe(1)
    expect(r.nbAdresses).toBe(1)
  })

  it('rôle de l’adresse saisie', () => {
    expect(analyser(A('192.168.1.0'), 24).role).toBe('réseau')
    expect(analyser(A('192.168.1.255'), 24).role).toBe('broadcast')
  })

  it('hôtes utilisables', () => {
    expect(hotesUtilisables(24)).toBe(254)
    expect(hotesUtilisables(30)).toBe(2)
    expect(hotesUtilisables(31)).toBe(2)
    expect(hotesUtilisables(32)).toBe(1)
  })
})

describe('classe et nature', () => {
  it('classes A à E', () => {
    expect(classe(A('0.0.0.0'))).toBe('A')
    expect(classe(A('127.255.255.255'))).toBe('A')
    expect(classe(A('128.0.0.0'))).toBe('B')
    expect(classe(A('191.255.0.0'))).toBe('B')
    expect(classe(A('192.0.0.0'))).toBe('C')
    expect(classe(A('223.255.255.255'))).toBe('C')
    expect(classe(A('224.0.0.0'))).toBe('D')
    expect(classe(A('239.0.0.0'))).toBe('D')
    expect(classe(A('240.0.0.0'))).toBe('E')
    expect(classe(A('255.255.255.255'))).toBe('E')
  })

  it('privée, publique, bouclage, APIPA, multicast…', () => {
    expect(nature(A('10.1.2.3')).categorie).toBe('privée')
    expect(nature(A('172.16.0.1')).categorie).toBe('privée')
    expect(nature(A('172.31.255.255')).categorie).toBe('privée')
    expect(nature(A('172.32.0.1')).categorie).toBe('publique')
    expect(nature(A('192.168.50.1')).categorie).toBe('privée')
    expect(nature(A('8.8.8.8')).categorie).toBe('publique')
    expect(nature(A('127.0.0.1')).categorie).toBe('bouclage')
    expect(nature(A('169.254.10.20')).categorie).toBe('APIPA')
    expect(nature(A('224.0.0.251')).categorie).toBe('multicast')
    expect(nature(A('239.255.255.250')).categorie).toBe('multicast')
    expect(nature(A('100.64.0.1')).categorie).toBe('partagée')
    expect(nature(A('240.0.0.1')).categorie).toBe('réservée')
    expect(nature(A('255.255.255.255')).categorie).toBe('diffusion')
    expect(nature(A('0.0.0.0')).categorie).toBe('non spécifiée')
  })
})

describe('découpage en sous-réseaux', () => {
  it('par nombre : 4 sous-réseaux d’un /24 → /26', () => {
    const d = valeur(decouperParNombre(A('192.168.1.0'), 24, 4))
    expect(d.prefixe).toBe(26)
    expect(d.total).toBe(4)
    expect(d.hotesParSousReseau).toBe(62)
    expect(d.liste.map((s) => texteAdresse(s.reseau))).toEqual(['192.168.1.0', '192.168.1.64', '192.168.1.128', '192.168.1.192'])
    expect(texteAdresse(d.liste[3].broadcast as number)).toBe('192.168.1.255')
  })

  it('par nombre : arrondi à la puissance de 2 supérieure', () => {
    const d = valeur(decouperParNombre(A('10.0.0.0'), 8, 5))
    expect(d.prefixe).toBe(11)
    expect(d.total).toBe(8)
    expect(valeur(decouperParNombre(A('10.0.0.0'), 8, 1)).prefixe).toBe(8)
  })

  it('part de l’adresse réseau même si on saisit un hôte', () => {
    const d = valeur(decouperParNombre(A('192.168.1.77'), 24, 2))
    expect(texteAdresse(d.liste[0].reseau)).toBe('192.168.1.0')
  })

  it('par nombre : impossible ou invalide', () => {
    expect(erreur(decouperParNombre(A('192.168.1.0'), 30, 8))).toMatch(/3 bits/)
    expect(erreur(decouperParNombre(A('192.168.1.0'), 24, 0))).toMatch(/au moins égal à 1/)
  })

  it('liste tronquée au-delà de 256', () => {
    const d = valeur(decouperParNombre(A('10.0.0.0'), 8, 1000))
    expect(d.total).toBe(1024)
    expect(d.liste).toHaveLength(256)
    expect(d.tronque).toBe(true)
  })

  it('préfixe pour un nombre d’hôtes (méthode du cours)', () => {
    expect(prefixePourHotes(1)).toBe(30)
    expect(prefixePourHotes(2)).toBe(30)
    expect(prefixePourHotes(3)).toBe(29)
    expect(prefixePourHotes(20)).toBe(27)
    expect(prefixePourHotes(30)).toBe(27)
    expect(prefixePourHotes(31)).toBe(26)
    expect(prefixePourHotes(50)).toBe(26)
    expect(prefixePourHotes(100)).toBe(25)
    expect(prefixePourHotes(126)).toBe(25)
    expect(prefixePourHotes(127)).toBe(24)
    expect(prefixePourHotes(254)).toBe(24)
    expect(prefixePourHotes(0)).toBe(null)
    expect(prefixePourHotes(2 ** 32)).toBe(null)
  })

  it('par hôtes : 60 hôtes dans un /24 → 4 × /26', () => {
    const d = valeur(decouperParHotes(A('192.168.1.0'), 24, 60))
    expect(d.prefixe).toBe(26)
    expect(d.total).toBe(4)
  })

  it('par hôtes : trop d’hôtes', () => {
    expect(erreur(decouperParHotes(A('192.168.1.0'), 24, 300))).toMatch(/n'offre que 254 hôtes/)
    expect(erreur(decouperParHotes(A('192.168.1.0'), 24, 0))).toMatch(/au moins égal à 1/)
  })
})

describe('VLSM', () => {
  it('exemple du cours : 192.168.1.0/24, besoins 100, 50, 20, 2', () => {
    const besoins = valeur(lireBesoins('100, 50, 20, 2'))
    const plan = valeur(vlsm(A('192.168.1.0'), 24, besoins))
    const lignes = plan.allocations.map((a) => [
      a.besoin,
      `${texteAdresse(a.reseau)}/${a.prefixe}`,
      texteAdresse(a.masque),
      texteAdresse(a.premiere),
      texteAdresse(a.derniere),
      texteAdresse(a.broadcast as number),
      a.hotes
    ])
    expect(lignes).toEqual([
      [100, '192.168.1.0/25', '255.255.255.128', '192.168.1.1', '192.168.1.126', '192.168.1.127', 126],
      [50, '192.168.1.128/26', '255.255.255.192', '192.168.1.129', '192.168.1.190', '192.168.1.191', 62],
      [20, '192.168.1.192/27', '255.255.255.224', '192.168.1.193', '192.168.1.222', '192.168.1.223', 30],
      [2, '192.168.1.224/30', '255.255.255.252', '192.168.1.225', '192.168.1.226', '192.168.1.227', 2]
    ])
    expect(plan.allocations.map((a) => a.perdus)).toEqual([26, 12, 10, 0])
    expect(plan.utilisees).toBe(228)
    expect(plan.libres).toBe(28)
    expect(texteAdresse(plan.premiereLibre as number)).toBe('192.168.1.228')
  })

  it('besoins saisis dans le désordre : triés du plus grand au plus petit', () => {
    const plan = valeur(vlsm(A('192.168.1.0'), 24, valeur(lireBesoins('2, 20, 100, 50'))))
    expect(plan.allocations.map((a) => a.prefixe)).toEqual([25, 26, 27, 30])
    expect(plan.allocations.map((a) => a.rang)).toEqual([2, 3, 1, 0])
    expect(plan.allocations.map((a) => a.nom)).toEqual(['Réseau 3', 'Réseau 4', 'Réseau 2', 'Réseau 1'])
  })

  it('à égalité, l’ordre de saisie est gardé', () => {
    const plan = valeur(vlsm(A('10.0.0.0'), 24, valeur(lireBesoins('A: 10; B: 10'))))
    expect(plan.allocations.map((a) => a.nom)).toEqual(['A', 'B'])
    expect(plan.allocations.map((a) => texteAdresse(a.reseau))).toEqual(['10.0.0.0', '10.0.0.16'])
  })

  it('remplit exactement le réseau', () => {
    const plan = valeur(vlsm(A('192.168.1.0'), 24, valeur(lireBesoins('126, 126'))))
    expect(plan.libres).toBe(0)
    expect(plan.premiereLibre).toBe(null)
  })

  it('ne tient pas', () => {
    expect(erreur(vlsm(A('192.168.1.0'), 24, valeur(lireBesoins('100, 100, 100'))))).toMatch(/« Réseau 3 » .* ne tient plus : il reste 0 adresse/)
    expect(erreur(vlsm(A('192.168.1.0'), 24, valeur(lireBesoins('300'))))).toMatch(/ne tient plus/)
    expect(erreur(vlsm(A('192.168.1.0'), 24, []))).toMatch(/au moins un besoin/)
  })

  it('lecture des besoins', () => {
    expect(valeur(lireBesoins('Compta: 100\nDirection = 20 ; 5'))).toEqual([
      { nom: 'Compta', hotes: 100 },
      { nom: 'Direction', hotes: 20 },
      { nom: 'Réseau 3', hotes: 5 }
    ])
    expect(erreur(lireBesoins(''))).toMatch(/au moins un besoin/)
    expect(erreur(lireBesoins('100, abc'))).toMatch(/« abc »/)
    expect(erreur(lireBesoins('0'))).toMatch(/au moins 1 hôte/)
  })
})

describe('conversions libres', () => {
  it('octet décimal → binaire, hexadécimal', () => {
    expect(valeur(convertir('200', 'dec'))).toEqual({ genre: 'octet', dec: '200', bin: '11001000', hex: 'C8', pointee: null, entier: null })
    expect(valeur(convertir('0', 'dec')).bin).toBe('00000000')
  })

  it('octet binaire et hexadécimal → décimal', () => {
    expect(valeur(convertir('1100 1000', 'bin')).dec).toBe('200')
    expect(valeur(convertir('0b101', 'bin')).dec).toBe('5')
    expect(valeur(convertir('ff', 'hex')).dec).toBe('255')
    expect(valeur(convertir('0xC8', 'hex')).bin).toBe('11001000')
  })

  it('adresse pointée dans les trois formats', () => {
    const d = valeur(convertir('192.168.1.10', 'dec'))
    expect(d).toEqual({
      genre: 'adresse',
      dec: '192.168.1.10',
      bin: '11000000.10101000.00000001.00001010',
      hex: 'C0.A8.01.0A',
      pointee: '192.168.1.10',
      entier: '3232235786'
    })
    expect(valeur(convertir('11000000.10101000.00000001.00001010', 'bin')).dec).toBe('192.168.1.10')
    expect(valeur(convertir('C0.A8.1.A', 'hex')).dec).toBe('192.168.1.10')
  })

  it('entier 32 bits', () => {
    const d = valeur(convertir('3232235786', 'dec'))
    expect(d.genre).toBe('entier')
    expect(d.pointee).toBe('192.168.1.10')
    expect(d.hex).toBe('C0A8010A')
    expect(valeur(convertir('FFFFFFFF', 'hex')).pointee).toBe('255.255.255.255')
  })

  it('erreurs', () => {
    expect(erreur(convertir('', 'dec'))).toMatch(/Saisis/)
    expect(erreur(convertir('12', 'bin'))).toMatch(/n'est pas un nombre binaire/)
    expect(erreur(convertir('1G', 'hex'))).toMatch(/hexadécimal/)
    expect(erreur(convertir('4294967296', 'dec'))).toMatch(/32 bits/)
    expect(erreur(convertir('1.2.3', 'dec'))).toMatch(/4 octets/)
    expect(erreur(convertir('1.2.3.256', 'dec'))).toMatch(/dépasse 255/)
    expect(erreur(convertir('1.2..4', 'dec'))).toMatch(/n'est pas un octet/)
  })
})
