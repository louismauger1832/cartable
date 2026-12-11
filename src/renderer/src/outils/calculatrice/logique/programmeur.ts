/**
 * Logique pure du mode Programmeur (aucune dépendance à React) : entiers signés en complément à deux sur la taille
 * de mot choisie, calculés en BigInt (exact sur 64 bits), comme la calculatrice Windows.
 */

export type TailleMot = 'QWORD' | 'DWORD' | 'WORD' | 'BYTE'
export type Base = 'HEX' | 'DEC' | 'OCT' | 'BIN'

export const TAILLES: readonly TailleMot[] = ['QWORD', 'DWORD', 'WORD', 'BYTE']
export const BASES: readonly Base[] = ['HEX', 'DEC', 'OCT', 'BIN']
export const BITS: Record<TailleMot, number> = { QWORD: 64, DWORD: 32, WORD: 16, BYTE: 8 }
export const RADIX: Record<Base, number> = { HEX: 16, DEC: 10, OCT: 8, BIN: 2 }

/** Erreur de calcul affichée à la place du résultat (division par zéro, expression incomplète). */
export class ErreurCalcul extends Error {}

/** Ramène une valeur quelconque dans la taille de mot, en signé (complément à deux). */
export function normaliser(v: bigint, taille: TailleMot): bigint {
  return BigInt.asIntN(BITS[taille], v)
}

/** Même motif de bits, lu en non signé (ce qu'affichent HEX, OCT et BIN). */
export function nonSigne(v: bigint, taille: TailleMot): bigint {
  return BigInt.asUintN(BITS[taille], v)
}

export function minimum(taille: TailleMot): bigint {
  return -(1n << BigInt(BITS[taille] - 1))
}

export function maximum(taille: TailleMot): bigint {
  return (1n << BigInt(BITS[taille] - 1)) - 1n
}

function grouperDepuisLaDroite(s: string, n: number, sep: string): string {
  let res = ''
  for (let i = s.length; i > 0; i -= n) {
    const morceau = s.slice(Math.max(0, i - n), i)
    res = res ? `${morceau}${sep}${res}` : morceau
  }
  return res
}

/**
 * Texte d'une valeur dans une base. DEC est signé ; HEX, OCT, BIN montrent le motif de bits non signé
 * (−1 en BYTE → FF / 377 / 1111 1111), comme Windows. `grouper` : espaces tous les 4 chiffres (HEX, BIN)
 * ou 3 chiffres (DEC, OCT) ; à désactiver pour la copie.
 */
export function formater(v: bigint, base: Base, taille: TailleMot, grouper = true): string {
  const n = normaliser(v, taille)
  if (base === 'DEC') {
    const mag = (n < 0n ? -n : n).toString(10)
    const corps = grouper ? grouperDepuisLaDroite(mag, 3, ' ') : mag
    return n < 0n ? `-${corps}` : corps
  }
  const s = nonSigne(n, taille).toString(RADIX[base]).toUpperCase()
  return grouper ? grouperDepuisLaDroite(s, base === 'OCT' ? 3 : 4, ' ') : s
}

/** Valeur (0–15) d'une touche de chiffre, ou null. */
export function valeurChiffre(touche: string): number | null {
  if (touche.length !== 1) return null
  const v = parseInt(touche, 16)
  return Number.isNaN(v) ? null : v
}

export function chiffreValide(chiffre: number, base: Base): boolean {
  return Number.isInteger(chiffre) && chiffre >= 0 && chiffre < RADIX[base]
}

/**
 * Ajoute un chiffre à droite de la saisie. Renvoie null si le chiffre ne tient pas (refusé, comme Windows) :
 * en DEC la valeur signée doit rester dans [min, max] ; dans les autres bases le motif doit tenir sur la taille.
 */
export function ajouterChiffre(v: bigint, chiffre: number, base: Base, taille: TailleMot): bigint | null {
  if (!chiffreValide(chiffre, base)) return null
  const d = BigInt(chiffre)
  if (base === 'DEC') {
    const negatif = v < 0n
    const mag = (negatif ? -v : v) * 10n + d
    const res = negatif ? -mag : mag
    if (res > maximum(taille) || res < minimum(taille)) return null
    return res
  }
  const u = nonSigne(v, taille) * BigInt(RADIX[base]) + d
  if (u >= 1n << BigInt(BITS[taille])) return null
  return normaliser(u, taille)
}

/** Retour arrière : retire le chiffre de droite dans la base de saisie. */
export function retirerChiffre(v: bigint, base: Base, taille: TailleMot): bigint {
  if (base === 'DEC') return normaliser(v, taille) / 10n // BigInt tronque vers zéro : −53 → −5
  return normaliser(nonSigne(v, taille) / BigInt(RADIX[base]), taille)
}

/** Lit un texte dans une base (espaces tolérés, « - » en tête accepté en DEC). Null si invalide ou trop grand. */
export function lireValeur(texte: string, base: Base, taille: TailleMot): bigint | null {
  let t = texte.replace(/[\s_]/g, '')
  let negatif = false
  if (base === 'DEC' && t.startsWith('-')) {
    negatif = true
    t = t.slice(1)
  }
  if (!t) return null
  const motif = { HEX: /^[0-9a-f]+$/i, DEC: /^[0-9]+$/, OCT: /^[0-7]+$/, BIN: /^[01]+$/ }[base]
  if (!motif.test(t)) return null
  const prefixe = { HEX: '0x', DEC: '', OCT: '0o', BIN: '0b' }[base]
  const brut = BigInt(prefixe + t)
  if (base === 'DEC') {
    const v = negatif ? -brut : brut
    return v > maximum(taille) || v < minimum(taille) ? null : v
  }
  return brut >= 1n << BigInt(BITS[taille]) ? null : normaliser(brut, taille)
}

// ---------- Bits ----------

export function bitAllume(v: bigint, index: number, taille: TailleMot): boolean {
  if (index < 0 || index >= BITS[taille]) return false
  return ((nonSigne(v, taille) >> BigInt(index)) & 1n) === 1n
}

/** Inverse un bit ; un bit hors de la taille de mot ne change rien. */
export function basculerBit(v: bigint, index: number, taille: TailleMot): bigint {
  if (index < 0 || index >= BITS[taille]) return normaliser(v, taille)
  return normaliser(v ^ (1n << BigInt(index)), taille)
}

// ---------- Opérations ----------

export type OpBinaire = '+' | '-' | '*' | '/' | '%' | 'AND' | 'OR' | 'XOR' | 'NAND' | 'NOR' | '<<' | '>>' | 'ROL' | 'ROR'

export const OPERATEURS: readonly OpBinaire[] = ['+', '-', '*', '/', '%', 'AND', 'OR', 'XOR', 'NAND', 'NOR', '<<', '>>', 'ROL', 'ROR']

/** Libellé affiché de chaque opérateur. */
export const SYMBOLE: Record<OpBinaire, string> = {
  '+': '+',
  '-': '−',
  '*': '×',
  '/': '÷',
  '%': '%',
  AND: 'AND',
  OR: 'OR',
  XOR: 'XOR',
  NAND: 'NAND',
  NOR: 'NOR',
  '<<': '<<',
  '>>': '>>',
  ROL: 'ROL',
  ROR: 'ROR'
}

/**
 * Priorités reprises du moteur de la calculatrice Windows : OR XOR < AND NAND NOR < + − < × ÷ % décalages
 * rotations. Tous associatifs à gauche.
 */
export const PRIORITE: Record<OpBinaire, number> = {
  OR: 0,
  XOR: 0,
  AND: 1,
  NAND: 1,
  NOR: 1,
  '+': 2,
  '-': 2,
  '*': 3,
  '/': 3,
  '%': 3,
  '<<': 3,
  '>>': 3,
  ROL: 3,
  ROR: 3
}

/**
 * Décalage arithmétique de `n` bits (n > 0 : vers la gauche, n < 0 : vers la droite). Au-delà de la taille de mot :
 * 0 à gauche, 0 ou −1 (signe recopié) à droite.
 */
export function decaler(a: bigint, n: bigint, taille: TailleMot): bigint {
  const v = normaliser(a, taille)
  const bits = BigInt(BITS[taille])
  if (n >= 0n) return n >= bits ? 0n : normaliser(v << n, taille)
  const m = -n
  if (m >= bits) return v < 0n ? -1n : 0n
  return v >> m // v est signé : >> recopie le bit de signe
}

/** Rotation circulaire de `n` bits sur la taille de mot (n > 0 : gauche, n < 0 : droite, modulo la taille). */
export function rotation(a: bigint, n: bigint, taille: TailleMot): bigint {
  const bits = BigInt(BITS[taille])
  const k = ((n % bits) + bits) % bits
  const u = nonSigne(a, taille)
  if (k === 0n) return normaliser(u, taille)
  return normaliser((u << k) | (u >> (bits - k)), taille)
}

export function non(a: bigint, taille: TailleMot): bigint {
  return normaliser(~a, taille)
}

/** ± : opposé en complément à deux (le minimum reste le minimum, comme sur une vraie machine). */
export function oppose(a: bigint, taille: TailleMot): bigint {
  return normaliser(-a, taille)
}

export function appliquer(op: OpBinaire, a: bigint, b: bigint, taille: TailleMot): bigint {
  const x = normaliser(a, taille)
  const y = normaliser(b, taille)
  switch (op) {
    case '+':
      return normaliser(x + y, taille)
    case '-':
      return normaliser(x - y, taille)
    case '*':
      return normaliser(x * y, taille)
    case '/':
      if (y === 0n) throw new ErreurCalcul('Division par zéro impossible')
      return normaliser(x / y, taille) // tronque vers zéro, comme Windows
    case '%':
      if (y === 0n) throw new ErreurCalcul('Division par zéro impossible')
      return normaliser(x % y, taille) // reste du signe du dividende
    case 'AND':
      return normaliser(x & y, taille)
    case 'OR':
      return normaliser(x | y, taille)
    case 'XOR':
      return normaliser(x ^ y, taille)
    case 'NAND':
      return normaliser(~(x & y), taille)
    case 'NOR':
      return normaliser(~(x | y), taille)
    case '<<':
      return decaler(x, y, taille)
    case '>>':
      return decaler(x, -y, taille)
    case 'ROL':
      return rotation(x, y, taille)
    case 'ROR':
      return rotation(x, -y, taille)
  }
}

// ---------- Expressions ----------

/** Un opérande : une valeur, et éventuellement sa forme d'origine pour l'affichage (« (2 + 3) », « NOT(5) »). */
export interface Nombre {
  type: 'nombre'
  valeur: bigint
  forme?: Forme
}
export type Forme = { type: 'groupe'; jetons: Jeton[] } | { type: 'non'; de: Nombre } | { type: 'neg'; de: Nombre }
export type Jeton = Nombre | { type: 'op'; op: OpBinaire } | { type: '(' }

export function nombre(valeur: bigint, forme?: Forme): Nombre {
  return forme ? { type: 'nombre', valeur, forme } : { type: 'nombre', valeur }
}

type Pile = Array<OpBinaire | '('>

function appliquerSommet(nombres: bigint[], ops: Pile, taille: TailleMot): void {
  const op = ops.pop()
  if (op === undefined || op === '(') return
  const b = nombres.pop()
  const a = nombres.pop()
  if (a === undefined || b === undefined) throw new ErreurCalcul('Expression incomplète')
  nombres.push(appliquer(op, a, b, taille))
}

/** Algorithme de la gare de triage ; les priorités sont appliquées au fil de l'eau. */
function parcourir(jetons: readonly Jeton[], taille: TailleMot): { nombres: bigint[]; ops: Pile } {
  const nombres: bigint[] = []
  const ops: Pile = []
  for (const j of jetons) {
    if (j.type === 'nombre') nombres.push(normaliser(j.valeur, taille))
    else if (j.type === '(') ops.push('(')
    else {
      while (ops.length > 0) {
        const sommet = ops[ops.length - 1]
        if (sommet === '(' || PRIORITE[sommet] < PRIORITE[j.op]) break
        appliquerSommet(nombres, ops, taille)
      }
      ops.push(j.op)
    }
  }
  return { nombres, ops }
}

/**
 * Valeur affichée pendant la saisie (comme Windows) : ce qui peut déjà être réduit compte tenu des priorités.
 * « 2 × 3 + » → 6 ; « 2 + 3 × » → 3. Null s'il n'y a encore aucun nombre.
 */
export function evaluerPartiel(jetons: readonly Jeton[], taille: TailleMot): bigint | null {
  const { nombres } = parcourir(jetons, taille)
  return nombres.length > 0 ? nombres[nombres.length - 1] : null
}

/** Valeur d'une expression complète ; les parenthèses restées ouvertes sont fermées d'office. */
export function evaluer(jetons: readonly Jeton[], taille: TailleMot): bigint {
  const { nombres, ops } = parcourir(jetons, taille)
  while (ops.length > 0) appliquerSommet(nombres, ops, taille)
  if (nombres.length !== 1) throw new ErreurCalcul('Expression incomplète')
  return nombres[0]
}

export function texteNombre(n: Nombre, base: Base, taille: TailleMot): string {
  if (!n.forme) return formater(n.valeur, base, taille, false)
  switch (n.forme.type) {
    case 'groupe':
      return `(${texteJetons(n.forme.jetons, base, taille)})`
    case 'non':
      return `NOT(${texteNombre(n.forme.de, base, taille)})`
    case 'neg':
      return `neg(${texteNombre(n.forme.de, base, taille)})`
  }
}

/** Ligne d'expression, dans la base demandée. `fermer` ajoute les parenthèses restées ouvertes. */
export function texteJetons(jetons: readonly Jeton[], base: Base, taille: TailleMot, fermer = false): string {
  let s = ''
  let ouvertes = 0
  for (const j of jetons) {
    const morceau = j.type === 'nombre' ? texteNombre(j, base, taille) : j.type === '(' ? '(' : SYMBOLE[j.op]
    if (j.type === '(') ouvertes++
    s += s === '' || s.endsWith('(') ? morceau : ` ${morceau}`
  }
  return fermer ? s + ')'.repeat(ouvertes) : s
}
