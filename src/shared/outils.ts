import type { OutilId } from './types'

export interface DefinitionOutil {
  id: OutilId
  titre: string
  jalon: string
  description: string
  largeur: number
  hauteur: number
  largeurMin: number
  hauteurMin: number
}

/** Les outils annexes : chacun s'ouvre dans sa propre fenêtre (une seule instance par outil). */
export const OUTILS: Record<OutilId, DefinitionOutil> = {
  calculatrice: {
    id: 'calculatrice',
    titre: 'Calculatrice',
    jalon: 'J4–J5',
    description: 'Mode programmeur, outil IP, étude de fonctions et suites.',
    largeur: 900,
    hauteur: 640,
    largeurMin: 640,
    hauteurMin: 480
  },
  'ecole-directe': {
    id: 'ecole-directe',
    titre: 'École Directe',
    jalon: 'J6',
    description: 'Notes, moyennes et emploi du temps.',
    largeur: 1000,
    hauteur: 700,
    largeurMin: 720,
    hauteurMin: 500
  },
  'claude-code': {
    id: 'claude-code',
    titre: 'Claude',
    jalon: 'J7',
    description: 'Ton professeur particulier : il lit tes cours et t’explique.',
    largeur: 900,
    hauteur: 680,
    largeurMin: 640,
    hauteurMin: 480
  }
}

export const IDS_OUTILS = Object.keys(OUTILS) as OutilId[]

export function estOutilId(valeur: unknown): valeur is OutilId {
  return typeof valeur === 'string' && (IDS_OUTILS as string[]).includes(valeur)
}
