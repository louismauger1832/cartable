import { describe, expect, it } from 'vitest'
import {
  ajouterChiffre,
  appliquer,
  basculerBit,
  bitAllume,
  chiffreValide,
  decaler,
  ErreurCalcul,
  evaluer,
  evaluerPartiel,
  formater,
  lireValeur,
  maximum,
  minimum,
  nombre,
  non,
  nonSigne,
  normaliser,
  oppose,
  retirerChiffre,
  rotation,
  texteJetons,
  valeurChiffre,
  type Jeton,
  type OpBinaire
} from './programmeur'

const n = (v: bigint): Jeton => nombre(v)
const o = (op: OpBinaire): Jeton => ({ type: 'op', op })
const p: Jeton = { type: '(' }

describe('complément à deux par taille de mot', () => {
  it('bornes de chaque taille', () => {
    expect(minimum('BYTE')).toBe(-128n)
    expect(maximum('BYTE')).toBe(127n)
    expect(minimum('WORD')).toBe(-32768n)
    expect(maximum('WORD')).toBe(32767n)
    expect(minimum('DWORD')).toBe(-2147483648n)
    expect(maximum('DWORD')).toBe(2147483647n)
    expect(minimum('QWORD')).toBe(-9223372036854775808n)
    expect(maximum('QWORD')).toBe(9223372036854775807n)
  })

  it('normalise en signé', () => {
    expect(normaliser(255n, 'BYTE')).toBe(-1n)
    expect(normaliser(128n, 'BYTE')).toBe(-128n)
    expect(normaliser(256n, 'BYTE')).toBe(0n)
    expect(normaliser(0xffffn, 'WORD')).toBe(-1n)
    expect(normaliser(0x80000000n, 'DWORD')).toBe(-2147483648n)
    expect(normaliser(1n << 64n, 'QWORD')).toBe(0n)
    expect(normaliser(-129n, 'BYTE')).toBe(127n)
  })

  it('lit le motif en non signé', () => {
    expect(nonSigne(-1n, 'BYTE')).toBe(255n)
    expect(nonSigne(-1n, 'QWORD')).toBe(0xffffffffffffffffn)
    expect(nonSigne(-128n, 'BYTE')).toBe(128n)
  })
})

describe('affichage dans les quatre bases', () => {
  it('−1 en BYTE comme Windows', () => {
    expect(formater(-1n, 'HEX', 'BYTE')).toBe('FF')
    expect(formater(-1n, 'DEC', 'BYTE')).toBe('-1')
    expect(formater(-1n, 'OCT', 'BYTE')).toBe('377')
    expect(formater(-1n, 'BIN', 'BYTE')).toBe('1111 1111')
  })

  it('−1 en QWORD', () => {
    expect(formater(-1n, 'HEX', 'QWORD')).toBe('FFFF FFFF FFFF FFFF')
    expect(formater(-1n, 'OCT', 'QWORD', false)).toBe('1777777777777777777777')
    expect(formater(-1n, 'BIN', 'QWORD', false)).toBe('1'.repeat(64))
  })

  it('groupe les chiffres depuis la droite', () => {
    expect(formater(1234567n, 'DEC', 'QWORD')).toBe('1 234 567')
    expect(formater(-1234567n, 'DEC', 'QWORD')).toBe('-1 234 567')
    expect(formater(0x12345n, 'HEX', 'QWORD')).toBe('1 2345')
    expect(formater(0o12345n, 'OCT', 'QWORD')).toBe('12 345')
    expect(formater(5n, 'BIN', 'QWORD')).toBe('101')
    expect(formater(0n, 'HEX', 'QWORD')).toBe('0')
  })

  it('sans groupement pour la copie, lettres en majuscules', () => {
    expect(formater(255n, 'HEX', 'QWORD', false)).toBe('FF')
    expect(formater(1234567n, 'DEC', 'QWORD', false)).toBe('1234567')
  })

  it('minimum QWORD en DEC et HEX', () => {
    expect(formater(minimum('QWORD'), 'DEC', 'QWORD', false)).toBe('-9223372036854775808')
    expect(formater(minimum('QWORD'), 'HEX', 'QWORD', false)).toBe('8000000000000000')
  })
})

describe('saisie des chiffres', () => {
  it('chiffres valides selon la base', () => {
    expect(chiffreValide(1, 'BIN')).toBe(true)
    expect(chiffreValide(2, 'BIN')).toBe(false)
    expect(chiffreValide(7, 'OCT')).toBe(true)
    expect(chiffreValide(8, 'OCT')).toBe(false)
    expect(chiffreValide(9, 'DEC')).toBe(true)
    expect(chiffreValide(10, 'DEC')).toBe(false)
    expect(chiffreValide(15, 'HEX')).toBe(true)
    expect(valeurChiffre('a')).toBe(10)
    expect(valeurChiffre('F')).toBe(15)
    expect(valeurChiffre('g')).toBe(null)
    expect(valeurChiffre('12')).toBe(null)
  })

  it('ajoute à droite', () => {
    expect(ajouterChiffre(12n, 3, 'DEC', 'QWORD')).toBe(123n)
    expect(ajouterChiffre(0xfn, 0xa, 'HEX', 'QWORD')).toBe(0xfan)
    expect(ajouterChiffre(1n, 0, 'BIN', 'QWORD')).toBe(2n)
    expect(ajouterChiffre(-5n, 3, 'DEC', 'QWORD')).toBe(-53n)
  })

  it('refuse un chiffre invalide pour la base', () => {
    expect(ajouterChiffre(1n, 2, 'BIN', 'QWORD')).toBe(null)
    expect(ajouterChiffre(1n, 10, 'DEC', 'QWORD')).toBe(null)
  })

  it('refuse le débordement en DEC (bornes signées)', () => {
    expect(ajouterChiffre(12n, 7, 'DEC', 'BYTE')).toBe(127n)
    expect(ajouterChiffre(12n, 8, 'DEC', 'BYTE')).toBe(null)
    expect(ajouterChiffre(-12n, 8, 'DEC', 'BYTE')).toBe(-128n)
    expect(ajouterChiffre(-12n, 9, 'DEC', 'BYTE')).toBe(null)
    expect(ajouterChiffre(922337203685477580n, 7, 'DEC', 'QWORD')).toBe(maximum('QWORD'))
    expect(ajouterChiffre(922337203685477580n, 8, 'DEC', 'QWORD')).toBe(null)
  })

  it('en HEX le motif complet est accepté et devient négatif', () => {
    expect(ajouterChiffre(0xfn, 0xf, 'HEX', 'BYTE')).toBe(-1n)
    expect(ajouterChiffre(-1n, 0, 'HEX', 'BYTE')).toBe(null) // FF0 ne tient pas sur 8 bits
    expect(ajouterChiffre(0x7fffffffffffffffn, 0, 'HEX', 'QWORD')).toBe(null)
    expect(ajouterChiffre(0xfffffffffffffffn, 0xf, 'HEX', 'QWORD')).toBe(-1n)
  })

  it('retour arrière', () => {
    expect(retirerChiffre(123n, 'DEC', 'QWORD')).toBe(12n)
    expect(retirerChiffre(-53n, 'DEC', 'QWORD')).toBe(-5n)
    expect(retirerChiffre(-1n, 'HEX', 'BYTE')).toBe(15n) // FF → F
    expect(retirerChiffre(0b101n, 'BIN', 'QWORD')).toBe(0b10n)
    expect(retirerChiffre(7n, 'DEC', 'QWORD')).toBe(0n)
  })

  it('lit une valeur collée', () => {
    expect(lireValeur('FF', 'HEX', 'BYTE')).toBe(-1n)
    expect(lireValeur('1111 1111', 'BIN', 'BYTE')).toBe(-1n)
    expect(lireValeur('-128', 'DEC', 'BYTE')).toBe(-128n)
    expect(lireValeur('128', 'DEC', 'BYTE')).toBe(null)
    expect(lireValeur('100', 'HEX', 'BYTE')).toBe(null)
    expect(lireValeur('9', 'OCT', 'BYTE')).toBe(null)
    expect(lireValeur('', 'DEC', 'BYTE')).toBe(null)
  })
})

describe('bits', () => {
  it('lit et bascule un bit', () => {
    expect(bitAllume(5n, 0, 'BYTE')).toBe(true)
    expect(bitAllume(5n, 1, 'BYTE')).toBe(false)
    expect(bitAllume(-1n, 7, 'BYTE')).toBe(true)
    expect(bitAllume(-1n, 8, 'BYTE')).toBe(false) // hors de la taille
    expect(basculerBit(0n, 3, 'BYTE')).toBe(8n)
    expect(basculerBit(0n, 7, 'BYTE')).toBe(-128n) // bit de signe
    expect(basculerBit(0n, 63, 'QWORD')).toBe(minimum('QWORD'))
    expect(basculerBit(0n, 8, 'BYTE')).toBe(0n) // ignoré
    expect(basculerBit(-128n, 7, 'BYTE')).toBe(0n)
  })
})

describe('opérations arithmétiques', () => {
  it('+ − × avec débordement qui reboucle', () => {
    expect(appliquer('+', 2n, 3n, 'QWORD')).toBe(5n)
    expect(appliquer('+', 127n, 1n, 'BYTE')).toBe(-128n)
    expect(appliquer('-', -128n, 1n, 'BYTE')).toBe(127n)
    expect(appliquer('*', 16n, 16n, 'BYTE')).toBe(0n)
    expect(appliquer('*', 100n, 3n, 'BYTE')).toBe(44n) // 300 mod 256
    expect(appliquer('+', maximum('QWORD'), 1n, 'QWORD')).toBe(minimum('QWORD'))
    expect(appliquer('*', 0x100000000n, 0x100000000n, 'QWORD')).toBe(0n)
  })

  it('÷ entière tronquée vers zéro, % du signe du dividende', () => {
    expect(appliquer('/', 7n, 2n, 'QWORD')).toBe(3n)
    expect(appliquer('/', -7n, 2n, 'QWORD')).toBe(-3n)
    expect(appliquer('/', 7n, -2n, 'QWORD')).toBe(-3n)
    expect(appliquer('%', 7n, 3n, 'QWORD')).toBe(1n)
    expect(appliquer('%', -7n, 3n, 'QWORD')).toBe(-1n)
    expect(appliquer('%', 7n, -3n, 'QWORD')).toBe(1n)
  })

  it('min ÷ −1 reboucle sur min', () => {
    expect(appliquer('/', -128n, -1n, 'BYTE')).toBe(-128n)
    expect(appliquer('/', minimum('QWORD'), -1n, 'QWORD')).toBe(minimum('QWORD'))
  })

  it('division et modulo par zéro', () => {
    expect(() => appliquer('/', 1n, 0n, 'QWORD')).toThrow(ErreurCalcul)
    expect(() => appliquer('%', 1n, 0n, 'QWORD')).toThrow('Division par zéro impossible')
  })

  it('opérandes hors taille tronqués avant calcul', () => {
    expect(appliquer('+', 0x1ffn, 0n, 'BYTE')).toBe(-1n)
  })

  it('± : opposé, le minimum reste le minimum', () => {
    expect(oppose(5n, 'BYTE')).toBe(-5n)
    expect(oppose(-128n, 'BYTE')).toBe(-128n)
    expect(oppose(0n, 'BYTE')).toBe(0n)
  })
})

describe('opérations logiques', () => {
  it('NOT', () => {
    expect(non(0n, 'BYTE')).toBe(-1n)
    expect(formater(non(0n, 'BYTE'), 'HEX', 'BYTE')).toBe('FF')
    expect(non(0n, 'QWORD')).toBe(-1n)
    expect(formater(non(0n, 'WORD'), 'HEX', 'WORD')).toBe('FFFF')
    expect(non(0x0fn, 'BYTE')).toBe(-16n) // F0
    expect(non(-1n, 'DWORD')).toBe(0n)
  })

  it('AND OR XOR NAND NOR', () => {
    expect(appliquer('AND', 0b1100n, 0b1010n, 'BYTE')).toBe(0b1000n)
    expect(appliquer('OR', 0b1100n, 0b1010n, 'BYTE')).toBe(0b1110n)
    expect(appliquer('XOR', 0b1100n, 0b1010n, 'BYTE')).toBe(0b0110n)
    expect(formater(appliquer('NAND', 0b1100n, 0b1010n, 'BYTE'), 'BIN', 'BYTE', false)).toBe('11110111')
    expect(formater(appliquer('NOR', 0b1100n, 0b1010n, 'BYTE'), 'BIN', 'BYTE', false)).toBe('11110001')
    expect(appliquer('AND', -1n, 0x5an, 'BYTE')).toBe(0x5an)
    expect(appliquer('XOR', -1n, -1n, 'QWORD')).toBe(0n)
    expect(appliquer('NAND', 0n, 0n, 'WORD')).toBe(-1n)
    expect(appliquer('NOR', -1n, 0n, 'DWORD')).toBe(0n)
  })
})

describe('décalages (arithmétiques)', () => {
  it('<< et >>', () => {
    expect(appliquer('<<', 1n, 4n, 'BYTE')).toBe(16n)
    expect(appliquer('<<', 1n, 7n, 'BYTE')).toBe(-128n)
    expect(appliquer('<<', 0x81n, 1n, 'BYTE')).toBe(2n) // le bit sorti est perdu
    expect(appliquer('>>', 16n, 2n, 'BYTE')).toBe(4n)
    expect(appliquer('>>', -128n, 1n, 'BYTE')).toBe(-64n) // le signe est recopié
    expect(appliquer('>>', -1n, 5n, 'QWORD')).toBe(-1n)
  })

  it('décalage de la taille de mot ou plus', () => {
    expect(appliquer('<<', 1n, 8n, 'BYTE')).toBe(0n)
    expect(appliquer('<<', 1n, 64n, 'QWORD')).toBe(0n)
    expect(appliquer('>>', 100n, 8n, 'BYTE')).toBe(0n)
    expect(appliquer('>>', -100n, 8n, 'BYTE')).toBe(-1n)
    expect(appliquer('>>', -1n, 1000n, 'QWORD')).toBe(-1n)
  })

  it('décalage négatif = décalage dans l’autre sens', () => {
    expect(appliquer('<<', 16n, -2n, 'BYTE')).toBe(4n)
    expect(appliquer('>>', 1n, -3n, 'BYTE')).toBe(8n)
    expect(appliquer('<<', -128n, -1n, 'BYTE')).toBe(-64n)
    expect(decaler(5n, -100n, 'QWORD')).toBe(0n)
    expect(decaler(-5n, -100n, 'QWORD')).toBe(-1n)
  })

  it('compte énorme (−2⁶³) sans planter', () => {
    expect(appliquer('<<', 1n, minimum('QWORD'), 'QWORD')).toBe(0n)
    expect(appliquer('>>', -1n, minimum('QWORD'), 'QWORD')).toBe(0n) // −(−2⁶³) vers la gauche
  })
})

describe('rotations sur la taille de mot', () => {
  it('ROL / ROR de 1', () => {
    expect(appliquer('ROL', 0x81n, 1n, 'BYTE')).toBe(3n) // 1000 0001 → 0000 0011
    expect(formater(appliquer('ROR', 1n, 1n, 'BYTE'), 'HEX', 'BYTE')).toBe('80')
    expect(formater(appliquer('ROR', 3n, 1n, 'BYTE'), 'BIN', 'BYTE', false)).toBe('10000001')
    expect(formater(appliquer('ROL', minimum('QWORD'), 1n, 'QWORD'), 'HEX', 'QWORD', false)).toBe('1')
  })

  it('dépend de la taille de mot', () => {
    expect(appliquer('ROR', 1n, 1n, 'WORD')).toBe(-32768n) // 8000
    expect(formater(appliquer('ROL', 0x8000n, 4n, 'WORD'), 'HEX', 'WORD')).toBe('8')
    expect(formater(appliquer('ROL', 0x12345678n, 8n, 'DWORD'), 'HEX', 'DWORD', false)).toBe('34567812')
  })

  it('modulo la taille, compte nul ou négatif', () => {
    expect(appliquer('ROL', 0x5an, 8n, 'BYTE')).toBe(0x5an)
    expect(appliquer('ROL', 0x5an, 0n, 'BYTE')).toBe(0x5an)
    expect(appliquer('ROL', 1n, 9n, 'BYTE')).toBe(2n)
    expect(appliquer('ROL', 1n, -1n, 'BYTE')).toBe(-128n)
    expect(appliquer('ROR', 1n, -1n, 'BYTE')).toBe(2n)
    expect(rotation(-1n, 37n, 'QWORD')).toBe(-1n)
  })
})

describe('évaluation avec priorités', () => {
  it('× avant +', () => {
    expect(evaluer([n(2n), o('+'), n(3n), o('*'), n(4n)], 'QWORD')).toBe(14n)
    expect(evaluer([n(2n), o('*'), n(3n), o('+'), n(4n)], 'QWORD')).toBe(10n)
  })

  it('associativité à gauche', () => {
    expect(evaluer([n(10n), o('-'), n(3n), o('-'), n(2n)], 'QWORD')).toBe(5n)
    expect(evaluer([n(100n), o('/'), n(10n), o('/'), n(5n)], 'QWORD')).toBe(2n)
  })

  it('niveaux logiques : OR < AND < + < décalages', () => {
    // 1 OR 2 AND 3 = 1 OR (2 AND 3) = 3
    expect(evaluer([n(1n), o('OR'), n(2n), o('AND'), n(3n)], 'QWORD')).toBe(3n)
    // 1 + 1 << 2 = 1 + (1 << 2) = 5
    expect(evaluer([n(1n), o('+'), n(1n), o('<<'), n(2n)], 'QWORD')).toBe(5n)
    // 6 AND 3 + 1 = 6 AND 4 = 4
    expect(evaluer([n(6n), o('AND'), n(3n), o('+'), n(1n)], 'QWORD')).toBe(4n)
    // 1 XOR 3 NAND 1 = 1 XOR NAND(3,1)
    expect(evaluer([n(1n), o('XOR'), n(3n), o('NAND'), n(1n)], 'BYTE')).toBe(appliquer('XOR', 1n, appliquer('NAND', 3n, 1n, 'BYTE'), 'BYTE'))
  })

  it('parenthèses, fermées d’office à la fin', () => {
    expect(evaluer([p, n(2n), o('+'), n(3n)], 'QWORD')).toBe(5n)
    expect(evaluer([n(2n), o('*'), p, n(3n), o('+'), n(4n)], 'QWORD')).toBe(14n)
  })

  it('chaque étape reboucle sur la taille', () => {
    expect(evaluer([n(100n), o('+'), n(100n), o('-'), n(100n)], 'BYTE')).toBe(100n)
  })

  it('résultat partiel affiché pendant la saisie', () => {
    expect(evaluerPartiel([n(2n), o('*'), n(3n), o('+')], 'QWORD')).toBe(6n)
    expect(evaluerPartiel([n(2n), o('+'), n(3n), o('*')], 'QWORD')).toBe(3n)
    expect(evaluerPartiel([n(2n), o('+'), n(3n), o('+')], 'QWORD')).toBe(5n)
    expect(evaluerPartiel([], 'QWORD')).toBe(null)
  })

  it('erreurs', () => {
    expect(() => evaluer([n(1n), o('/'), n(0n)], 'QWORD')).toThrow(ErreurCalcul)
    expect(() => evaluer([n(1n), o('+')], 'QWORD')).toThrow('Expression incomplète')
    expect(() => evaluer([], 'QWORD')).toThrow(ErreurCalcul)
  })
})

describe('texte de l’expression', () => {
  it('dans la base demandée, parenthèses collées', () => {
    const jetons: Jeton[] = [n(255n), o('AND'), p, n(15n), o('<<'), n(2n)]
    expect(texteJetons(jetons, 'HEX', 'QWORD')).toBe('FF AND (F << 2')
    expect(texteJetons(jetons, 'DEC', 'QWORD', true)).toBe('255 AND (15 << 2)')
    expect(texteJetons([n(-1n), o('-'), n(1n)], 'DEC', 'BYTE')).toBe('-1 − 1')
  })

  it('formes : groupe, NOT, neg', () => {
    const groupe = nombre(5n, { type: 'groupe', jetons: [n(2n), o('+'), n(3n)] })
    expect(texteJetons([groupe, o('*'), n(2n)], 'DEC', 'QWORD')).toBe('(2 + 3) × 2')
    const nt = nombre(-6n, { type: 'non', de: nombre(5n) })
    expect(texteJetons([nt], 'HEX', 'BYTE')).toBe('NOT(5)')
    const ng = nombre(-5n, { type: 'neg', de: groupe })
    expect(texteJetons([ng], 'DEC', 'QWORD')).toBe('neg((2 + 3))')
  })
})
