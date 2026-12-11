/**
 * Automate du mode Programmeur (réducteur pur, testable sans interface).
 *
 * L'opérande en cours (`courant`) n'est jamais dans `jetons` : il y entre quand on tape un opérateur, `)` ou `=`.
 * Ainsi `jetons` finit toujours par un opérateur, une parenthèse ouvrante, ou est vide. Une parenthèse fermante
 * replie le groupe en un seul opérande (avec sa forme pour l'affichage).
 */
import {
  ajouterChiffre,
  basculerBit,
  BITS,
  ErreurCalcul,
  evaluer,
  evaluerPartiel,
  non,
  nombre,
  normaliser,
  oppose,
  retirerChiffre,
  RADIX,
  texteJetons,
  texteNombre,
  type Base,
  type Jeton,
  type Nombre,
  type OpBinaire,
  type TailleMot
} from './programmeur'

/**
 * - attente : juste après un opérateur ou « ( » ; l'affichage montre le résultat partiel.
 * - saisie : on tape un nombre (les chiffres s'ajoutent à droite).
 * - fige : opérande calculé (NOT, ±, groupe fermé, rappel) ; un chiffre le remplace.
 * - resultat : après « = ».
 */
export type Mode = 'attente' | 'saisie' | 'fige' | 'resultat'

export interface EntreeHistorique {
  id: number
  jetons: Jeton[]
  resultat: bigint
  taille: TailleMot
}

export interface EtatProgrammeur {
  taille: TailleMot
  base: Base
  jetons: Jeton[]
  courant: Nombre
  mode: Mode
  /** Expression complète montrée après « = » (« 2 + 3 = »). */
  jetonsFinaux: Jeton[] | null
  erreur: string | null
  historique: EntreeHistorique[]
  prochainId: number
}

export type Action =
  | { type: 'chiffre'; chiffre: number }
  | { type: 'operateur'; op: OpBinaire }
  | { type: 'non' }
  | { type: 'oppose' }
  | { type: 'ouvrir' }
  | { type: 'fermer' }
  | { type: 'egal' }
  | { type: 'effacerEntree' }
  | { type: 'effacer' }
  | { type: 'retour' }
  | { type: 'base'; base: Base }
  | { type: 'taille'; taille: TailleMot }
  | { type: 'bit'; index: number }
  | { type: 'saisir'; valeur: bigint }
  | { type: 'rappel'; id: number }
  | { type: 'viderHistorique' }

export const HISTORIQUE_MAX = 50

export function etatInitial(): EtatProgrammeur {
  return {
    taille: 'QWORD',
    base: 'DEC',
    jetons: [],
    courant: nombre(0n),
    mode: 'attente',
    jetonsFinaux: null,
    erreur: null,
    historique: [],
    prochainId: 1
  }
}

/** « C » : tout effacer sauf la base, la taille de mot et l'historique. */
function remiseAZero(e: EtatProgrammeur): EtatProgrammeur {
  return { ...e, jetons: [], courant: nombre(0n), mode: 'attente', jetonsFinaux: null, erreur: null }
}

function dernier(jetons: readonly Jeton[]): Jeton | undefined {
  return jetons[jetons.length - 1]
}

export function parenthesesOuvertes(jetons: readonly Jeton[]): number {
  let n = 0
  for (const j of jetons) if (j.type === '(') n++
  return n
}

/** Exécute un calcul ; une ErreurCalcul passe l'état en erreur (les autres exceptions remontent). */
function tenter(e: EtatProgrammeur, calcul: () => EtatProgrammeur): EtatProgrammeur {
  try {
    return calcul()
  } catch (err) {
    if (err instanceof ErreurCalcul) return { ...e, erreur: err.message }
    throw err
  }
}

export function reduire(e: EtatProgrammeur, a: Action): EtatProgrammeur {
  // En erreur, seuls C, CE, retour arrière et un chiffre (qui repart de zéro) sont acceptés, comme sous Windows.
  if (e.erreur !== null) {
    switch (a.type) {
      case 'effacer':
      case 'effacerEntree':
      case 'retour':
        return remiseAZero(e)
      case 'chiffre':
        return a.chiffre < RADIX[e.base] ? reduire(remiseAZero(e), a) : e
      case 'base':
        return { ...e, base: a.base }
      case 'viderHistorique':
        return { ...e, historique: [] }
      default:
        return e
    }
  }

  switch (a.type) {
    case 'chiffre': {
      if (!Number.isInteger(a.chiffre) || a.chiffre < 0 || a.chiffre >= RADIX[e.base]) return e
      if (e.mode === 'saisie') {
        const v = ajouterChiffre(e.courant.valeur, a.chiffre, e.base, e.taille)
        return v === null ? e : { ...e, courant: nombre(v) }
      }
      const base = e.mode === 'resultat' ? { jetons: [], jetonsFinaux: null } : {}
      return { ...e, ...base, courant: nombre(normaliser(BigInt(a.chiffre), e.taille)), mode: 'saisie' }
    }

    case 'operateur': {
      const fin = dernier(e.jetons)
      if (e.mode === 'attente' && fin?.type === 'op') {
        // Deux opérateurs de suite : le second remplace le premier.
        const jetons: Jeton[] = [...e.jetons.slice(0, -1), { type: 'op', op: a.op }]
        return tenter(e, () => ({ ...e, jetons, courant: nombre(evaluerPartiel(jetons, e.taille) ?? e.courant.valeur) }))
      }
      const avant = e.mode === 'resultat' ? [] : e.jetons
      const operande = e.mode === 'attente' ? nombre(e.courant.valeur) : e.courant
      const jetons: Jeton[] = [...avant, operande, { type: 'op', op: a.op }]
      return tenter(e, () => ({
        ...e,
        jetons,
        courant: nombre(evaluerPartiel(jetons, e.taille) ?? e.courant.valeur),
        mode: 'attente',
        jetonsFinaux: null
      }))
    }

    case 'non':
    case 'oppose': {
      const v = a.type === 'non' ? non(e.courant.valeur, e.taille) : oppose(e.courant.valeur, e.taille)
      if (a.type === 'oppose' && e.mode === 'saisie') return { ...e, courant: nombre(v) }
      const de = e.mode === 'attente' || e.mode === 'resultat' ? nombre(e.courant.valeur) : e.courant
      const base = e.mode === 'resultat' ? { jetons: [], jetonsFinaux: null } : {}
      return { ...e, ...base, courant: nombre(v, { type: a.type === 'non' ? 'non' : 'neg', de }), mode: 'fige' }
    }

    case 'ouvrir': {
      // Un opérande tapé juste avant « ( » (sans opérateur) est abandonné, comme sous Windows.
      const jetons: Jeton[] = e.mode === 'resultat' ? [{ type: '(' }] : [...e.jetons, { type: '(' }]
      return { ...e, jetons, courant: nombre(0n), mode: 'attente', jetonsFinaux: null }
    }

    case 'fermer': {
      let i = e.jetons.length - 1
      while (i >= 0 && e.jetons[i].type !== '(') i--
      if (i < 0 || e.mode === 'resultat') return e
      const operande = e.mode === 'attente' ? nombre(e.courant.valeur) : e.courant
      const groupe: Jeton[] = [...e.jetons.slice(i + 1), operande]
      return tenter(e, () => ({
        ...e,
        jetons: e.jetons.slice(0, i),
        courant: nombre(evaluer(groupe, e.taille), { type: 'groupe', jetons: groupe }),
        mode: 'fige'
      }))
    }

    case 'egal': {
      if (e.mode === 'resultat') return e
      const operande = e.mode === 'attente' ? nombre(e.courant.valeur) : e.courant
      const complet: Jeton[] = [...e.jetons, operande]
      return tenter(e, () => {
        const resultat = evaluer(complet, e.taille)
        const calcul = e.jetons.length > 0 || operande.forme !== undefined
        const historique = calcul
          ? [{ id: e.prochainId, jetons: complet, resultat, taille: e.taille }, ...e.historique].slice(0, HISTORIQUE_MAX)
          : e.historique
        return {
          ...e,
          jetons: [],
          courant: nombre(resultat),
          mode: 'resultat',
          jetonsFinaux: complet,
          historique,
          prochainId: calcul ? e.prochainId + 1 : e.prochainId
        }
      })
    }

    case 'effacerEntree':
      if (e.mode === 'resultat') return remiseAZero(e)
      return { ...e, courant: nombre(0n), mode: 'saisie' }

    case 'effacer':
      return remiseAZero(e)

    case 'retour':
      if (e.mode === 'saisie') return { ...e, courant: nombre(retirerChiffre(e.courant.valeur, e.base, e.taille)) }
      if (e.mode === 'resultat') return { ...e, jetonsFinaux: null }
      return e

    case 'base':
      return { ...e, base: a.base }

    case 'taille':
      // Comme Windows : la valeur affichée est tronquée à la nouvelle taille.
      return { ...e, taille: a.taille, courant: { ...e.courant, valeur: normaliser(e.courant.valeur, a.taille) } }

    case 'bit': {
      if (a.index < 0 || a.index >= BITS[e.taille]) return e
      // Après un opérateur, les bits construisent le second opérande à partir de 0.
      const v = basculerBit(e.mode === 'attente' ? 0n : e.courant.valeur, a.index, e.taille)
      const base = e.mode === 'resultat' ? { jetons: [], jetonsFinaux: null } : {}
      return { ...e, ...base, courant: nombre(v), mode: 'saisie' }
    }

    case 'saisir': {
      // Valeur collée (Ctrl+V) : devient l'entrée en cours.
      const base = e.mode === 'resultat' ? { jetons: [], jetonsFinaux: null } : {}
      return { ...e, ...base, courant: nombre(normaliser(a.valeur, e.taille)), mode: 'saisie' }
    }

    case 'rappel': {
      const entree = e.historique.find((h) => h.id === a.id)
      if (!entree) return e
      const base = e.mode === 'resultat' ? { jetons: [], jetonsFinaux: null } : {}
      return { ...e, ...base, courant: nombre(normaliser(entree.resultat, e.taille)), mode: 'fige' }
    }

    case 'viderHistorique':
      return { ...e, historique: [] }
  }
}

/** Ligne d'expression au-dessus de la valeur, dans la base courante. */
export function ligneExpression(e: EtatProgrammeur): string {
  if (e.mode === 'resultat') return e.jetonsFinaux ? `${texteJetons(e.jetonsFinaux, e.base, e.taille, true)} =` : ''
  const debut = texteJetons(e.jetons, e.base, e.taille)
  if (e.mode !== 'fige' || !e.courant.forme) return debut
  const op = texteNombre(e.courant, e.base, e.taille)
  return debut === '' || debut.endsWith('(') ? debut + op : `${debut} ${op}`
}
