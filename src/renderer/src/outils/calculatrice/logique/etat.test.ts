import { describe, expect, it } from 'vitest'
import { etatInitial, HISTORIQUE_MAX, ligneExpression, parenthesesOuvertes, reduire, type Action, type EtatProgrammeur } from './etat'
import { formater, type Base, type OpBinaire, type TailleMot } from './programmeur'

/** Joue une suite de touches façon calculatrice : « 12 + 3 = », « NOT », « ( ». */
function jouer(touches: string, depart: EtatProgrammeur = etatInitial()): EtatProgrammeur {
  let e = depart
  const ops: OpBinaire[] = ['+', '-', '*', '/', '%', 'AND', 'OR', 'XOR', 'NAND', 'NOR', '<<', '>>', 'ROL', 'ROR']
  for (const t of touches.split(' ').filter(Boolean)) {
    let a: Action
    if ((ops as string[]).includes(t)) a = { type: 'operateur', op: t as OpBinaire }
    else if (t === 'NOT') a = { type: 'non' }
    else if (t === '±') a = { type: 'oppose' }
    else if (t === '(') a = { type: 'ouvrir' }
    else if (t === ')') a = { type: 'fermer' }
    else if (t === '=') a = { type: 'egal' }
    else if (t === 'CE') a = { type: 'effacerEntree' }
    else if (t === 'C') a = { type: 'effacer' }
    else if (t === '⌫') a = { type: 'retour' }
    else if (/^(HEX|DEC|OCT|BIN)$/.test(t)) a = { type: 'base', base: t as Base }
    else if (/^(QWORD|DWORD|WORD|BYTE)$/.test(t)) a = { type: 'taille', taille: t as TailleMot }
    else if (/^bit\d+$/.test(t)) a = { type: 'bit', index: Number(t.slice(3)) }
    else {
      // un nombre : ses chiffres un par un
      for (const c of t) e = reduire(e, { type: 'chiffre', chiffre: parseInt(c, 16) })
      continue
    }
    e = reduire(e, a)
  }
  return e
}

const valeur = (e: EtatProgrammeur): bigint => e.courant.valeur

describe('saisie et calcul simple', () => {
  it('état initial', () => {
    const e = etatInitial()
    expect(e.taille).toBe('QWORD')
    expect(e.base).toBe('DEC')
    expect(valeur(e)).toBe(0n)
    expect(ligneExpression(e)).toBe('')
  })

  it('12 + 3 = 15, ligne « 12 + 3 = »', () => {
    const e = jouer('12 + 3 =')
    expect(valeur(e)).toBe(15n)
    expect(e.mode).toBe('resultat')
    expect(ligneExpression(e)).toBe('12 + 3 =')
  })

  it('priorités et résultat partiel', () => {
    expect(valeur(jouer('2 + 3 *'))).toBe(3n)
    expect(valeur(jouer('2 * 3 +'))).toBe(6n)
    expect(valeur(jouer('2 + 3 * 4 ='))).toBe(14n)
  })

  it('deux opérateurs de suite : le second remplace le premier', () => {
    const e = jouer('2 + *')
    expect(ligneExpression(e)).toBe('2 ×')
    expect(valeur(jouer('6 + * 7 ='))).toBe(42n)
  })

  it('« 2 + = » reprend la valeur affichée (comme Windows)', () => {
    expect(valeur(jouer('2 + ='))).toBe(4n)
  })

  it('un chiffre après = repart de zéro, un opérateur continue', () => {
    expect(valeur(jouer('2 + 3 = 4'))).toBe(4n)
    expect(ligneExpression(jouer('2 + 3 = 4'))).toBe('')
    expect(valeur(jouer('2 + 3 = * 2 ='))).toBe(10n)
  })

  it('= répété ne refait rien', () => {
    const e = jouer('2 + 3 =')
    expect(reduire(e, { type: 'egal' })).toBe(e)
  })

  it('les chiffres invalides de la base sont ignorés', () => {
    expect(valeur(jouer('BIN 1 2 1'))).toBe(0b11n)
    expect(valeur(jouer('OCT 7 8'))).toBe(7n)
    expect(valeur(jouer('DEC A'))).toBe(0n)
    expect(valeur(jouer('HEX FF'))).toBe(255n)
  })

  it('débordement refusé à la saisie (BYTE, DEC)', () => {
    expect(valeur(jouer('BYTE 1289'))).toBe(12n) // 128 refusé, puis 9 → 129 refusé aussi
    expect(valeur(jouer('BYTE 127'))).toBe(127n)
  })
})

describe('± CE C retour arrière', () => {
  it('± pendant la saisie puis suite de chiffres', () => {
    expect(valeur(jouer('5 ± 3'))).toBe(-53n)
  })

  it('± sur un résultat', () => {
    const e = jouer('2 + 3 = ±')
    expect(valeur(e)).toBe(-5n)
    expect(ligneExpression(e)).toBe('neg(5)')
  })

  it('CE efface l’entrée seulement', () => {
    expect(valeur(jouer('2 + 9 CE 3 ='))).toBe(5n)
  })

  it('C remet à zéro mais garde base, taille et historique', () => {
    const e = jouer('HEX BYTE 1 + 1 = 5 + C')
    expect(valeur(e)).toBe(0n)
    expect(e.jetons).toEqual([])
    expect(e.base).toBe('HEX')
    expect(e.taille).toBe('BYTE')
    expect(e.historique).toHaveLength(1)
  })

  it('retour arrière dans la base de saisie', () => {
    expect(valeur(jouer('123 ⌫'))).toBe(12n)
    expect(valeur(jouer('HEX ABC ⌫'))).toBe(0xabn)
    expect(valeur(jouer('5 ± 3 ⌫'))).toBe(-5n)
  })

  it('retour arrière après = efface seulement la ligne d’expression', () => {
    const e = jouer('2 + 3 = ⌫')
    expect(valeur(e)).toBe(5n)
    expect(ligneExpression(e)).toBe('')
  })
})

describe('NOT et opérations logiques', () => {
  it('NOT 0 en BYTE = −1 (FF)', () => {
    const e = jouer('BYTE 0 NOT')
    expect(valeur(e)).toBe(-1n)
    expect(formater(valeur(e), 'HEX', 'BYTE')).toBe('FF')
    expect(ligneExpression(e)).toBe('NOT(0)')
  })

  it('NOT sur un opérande dans une expression', () => {
    const e = jouer('HEX BYTE F0 AND F NOT')
    expect(ligneExpression(e)).toBe('F0 AND NOT(F)')
    expect(formater(valeur(reduire(e, { type: 'egal' })), 'HEX', 'BYTE')).toBe('F0')
  })

  it('un chiffre après NOT remplace l’opérande', () => {
    expect(valeur(jouer('5 NOT 7'))).toBe(7n)
  })

  it('XOR, décalage, rotation', () => {
    expect(valeur(jouer('12 XOR 10 ='))).toBe(6n)
    expect(valeur(jouer('1 << 4 ='))).toBe(16n)
    expect(formater(valeur(jouer('BYTE HEX 81 ROL 1 =')), 'HEX', 'BYTE')).toBe('3')
  })
})

describe('parenthèses', () => {
  it('(2 + 3) × 4 = 20', () => {
    const e = jouer('( 2 + 3 ) * 4 =')
    expect(valeur(e)).toBe(20n)
    expect(ligneExpression(e)).toBe('(2 + 3) × 4 =')
  })

  it('le groupe fermé est affiché et vaut sa valeur', () => {
    const e = jouer('2 * ( 3 + 4 )')
    expect(valeur(e)).toBe(7n)
    expect(ligneExpression(e)).toBe('2 × (3 + 4)')
    expect(parenthesesOuvertes(e.jetons)).toBe(0)
  })

  it('parenthèses imbriquées', () => {
    expect(valeur(jouer('( ( 1 + 2 ) * ( 3 + 4 ) ) - 1 ='))).toBe(20n)
  })

  it('= ferme les parenthèses restées ouvertes', () => {
    const e = jouer('2 * ( 3 + 4 =')
    expect(valeur(e)).toBe(14n)
    expect(ligneExpression(e)).toBe('2 × (3 + 4) =')
  })

  it('« ) » sans parenthèse ouverte est ignorée', () => {
    const e = jouer('5')
    expect(reduire(e, { type: 'fermer' })).toBe(e)
  })

  it('compte des parenthèses ouvertes', () => {
    expect(parenthesesOuvertes(jouer('( 1 + ( 2 *').jetons)).toBe(2)
  })
})

describe('erreurs', () => {
  it('division par zéro', () => {
    const e = jouer('5 / 0 =')
    expect(e.erreur).toBe('Division par zéro impossible')
  })

  it('division par zéro détectée dès l’opérateur suivant', () => {
    expect(jouer('5 / 0 +').erreur).toBe('Division par zéro impossible')
  })

  it('en erreur, les opérateurs sont ignorés, un chiffre repart de zéro', () => {
    const e = jouer('5 / 0 =')
    expect(reduire(e, { type: 'operateur', op: '+' })).toBe(e)
    const f = jouer('7', e)
    expect(f.erreur).toBe(null)
    expect(valeur(f)).toBe(7n)
    expect(f.jetons).toEqual([])
  })

  it('C sort de l’erreur', () => {
    expect(jouer('5 / 0 = C').erreur).toBe(null)
  })
})

describe('taille de mot, base, bits', () => {
  it('passer en BYTE tronque la valeur', () => {
    expect(valeur(jouer('300 BYTE'))).toBe(44n)
    expect(valeur(jouer('255 BYTE'))).toBe(-1n)
  })

  it('changer de base garde la valeur et continue la saisie', () => {
    const e = jouer('15 HEX F')
    expect(valeur(e)).toBe(255n) // 15 = F en HEX, puis on tape F → FF
  })

  it('bascule de bits', () => {
    expect(valeur(jouer('bit0 bit3'))).toBe(9n)
    expect(valeur(jouer('BYTE bit7'))).toBe(-128n)
    expect(valeur(jouer('BYTE bit8'))).toBe(0n) // hors taille : ignoré
  })

  it('bascule de bit sur un résultat : nouvelle saisie', () => {
    const e = jouer('2 + 3 = bit1')
    expect(valeur(e)).toBe(7n)
    expect(e.mode).toBe('saisie')
    expect(ligneExpression(e)).toBe('')
  })

  it('bascule de bit après un opérateur : second opérande construit depuis 0', () => {
    expect(valeur(jouer('8 + bit0 ='))).toBe(9n)
    expect(valeur(jouer('8 + bit0 bit1 ='))).toBe(11n)
  })

  it('l’expression s’affiche dans la base courante', () => {
    const e = jouer('255 AND 15')
    expect(ligneExpression(reduire(e, { type: 'base', base: 'HEX' }))).toBe('FF AND')
  })
})

describe('valeur collée', () => {
  it('remplace l’entrée et se tronque à la taille', () => {
    const e = reduire(jouer('BYTE 2 +'), { type: 'saisir', valeur: 300n })
    expect(valeur(e)).toBe(44n)
    expect(valeur(reduire(e, { type: 'egal' }))).toBe(46n)
  })
})

describe('historique', () => {
  it('chaque calcul est ajouté en tête', () => {
    const e = jouer('1 + 1 = 2 * 3 =')
    expect(e.historique).toHaveLength(2)
    expect(e.historique[0].resultat).toBe(6n)
    expect(e.historique[1].resultat).toBe(2n)
  })

  it('« 5 = » seul n’est pas un calcul', () => {
    expect(jouer('5 =').historique).toHaveLength(0)
  })

  it('rappel d’une entrée', () => {
    const e = jouer('1 + 1 = 7 * 6 = C')
    const id = e.historique[1].id
    const f = reduire(e, { type: 'rappel', id })
    expect(valeur(f)).toBe(2n)
    expect(valeur(jouer('+ 1 =', f))).toBe(3n)
  })

  it('limité à HISTORIQUE_MAX entrées', () => {
    let e = etatInitial()
    for (let i = 0; i < HISTORIQUE_MAX + 5; i++) e = jouer('1 + 1 =', e)
    expect(e.historique).toHaveLength(HISTORIQUE_MAX)
  })

  it('vider', () => {
    expect(reduire(jouer('1 + 1 ='), { type: 'viderHistorique' }).historique).toEqual([])
  })
})
