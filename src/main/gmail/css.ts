/**
 * Filtrage du CSS des mails (attribut style et blocs <style>) : logique pure, testée, utilisée par assainir.ts.
 *
 * Deux règles de construction :
 * - COÛT LINÉAIRE. Le code tourne dans le processus principal : une expression régulière à coût quadratique sur un
 *   mail piégé figerait toute l'appli. Tout ce qui cherche un délimiteur (url(), accolades, guillemets) avance donc
 *   caractère par caractère sans jamais relire ce qui précède, et s'arrête à la première malformation.
 * - CHAQUE MORCEAU ÉCRIT EST COMPLET. Un sélecteur ou une valeur dont les guillemets ne se referment pas est refusé :
 *   une chaîne laissée ouverte changerait le sens des morceaux suivants.
 */

/** Image résolue : adresse à écrire, image distante bloquée, ou adresse refusée (null). */
export type Image = { src: string } | { bloquee: true } | null
export type ResoudreImage = (brut: string) => Image

/** Longueur maximale d'une valeur CSS ou d'un sélecteur, adresses url() non comprises. */
const MAX_VALEUR = 8 * 1024
/** Bloc <style> plus gros que ça : ignoré en entier (une newsletter chargée fait environ 100 Ko). */
export const TAILLE_MAX_CSS = 1024 * 1024

const PROPRIETE = /^-?[a-z][a-z0-9-]{0,60}$/
const PROPRIETES_INTERDITES = new Set(['behavior', '-moz-binding', '-ms-behavior', 'binding', '-webkit-binding'])
/** attr() est refusé : il irait chercher dans un attribut HTML une valeur que ce filtre n'a pas vue. */
const VALEUR_INTERDITE =
  /expression\s*\(|javascript\s*:|vbscript\s*:|-moz-binding|behavior|@import|[\\<>{}]|(?:^|[^a-z-])(?:-webkit-)?(?:image-set|image|cross-fade|element|src|paint|attr)\s*\(/i
/** Positions permises ; fixed et sticky (et toute valeur calculée) sont refusées. */
const POSITION = /^(?:static|relative|absolute)(?:\s*!\s*important)?$/i
/**
 * Unités liées à la HAUTEUR de la fenêtre (vh, dvh, vmin, cqh…). La hauteur du cadre suit celle du mail : un mail
 * qui dépend de la hauteur du cadre grandirait sans fin. vw reste permis (la largeur est fixée par Cartable).
 */
const UNITE_HAUTEUR = /[\d.](?:[sld]?v|cq)(?:h|b|i|min|max)(?![a-z0-9_-])/i
/** Conditions @media liées à la hauteur du cadre : même raison. */
const MEDIA_HAUTEUR = /height|orientation|aspect-ratio/i
/** Sélecteurs qui viseraient l'hôte de la racine d'ombre, donc l'appli elle-même. */
const SELECTEUR_INTERDIT = /[\\@;}]|url\s*\(|expression|:host|::slotted|::part/i

const estEspace = (c: string | undefined): boolean => c === ' ' || c === '\t' || c === '\n' || c === '\r' || c === '\f'

function sansCommentaires(css: string): string {
  return css.replace(/\/\*[\s\S]*?(?:\*\/|$)/g, ' ')
}

/** Vrai si toutes les chaînes sont refermées sur leur ligne (une fin de ligne coupe une chaîne en CSS). */
function chainesCompletes(s: string): boolean {
  let guillemet: string | null = null
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (guillemet === null) {
      if (c === '"' || c === "'") guillemet = c
    } else if (c === guillemet) guillemet = null
    else if (c === '\n' || c === '\r' || c === '\f') return false
  }
  return guillemet === null
}

/** Découpe sur `;` hors parenthèses et guillemets. */
function decouper(s: string): string[] {
  const morceaux: string[] = []
  let profondeur = 0
  let guillemet: string | null = null
  let debut = 0
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (guillemet) {
      if (c === guillemet) guillemet = null
    } else if (c === '"' || c === "'") guillemet = c
    else if (c === '(') profondeur++
    else if (c === ')') profondeur = Math.max(0, profondeur - 1)
    else if (c === ';' && profondeur === 0) {
      morceaux.push(s.slice(debut, i))
      debut = i + 1
    }
  }
  morceaux.push(s.slice(debut))
  return morceaux
}

interface Url {
  adresse: string
  fin: number
}

/** Lit un url() dont la parenthèse ouvrante est en `i - 1` ; null s'il est mal formé. Une seule lecture en avant. */
function lireUrl(s: string, i: number): Url | null {
  while (estEspace(s[i])) i++
  const q = s[i]
  let adresse: string
  if (q === '"' || q === "'") {
    const fin = s.indexOf(q, i + 1)
    if (fin < 0) return null
    adresse = s.slice(i + 1, fin)
    i = fin + 1
  } else {
    const debut = i
    while (i < s.length && s[i] !== ')' && s[i] !== '(' && s[i] !== '"' && s[i] !== "'" && !estEspace(s[i])) i++
    adresse = s.slice(debut, i)
  }
  while (estEspace(s[i])) i++
  return s[i] === ')' ? { adresse, fin: i + 1 } : null
}

/** Valeur d'une déclaration, url() résolues ; null si elle doit être supprimée. */
function assainirValeur(prop: string, valeur: string, resoudre: ResoudreImage): string | null {
  const sortie: string[] = []
  /** Texte hors des url(), seul soumis aux règles ci-dessus (une adresse data: peut contenir « 3vh »). */
  const hors: string[] = []
  let longueurHors = 0
  let refusee = false
  let debut = 0
  const garder = (fin: number): void => {
    sortie.push(valeur.slice(debut, fin))
    hors.push(valeur.slice(debut, fin))
    longueurHors += fin - debut
  }
  let i = 0
  while (i < valeur.length) {
    const c = valeur[i]
    if (c === '"' || c === "'") {
      const fin = valeur.indexOf(c, i + 1)
      if (fin < 0) return null
      i = fin + 1
      continue
    }
    if ((c === 'u' || c === 'U') && /^url$/i.test(valeur.slice(i, i + 3))) {
      let j = i + 3
      while (estEspace(valeur[j])) j++
      if (valeur[j] !== '(') {
        i = j
        continue
      }
      if (i > 0 && /[\w-]/.test(valeur[i - 1])) return null
      const u = lireUrl(valeur, j + 1)
      if (!u) return null
      garder(i)
      const r = resoudre(u.adresse)
      if (r && 'src' in r) sortie.push(`url("${r.src}")`)
      else {
        sortie.push('none')
        if (!r) refusee = true
      }
      hors.push(' ')
      i = u.fin
      debut = i
      continue
    }
    i++
  }
  garder(valeur.length)
  if (longueurHors > MAX_VALEUR) return null
  // Image refusée dans une propriété qui ne serait plus valide avec « none ».
  if (refusee && !/^(?:background|background-image|list-style|list-style-image)$/.test(prop)) return null
  const texte = hors.join('')
  if (VALEUR_INTERDITE.test(texte) || UNITE_HAUTEUR.test(texte) || !chainesCompletes(texte)) return null
  if (prop === 'position' && !POSITION.test(texte.trim())) return null
  return sortie.join('')
}

/** Déclarations CSS (contenu d'un attribut style ou d'un bloc de règle) filtrées. */
export function assainirDeclarations(css: string, resoudre: ResoudreImage): string {
  const sorties: string[] = []
  for (const brute of decouper(sansCommentaires(css))) {
    const deuxPoints = brute.indexOf(':')
    if (deuxPoints < 0) continue
    const prop = brute.slice(0, deuxPoints).trim().toLowerCase()
    const valeur = brute.slice(deuxPoints + 1).trim()
    if (!PROPRIETE.test(prop) || PROPRIETES_INTERDITES.has(prop) || !valeur) continue
    const v = assainirValeur(prop, valeur, resoudre)
    if (v !== null) sorties.push(`${prop}: ${v}`)
  }
  return sorties.join('; ')
}

/** Position de l'accolade fermante qui correspond à l'ouvrante en `debut` (ou la fin du texte). */
function finBloc(css: string, debut: number): number {
  let profondeur = 0
  let guillemet: string | null = null
  for (let i = debut; i < css.length; i++) {
    const c = css[i]
    if (guillemet) {
      if (c === guillemet) guillemet = null
    } else if (c === '"' || c === "'") guillemet = c
    else if (c === '{') profondeur++
    else if (c === '}') {
      profondeur--
      if (profondeur === 0) return i
    }
  }
  return css.length
}

/** Feuille de style d'un bloc <style> : règles et @media / @supports filtrés, le reste des @-règles supprimé. */
export function assainirFeuille(css: string, resoudre: ResoudreImage, profondeur = 0): string {
  if (css.length > TAILLE_MAX_CSS) return ''
  const s = sansCommentaires(css).replace(/</g, '')
  const sorties: string[] = []
  let i = 0
  while (i < s.length) {
    while (i < s.length && (estEspace(s[i]) || s[i] === ';')) i++
    if (i >= s.length) break
    const regleAt = s[i] === '@'
    // Une seule lecture en avant par règle : jamais de recherche jusqu'à la fin du texte à chaque tour.
    let j = i
    while (j < s.length && s[j] !== '{' && !(regleAt && s[j] === ';')) j++
    if (j >= s.length) break
    if (s[j] === ';') {
      i = j + 1 // @import, @charset, @namespace : supprimés
      continue
    }
    const fin = finBloc(s, j)
    const prelude = s.slice(i, j).trim()
    i = fin + 1
    if (!prelude || prelude.length > MAX_VALEUR || !chainesCompletes(prelude)) continue
    if (regleAt) {
      // @font-face, @keyframes, @page, @container, @layer… : supprimés.
      const m = /^@(media|supports)\b(.*)$/is.exec(prelude)
      if (!m || profondeur >= 3 || /url\s*\(|[\;{}]/i.test(m[2])) continue
      const type = m[1].toLowerCase()
      if (type === 'media' && (MEDIA_HAUTEUR.test(m[2]) || UNITE_HAUTEUR.test(m[2]))) continue
      const interieur = assainirFeuille(s.slice(j + 1, fin), resoudre, profondeur + 1)
      if (interieur) sorties.push(`@${type} ${m[2].trim()} {\n${interieur}\n}`)
      continue
    }
    if (SELECTEUR_INTERDIT.test(prelude)) continue
    const decl = assainirDeclarations(s.slice(j + 1, fin), resoudre)
    if (decl) sorties.push(`${prelude} { ${decl} }`)
  }
  return sorties.join('\n')
}
