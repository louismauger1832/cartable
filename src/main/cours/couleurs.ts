/**
 * Couleur stable par matière (logique pure, testée). Palette sobre, lisible sur le fond graphite. Une matière garde
 * sa couleur d'une actualisation à l'autre (attributions gardées dans le cache) ; une nouvelle matière prend la
 * couleur donnée par son identifiant, ou la suivante libre si elle est déjà prise.
 */

export const PALETTE_MATIERES: readonly string[] = [
  '#6b8fd6', // bleu
  '#4fa3a5', // sarcelle
  '#7fae5a', // vert
  '#c9a03f', // ocre
  '#d27a4f', // orange
  '#c75f6f', // framboise
  '#a070c8', // violet
  '#5aa0d0', // ciel
  '#b5799e', // mauve
  '#8a96a8' // ardoise
]

/** Empreinte FNV-1a 32 bits d'une chaîne (stable, sans dépendance). */
export function empreinte(texte: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < texte.length; i++) {
    h ^= texte.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

/**
 * Attribue un indice de palette à chaque matière. `anciennes` : attributions précédentes (cache), toujours gardées.
 * Les nouvelles matières sont traitées dans l'ordre de leur identifiant (résultat indépendant de l'ordre reçu).
 * Au-delà de 10 matières, les couleurs se répètent.
 */
export function attribuerCouleurs(ids: readonly string[], anciennes: Readonly<Record<string, number>> = {}): Record<string, number> {
  const n = PALETTE_MATIERES.length
  const resultat: Record<string, number> = {}
  const prises = new Set<number>()
  for (const id of ids) {
    const a = anciennes[id]
    if (typeof a === 'number' && Number.isInteger(a) && a >= 0 && a < n) {
      resultat[id] = a
      prises.add(a)
    }
  }
  const nouvelles = ids.filter((id) => !(id in resultat)).sort()
  for (const id of nouvelles) {
    const depart = empreinte(id) % n
    let choix = depart
    if (prises.size < n) {
      while (prises.has(choix)) choix = (choix + 1) % n
    }
    resultat[id] = choix
    prises.add(choix)
  }
  return resultat
}

export function couleurDe(indice: number): string {
  return PALETTE_MATIERES[((indice % PALETTE_MATIERES.length) + PALETTE_MATIERES.length) % PALETTE_MATIERES.length]
}
