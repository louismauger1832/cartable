/**
 * Logique pure de la liste des fonctions (J5c, demande de Louis du 19/12 : « comme GeoGebra ») : au départ seulement f,
 * bouton « Ajouter une fonction », pas de plafond. Noms f, g, h, p, q, r, s, t, v, w puis f₁, g₁… (e, i, k, n, u, x, y
 * réservés ; k retiré au verdict J5c : D_k se confond avec k ∈ ℤ) ; couleurs en boucle ; chaque fonction supprimable sauf la dernière restante. Testée avec vitest.
 */

/** Ordre des noms proposés (sans e, i, k, n, u, x, y : constantes, variable, entier k ou lettres ambiguës). */
export const NOMS_DE_BASE = ['f', 'g', 'h', 'p', 'q', 'r', 's', 't', 'v', 'w'] as const

/**
 * Couleurs des courbes, en boucle (teintes des rubriques, hors rouge/orange/vert réservés à l'état et hors sable,
 * réservé aux solutions d'équation). f, g, h gardent leurs couleurs de J5a.
 */
export const COULEURS = ['#8fa8d8', '#7ed4c9', '#f0a3c6', '#b9a4e8', '#c8ccd4'] as const

/** Exemples proposés dans le champ vide (en boucle). */
const EXEMPLES = ['x^3 - 3x', 'ln(x)', 'x e^(-x)', 'sin(x)', 'sqrt(x^2 + 1)', '1/x', 'e^x - 2', 'abs(x - 1)']

const INDICES = '₀₁₂₃₄₅₆₇₈₉'

const indice = (n: number): string =>
  String(n)
    .split('')
    .map((c) => INDICES[Number(c)])
    .join('')

/** Nom de rang k dans la suite f, g, h, p, q, r, s, t, v, w, f₁, g₁, …, w₁, f₂… */
export function nomDeRang(k: number): string {
  const n = NOMS_DE_BASE.length
  const tour = Math.floor(k / n)
  const base = NOMS_DE_BASE[k % n]
  return tour === 0 ? base : `${base}${indice(tour)}`
}

/** Rang d'un nom dans cette suite (−1 s'il n'en fait pas partie). */
export function rangDeNom(nom: string): number {
  const base = NOMS_DE_BASE.indexOf(nom[0] as (typeof NOMS_DE_BASE)[number])
  if (base < 0) return -1
  const reste = nom.slice(1)
  if (reste === '') return base
  if (![...reste].every((c) => INDICES.includes(c)) || reste[0] === '₀') return -1
  const tour = Number([...reste].map((c) => INDICES.indexOf(c)).join(''))
  return tour * NOMS_DE_BASE.length + base
}

/** Couleur d'un nom : fixe pour un nom donné (f reste bleu même après suppressions), en boucle sur la palette. */
export function couleurDe(nom: string): string {
  const r = Math.max(0, rangDeNom(nom))
  return COULEURS[r % COULEURS.length]
}

/** Exemple affiché dans le champ vide d'un nom. */
export function exempleDe(nom: string): string {
  const r = Math.max(0, rangDeNom(nom))
  return EXEMPLES[r % EXEMPLES.length]
}

/** Une fonction de la liste : son nom (unique, sert aussi de clé) et sa saisie. */
export interface FonctionSaisie {
  nom: string
  texte: string
}

/** Liste de départ : f seule, avec son exemple. */
export const LISTE_DEPART: readonly FonctionSaisie[] = [{ nom: 'f', texte: 'x^3 - 3x' }]

/** Premier nom libre de la suite (un nom supprimé redevient disponible, comme dans GeoGebra). */
export function nomLibre(liste: readonly FonctionSaisie[]): string {
  const pris = new Set(liste.map((d) => d.nom))
  for (let k = 0; ; k++) {
    const nom = nomDeRang(k)
    if (!pris.has(nom)) return nom
  }
}

/** Ajoute une fonction vide en fin de liste, sous le premier nom libre. */
export function ajouter(liste: readonly FonctionSaisie[]): FonctionSaisie[] {
  return [...liste, { nom: nomLibre(liste), texte: '' }]
}

/** Une fonction peut être supprimée tant qu'il en reste au moins une autre. */
export const supprimable = (liste: readonly FonctionSaisie[]): boolean => liste.length > 1

/** Retire la fonction `nom` ; la dernière restante n'est jamais retirée (liste rendue telle quelle). */
export function supprimer(liste: readonly FonctionSaisie[], nom: string): readonly FonctionSaisie[] {
  if (!supprimable(liste) || !liste.some((d) => d.nom === nom)) return liste
  return liste.filter((d) => d.nom !== nom)
}

/** Fonction qui prend le focus après la suppression de `nom` : la suivante, sinon la précédente ; null sinon. */
export function voisin(liste: readonly FonctionSaisie[], nom: string): string | null {
  const i = liste.findIndex((d) => d.nom === nom)
  if (i < 0 || liste.length < 2) return null
  return (liste[i + 1] ?? liste[i - 1]).nom
}

/** Change la saisie de la fonction `nom`. */
export function changerTexte(liste: readonly FonctionSaisie[], nom: string, texte: string): FonctionSaisie[] {
  return liste.map((d) => (d.nom === nom ? { ...d, texte } : d))
}

/**
 * Fonction étudiée : celle choisie si elle existe et est lisible, sinon la première lisible ; −1 s'il n'y en a aucune.
 * `lisibles[i]` : la i-ième fonction de la liste est lue sans erreur.
 */
export function rangEtudie(liste: readonly FonctionSaisie[], lisibles: readonly boolean[], choix: string): number {
  const i = liste.findIndex((d) => d.nom === choix)
  if (i >= 0 && lisibles[i]) return i
  return lisibles.findIndex(Boolean)
}
