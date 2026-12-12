/**
 * Assainissement du HTML des mails (logique pure, testée, écrite à la main : aucune dépendance).
 *
 * Principe : LISTE BLANCHE + RE-SÉRIALISATION. Le HTML reçu est découpé en jetons (balises, attributs, texte) ; seuls
 * les éléments et attributs autorisés sont réécrits par ce module, avec des valeurs décodées, vérifiées puis
 * ré-échappées. Rien du HTML d'origine n'est recopié tel quel, sauf du texte dont `<` et `>` sont échappés et du CSS
 * filtré dont `<` est retiré : le navigateur relit donc exactement la structure voulue ici, même si ce découpage
 * diffère du sien sur du HTML tordu (il peut au pire afficher moins de contenu, jamais exécuter quoi que ce soit).
 *
 * - Supprimés avec leur contenu : script, style (filtré à part), iframe, object, embed, svg, math, template,
 *   formulaires, médias, title, textarea, noscript… ; supprimés sans leur contenu : html, head, body, form, button,
 *   balises inconnues.
 * - Attributs : liste blanche de présentation (aucun on*, srcset, formaction, xlink…) ; `href` seulement http(s) et
 *   mailto ; `src` d'image : data:image (raster), cid: (image intégrée) ou http(s) via `imageDistante` (bloquée si
 *   elle renvoie null).
 * - CSS (attribut style et blocs <style>) : voir css.ts ; url() passe par les mêmes règles que les images.
 * - Coût linéaire et tailles bornées partout : ce code tourne dans le processus principal, un mail piégé ne doit pas
 *   pouvoir figer l'appli (tests de durée dans assainir.test.ts).
 */

import { assainirDeclarations, assainirFeuille, type Image } from './css'

export interface OptionsAssainir {
  /** Image distante http(s) : data URL à afficher, ou null pour la bloquer (par défaut : bloquée). */
  imageDistante?: (url: string) => string | null
  /** Image intégrée (cid:…, sans « cid: ») : data URL, ou null. */
  imageCid?: (cid: string) => string | null
}

export interface ResultatAssainir {
  html: string
  /** Nombre d'images distantes différentes bloquées. */
  imagesBloquees: number
  /** Adresses des images distantes rencontrées (sans doublon, 100 au plus). */
  imagesDistantes: string[]
}

/** Au-delà, le HTML est coupé (un mail normal fait quelques dizaines de Ko). */
export const TAILLE_MAX_HTML = 3 * 1024 * 1024
const MAX_IMAGES_DISTANTES = 100

const VIDES = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'keygen', 'link', 'meta', 'param', 'source', 'track', 'wbr'])

const AUTORISES = new Set([
  'a', 'abbr', 'acronym', 'address', 'article', 'aside', 'b', 'bdi', 'bdo', 'big', 'blockquote', 'br', 'caption',
  'center', 'cite', 'code', 'col', 'colgroup', 'dd', 'del', 'details', 'dfn', 'div', 'dl', 'dt', 'em', 'figcaption',
  'figure', 'font', 'footer', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hr', 'i', 'img', 'ins', 'kbd', 'li',
  'main', 'mark', 'nav', 'ol', 'p', 'pre', 'q', 's', 'samp', 'section', 'small', 'span', 'strike', 'strong', 'sub',
  'summary', 'sup', 'table', 'tbody', 'td', 'tfoot', 'th', 'thead', 'time', 'tr', 'tt', 'u', 'ul', 'var', 'wbr'
])

/** Contenu brut (pas de balises dedans) : ignoré jusqu'à la balise fermante correspondante. */
const TEXTE_BRUT = new Set(['script', 'style', 'textarea', 'title', 'xmp', 'iframe', 'noembed', 'noframes', 'noscript', 'plaintext'])

/** Éléments supprimés avec tout leur contenu (balises imbriquées comprises). */
const SUPPRIMES_AVEC_CONTENU = new Set([
  'svg', 'math', 'object', 'applet', 'template', 'select', 'video', 'audio', 'canvas', 'map', 'frameset', 'datalist',
  'picture', 'dialog', 'head'
])

const ATTRIBUTS_GLOBAUX = new Set([
  'align', 'alt', 'bgcolor', 'border', 'cellpadding', 'cellspacing', 'class', 'color', 'cols', 'colspan', 'dir',
  'face', 'height', 'hspace', 'lang', 'nowrap', 'rowspan', 'size', 'span', 'start', 'style', 'summary', 'title',
  'valign', 'vspace', 'width', 'reversed', 'datetime', 'open', 'abbr', 'scope', 'headers', 'clear', 'noshade'
])
const ATTRIBUTS_TYPE = new Set(['ol', 'ul', 'li'])
const ATTRIBUT_FOND = new Set(['table', 'td', 'th', 'tr'])

// ---------- Entités ----------

const ENTITES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', colon: ':', tab: '\t', newline: '\n',
  sol: '/', lpar: '(', rpar: ')', period: '.', comma: ',', excl: '!', num: '#', dollar: '$', percnt: '%', plus: '+',
  equals: '=', quest: '?', commat: '@', lsqb: '[', rsqb: ']', lowbar: '_', grave: '`', lcub: '{', rcub: '}',
  verbar: '|', semi: ';', bsol: '\\', ast: '*', hyphen: '-', dash: '-',
  eacute: 'é', Eacute: 'É', egrave: 'è', Egrave: 'È', ecirc: 'ê', Ecirc: 'Ê', euml: 'ë', agrave: 'à', Agrave: 'À',
  acirc: 'â', Acirc: 'Â', auml: 'ä', ccedil: 'ç', Ccedil: 'Ç', icirc: 'î', Icirc: 'Î', iuml: 'ï', ocirc: 'ô',
  Ocirc: 'Ô', ouml: 'ö', ucirc: 'û', ugrave: 'ù', Ugrave: 'Ù', uuml: 'ü', oelig: 'œ', OElig: 'Œ', aelig: 'æ',
  laquo: '«', raquo: '»', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', hellip: '…', ndash: '–', mdash: '—',
  euro: '€', copy: '©', reg: '®', trade: '™', deg: '°', middot: '·', bull: '•', shy: '­', times: '×',
  divide: '÷', sect: '§', para: '¶', zwnj: '‌', zwj: '‍'
}
const ENTITES_MIN: Record<string, string> = Object.fromEntries(
  Object.entries(ENTITES).filter(([k]) => k === k.toLowerCase())
)

function caractere(code: number): string {
  if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return '�'
  return String.fromCodePoint(code)
}

/**
 * Décode les références de caractères : numériques (avec ou sans « ; ») et nommées courantes (avec « ; »).
 * Une entité inconnue reste telle quelle (elle sera échappée à la sortie).
 */
export function decoderEntites(s: string): string {
  if (!s.includes('&')) return s
  return s.replace(/&(?:#[xX]([0-9a-fA-F]{1,8});?|#([0-9]{1,9});?|([a-zA-Z][a-zA-Z0-9]{1,31});)/g, (m, hex, dec, nom) => {
    if (hex) return caractere(parseInt(hex, 16))
    if (dec) return caractere(parseInt(dec, 10))
    const n = nom as string
    if (Object.hasOwn(ENTITES, n)) return ENTITES[n]
    const min = n.toLowerCase()
    return Object.hasOwn(ENTITES_MIN, min) ? ENTITES_MIN[min] : m
  })
}

export function echapperTexte(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

export function echapperAttribut(s: string): string {
  return echapperTexte(s).replace(/"/g, '&quot;')
}

// ---------- Adresses ----------

/** Retire les espaces de bord et les caractères de contrôle que les navigateurs ignorent ; null si d'autres restent. */
function nettoyerUrl(brut: string): string | null {
  // Bords retirés par indice : une expression régulière ancrée à la fin relirait chaque suite d'espaces.
  let debut = 0
  let fin = brut.length
  while (debut < fin && brut.charCodeAt(debut) <= 0x20) debut++
  while (fin > debut && brut.charCodeAt(fin - 1) <= 0x20) fin--
  const s = brut.slice(debut, fin).replace(/[\t\n\r]/g, '')
  if (/[\u0000-\u001f\u007f]/.test(s)) return null
  return s
}

/** Lien cliquable sûr : http(s) (adresse valide) ou mailto. Renvoie l'adresse nettoyée, sinon null. */
export function lienSur(brut: string): string | null {
  // `brut` est une valeur d'attribut déjà décodée (par assainirHtml ou par le DOM du rendu).
  const s = nettoyerUrl(brut)
  if (!s || s.length > 4096) return null
  if (/^mailto:/i.test(s)) return /^mailto:[^\s"'<>]*$/i.test(s) ? s : null
  if (!/^https?:\/\//i.test(s)) return null
  try {
    const u = new URL(s)
    return u.protocol === 'http:' || u.protocol === 'https:' ? s : null
  } catch {
    return null
  }
}

const DATA_IMAGE = /^data:image\/(?:png|jpe?g|gif|webp|bmp|avif);base64,[a-z0-9+/=\s]+$/i
const TAILLE_MAX_DATA_URL = 4 * 1024 * 1024
const LONGUEUR_MAX_URL_IMAGE = 8 * 1024

/** Total des data: URL écrites pour un message : une même grosse image répétée mille fois saturerait la mémoire. */
export const TAILLE_MAX_IMAGES_ECRITES = 48 * 1024 * 1024

class ContexteImages {
  readonly distantes: string[] = []
  readonly bloquees = new Set<string>()
  private ecrit = 0
  constructor(private readonly options: OptionsAssainir) {}

  /** Image à écrire si c'est bien une image raster et que le total reste raisonnable. */
  private ecrire(src: string | null): Image {
    if (!src || this.ecrit + src.length > TAILLE_MAX_IMAGES_ECRITES || !DATA_IMAGE.test(src)) return null
    this.ecrit += src.length
    return { src }
  }

  /** Résout une adresse d'image : src à écrire, image bloquée (distante), ou refusée (null). */
  readonly resoudre = (brut: string): Image => {
    const s = nettoyerUrl(brut)
    if (!s) return null
    if (/^data:/i.test(s)) return s.length <= TAILLE_MAX_DATA_URL ? this.ecrire(s.replace(/\s/g, '')) : null
    if (/^cid:/i.test(s)) {
      const cid = s.slice(4).replace(/^<|>$/g, '')
      return this.ecrire(this.options.imageCid?.(decodeURIComponentSur(cid)) ?? null)
    }
    if (s.length > LONGUEUR_MAX_URL_IMAGE) return null
    if (/^https?:\/\//i.test(s)) {
      try {
        const u = new URL(s)
        if (u.protocol !== 'http:' && u.protocol !== 'https:') return null
      } catch {
        return null
      }
      if (!this.distantes.includes(s) && this.distantes.length < MAX_IMAGES_DISTANTES) this.distantes.push(s)
      const r = this.ecrire(this.options.imageDistante?.(s) ?? null)
      if (r) return r
      this.bloquees.add(s)
      return { bloquee: true }
    }
    // Adresse relative, javascript:, file:, etc. : refusée (une adresse relative viserait les fichiers de l'appli).
    return null
  }
}

function decodeURIComponentSur(s: string): string {
  try {
    return decodeURIComponent(s)
  } catch {
    return s
  }
}

// ---------- HTML ----------

interface Attribut {
  nom: string
  valeur: string
}

function sortieAttributs(element: string, attributs: Attribut[], images: ContexteImages): string {
  const sortie: string[] = []
  let estBloquee = false
  for (const { nom, valeur } of attributs) {
    const v = decoderEntites(valeur)
    if (nom === 'style') {
      const css = assainirDeclarations(v, images.resoudre)
      if (css) sortie.push(`style="${echapperAttribut(css)}"`)
    } else if (nom === 'href') {
      if (element !== 'a') continue
      const lien = lienSur(v)
      if (lien) sortie.push(`href="${echapperAttribut(lien)}"`)
    } else if (nom === 'src') {
      if (element !== 'img') continue
      const r = images.resoudre(v)
      if (r && 'src' in r) sortie.push(`src="${echapperAttribut(r.src)}"`)
      else if (r) estBloquee = true
    } else if (nom === 'background') {
      if (!ATTRIBUT_FOND.has(element)) continue
      const r = images.resoudre(v)
      if (r && 'src' in r) sortie.push(`background="${echapperAttribut(r.src)}"`)
    } else if (nom === 'type') {
      if (ATTRIBUTS_TYPE.has(element) && /^[a-zA-Z0-9]{1,10}$/.test(v)) sortie.push(`type="${v}"`)
    } else if (ATTRIBUTS_GLOBAUX.has(nom)) {
      sortie.push(v === '' ? nom : `${nom}="${echapperAttribut(v)}"`)
    }
  }
  if (element === 'a' && sortie.some((x) => x.startsWith('href='))) sortie.push('target="_blank"', 'rel="noopener noreferrer"')
  if (estBloquee) sortie.push('data-cartable-bloquee=""')
  return sortie.length ? ` ${sortie.join(' ')}` : ''
}

/** Lit les attributs d'une balise à partir de `i` ; renvoie la position après `>` (ou la fin du texte). */
function lireAttributs(html: string, i: number): { attributs: Attribut[]; fin: number; complet: boolean } {
  const attributs: Attribut[] = []
  const vus = new Set<string>()
  const n = html.length
  while (i < n) {
    while (i < n && /[\s/]/.test(html[i])) i++
    if (i >= n) break
    if (html[i] === '>') return { attributs, fin: i + 1, complet: true }
    let j = i + 1 // le premier caractère du nom peut être « = » (règle HTML)
    while (j < n && !/[\s/>=]/.test(html[j])) j++
    const nom = html.slice(i, j).toLowerCase()
    i = j
    while (i < n && /\s/.test(html[i])) i++
    let valeur = ''
    if (html[i] === '=') {
      i++
      while (i < n && /\s/.test(html[i])) i++
      const q = html[i]
      if (q === '"' || q === "'") {
        const fermeture = html.indexOf(q, i + 1)
        if (fermeture < 0) return { attributs, fin: n, complet: false }
        valeur = html.slice(i + 1, fermeture)
        i = fermeture + 1
      } else {
        const debut = i
        while (i < n && !/[\s>]/.test(html[i])) i++
        valeur = html.slice(debut, i)
      }
    }
    if (!vus.has(nom)) {
      vus.add(nom)
      attributs.push({ nom, valeur })
    }
  }
  return { attributs, fin: n, complet: false }
}

/** Assainit le HTML d'un mail (voir l'en-tête du fichier). */
export function assainirHtml(source: string, options: OptionsAssainir = {}): ResultatAssainir {
  const html = source.length > TAILLE_MAX_HTML ? source.slice(0, TAILLE_MAX_HTML) : source
  const images = new ContexteImages(options)
  const corps: string[] = []
  const styles: string[] = []
  /** Élément supprimé avec son contenu en cours de saut (et profondeur d'imbrication). */
  let saut: { nom: string; profondeur: number } | null = null
  const n = html.length
  let i = 0

  const texte = (t: string): void => {
    if (!saut && t) corps.push(t.replace(/</g, '&lt;').replace(/>/g, '&gt;'))
  }

  while (i < n) {
    const lt = html.indexOf('<', i)
    if (lt < 0) {
      texte(html.slice(i))
      break
    }
    texte(html.slice(i, lt))
    i = lt
    if (html.startsWith('<!--', i)) {
      const fin = html.indexOf('-->', i + 4)
      i = fin < 0 ? n : fin + 3
      continue
    }
    const suivant = html[i + 1]
    if (suivant === '!' || suivant === '?') {
      const fin = html.indexOf('>', i + 2)
      i = fin < 0 ? n : fin + 1
      continue
    }
    const fermante = suivant === '/'
    const debutNom = i + (fermante ? 2 : 1)
    const m = /[a-zA-Z][^\s/>\u0000]*/y
    m.lastIndex = debutNom
    const trouve = m.exec(html)
    if (!trouve) {
      if (fermante) {
        // « </ » sans nom : ignoré jusqu'au prochain « > » (comme le navigateur).
        const fin = html.indexOf('>', i + 2)
        i = fin < 0 ? n : fin + 1
      } else {
        texte('<')
        i++
      }
      continue
    }
    const nom = trouve[0].toLowerCase()
    const lu = lireAttributs(html, debutNom + trouve[0].length)
    i = lu.fin
    if (!lu.complet) break // balise non terminée en fin de texte : ignorée, comme le navigateur

    if (fermante) {
      if (saut) {
        if (nom === saut.nom && --saut.profondeur === 0) saut = null
      } else if (AUTORISES.has(nom) && !VIDES.has(nom)) corps.push(`</${nom}>`)
      continue
    }

    if (TEXTE_BRUT.has(nom)) {
      const re = new RegExp(`</${nom}[\\s/>]`, 'ig')
      re.lastIndex = i
      const fin = re.exec(html)
      const contenu = html.slice(i, fin ? fin.index : n)
      if (fin) {
        const ferme = html.indexOf('>', fin.index)
        i = ferme < 0 ? n : ferme + 1
      } else i = n
      if (nom === 'style' && !saut) {
        const css = assainirFeuille(contenu, images.resoudre)
        if (css) styles.push(css)
      }
      continue
    }

    if (saut) {
      if (nom === saut.nom && !VIDES.has(nom)) saut.profondeur++
      continue
    }
    if (SUPPRIMES_AVEC_CONTENU.has(nom)) {
      if (!VIDES.has(nom)) saut = { nom, profondeur: 1 }
      continue
    }
    if (!AUTORISES.has(nom)) continue
    corps.push(`<${nom}${sortieAttributs(nom, lu.attributs, images)}>`)
  }

  const feuille = styles.length ? `<style>\n${styles.join('\n')}\n</style>\n` : ''
  return {
    html: feuille + corps.join(''),
    imagesBloquees: images.bloquees.size,
    imagesDistantes: images.distantes
  }
}

/** Mail en texte brut → HTML (échappé, liens http(s) cliquables, retours à la ligne gardés). */
export function texteEnHtml(source: string): string {
  const texte = source.slice(0, TAILLE_MAX_HTML)
  const morceaux: string[] = []
  const re = /\bhttps?:\/\/[^\s<>"'«»]+/gi
  let dernier = 0
  for (let m = re.exec(texte); m; m = re.exec(texte)) {
    let url = m[0]
    // Ponctuation finale qui n'appartient pas au lien (« voir https://exemple.fr. »).
    let fin = url.length
    while ('.,;:!?)]'.includes(url[fin - 1])) fin--
    url = url.slice(0, fin)
    morceaux.push(echapperTexte(texte.slice(dernier, m.index)))
    morceaux.push(`<a href="${echapperAttribut(url)}">${echapperTexte(url)}</a>`)
    dernier = m.index + url.length
    re.lastIndex = dernier
  }
  morceaux.push(echapperTexte(texte.slice(dernier)))
  return `<div style="white-space: pre-wrap; overflow-wrap: anywhere">${morceaux.join('')}</div>`
}
