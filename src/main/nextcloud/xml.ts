/**
 * Lecture des réponses WebDAV (XML), écrite à la main et testée. Une seule passe sur le texte ; taille, profondeur et
 * nombre d'éléments bornés. Refuse toute DTD et toute entité autre que les cinq prédéfinies et les références
 * numériques : aucune entité externe, aucune expansion.
 */

/** 24 Mo : environ 20 000 fichiers dans un même dossier. */
export const TAILLE_MAX_XML = 24 * 1024 * 1024
const PROFONDEUR_MAX = 64
const ELEMENTS_MAX = 600_000
/** La table des espaces de noms est recopiée par chaque balise qui en déclare : sans borne, la lecture ne serait plus linéaire. */
const ESPACES_MAX = 32
const ATTRIBUTS_MAX = 32

export class XmlInvalide extends Error {
  constructor(raison: string) {
    super(`XML refusé : ${raison}`)
    this.name = 'XmlInvalide'
  }
}

export interface Noeud {
  /** Espace de noms (URI) et nom local. */
  ns: string
  nom: string
  texte: string
  enfants: Noeud[]
}

const ENTITES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

function decoderTexte(brut: string): string {
  let sortie = ''
  let pos = 0
  for (;;) {
    const i = brut.indexOf('&', pos)
    if (i < 0) return sortie + brut.slice(pos)
    sortie += brut.slice(pos, i)
    // Une référence est courte : recherche bornée (pas de balayage répété jusqu'à la fin).
    const reference = brut.slice(i + 1, i + 12)
    const fin = reference.indexOf(';')
    if (fin < 0) throw new XmlInvalide('référence sans fin')
    const nom = reference.slice(0, fin)
    const numerique = /^#(?:x([0-9a-fA-F]{1,6})|([0-9]{1,7}))$/.exec(nom)
    if (numerique) {
      const code = numerique[1] ? parseInt(numerique[1], 16) : Number(numerique[2])
      if (code === 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) throw new XmlInvalide('caractère')
      sortie += String.fromCodePoint(code)
    } else if (Object.hasOwn(ENTITES, nom)) {
      sortie += ENTITES[nom]
    } else {
      throw new XmlInvalide('entité inconnue')
    }
    pos = i + fin + 2
  }
}

const NOM = /[A-Za-z_][\w.-]*(?::[A-Za-z_][\w.-]*)?/y
const ESPACES = /\s*/y

export function analyserXml(xml: string): Noeud {
  if (xml.length > TAILLE_MAX_XML) throw new XmlInvalide('trop gros')
  const pile: Array<{ noeud: Noeud; qualifie: string; espaces: Map<string, string> }> = []
  let racine: Noeud | null = null
  let nombre = 0
  let pos = xml.charCodeAt(0) === 0xfeff ? 1 : 0

  const apres = (motif: string, debut: number): number => {
    const i = xml.indexOf(motif, debut)
    if (i < 0) throw new XmlInvalide('balise sans fin')
    return i + motif.length
  }
  const lireNom = (): string => {
    NOM.lastIndex = pos
    const m = NOM.exec(xml)
    if (!m) throw new XmlInvalide('nom')
    pos = NOM.lastIndex
    return m[0]
  }
  const passerEspaces = (): void => {
    ESPACES.lastIndex = pos
    ESPACES.exec(xml)
    pos = ESPACES.lastIndex
  }
  const ajouterTexte = (texte: string): void => {
    const haut = pile[pile.length - 1]
    if (haut) haut.noeud.texte += texte
    else if (texte.trim()) throw new XmlInvalide('texte hors élément')
  }

  while (pos < xml.length) {
    const i = xml.indexOf('<', pos)
    if (i < 0) {
      ajouterTexte(decoderTexte(xml.slice(pos)))
      break
    }
    if (i > pos) ajouterTexte(decoderTexte(xml.slice(pos, i)))
    pos = i + 1
    const c = xml[pos]
    if (c === '?') {
      pos = apres('?>', pos)
      continue
    }
    if (c === '!') {
      if (xml.startsWith('!--', pos)) {
        pos = apres('-->', pos + 3)
      } else if (xml.startsWith('![CDATA[', pos)) {
        const fin = apres(']]>', pos + 8)
        ajouterTexte(xml.slice(pos + 8, fin - 3))
        pos = fin
      } else {
        throw new XmlInvalide('DTD')
      }
      continue
    }
    if (c === '/') {
      pos++
      const qualifie = lireNom()
      passerEspaces()
      if (xml[pos] !== '>') throw new XmlInvalide('balise de fin')
      pos++
      if (pile.pop()?.qualifie !== qualifie) throw new XmlInvalide('balises croisées')
      continue
    }

    // Balise ouvrante.
    if (++nombre > ELEMENTS_MAX) throw new XmlInvalide('trop d’éléments')
    if (pile.length >= PROFONDEUR_MAX) throw new XmlInvalide('trop profond')
    if (pile.length === 0 && racine) throw new XmlInvalide('deux racines')
    const qualifie = lireNom()
    const herites = pile[pile.length - 1]?.espaces ?? new Map<string, string>()
    let espaces = herites
    let vide = false
    let attributs = 0
    for (;;) {
      passerEspaces()
      if (xml[pos] === '>') {
        pos++
        break
      }
      if (xml.startsWith('/>', pos)) {
        pos += 2
        vide = true
        break
      }
      if (++attributs > ATTRIBUTS_MAX) throw new XmlInvalide('trop d’attributs')
      const attribut = lireNom()
      passerEspaces()
      if (xml[pos] !== '=') throw new XmlInvalide('attribut')
      pos++
      passerEspaces()
      const guillemet = xml[pos]
      if (guillemet !== '"' && guillemet !== "'") throw new XmlInvalide('attribut')
      const fin = apres(guillemet, pos + 1)
      const valeur = xml.slice(pos + 1, fin - 1)
      pos = fin
      if (attribut === 'xmlns' || attribut.startsWith('xmlns:')) {
        if (espaces === herites) espaces = new Map(herites)
        espaces.set(attribut === 'xmlns' ? '' : attribut.slice(6), decoderTexte(valeur))
        if (espaces.size > ESPACES_MAX) throw new XmlInvalide('trop d’espaces de noms')
      }
    }
    const deux = qualifie.indexOf(':')
    const ns = espaces.get(deux < 0 ? '' : qualifie.slice(0, deux))
    if (ns === undefined && deux >= 0) throw new XmlInvalide('préfixe inconnu')
    const noeud: Noeud = { ns: ns ?? '', nom: deux < 0 ? qualifie : qualifie.slice(deux + 1), texte: '', enfants: [] }
    const parent = pile[pile.length - 1]
    if (parent) parent.noeud.enfants.push(noeud)
    else racine = noeud
    if (!vide) pile.push({ noeud, qualifie, espaces })
  }
  if (pile.length > 0 || !racine) throw new XmlInvalide('document incomplet')
  return racine
}

export const NS_DAV = 'DAV:'
export const NS_OC = 'http://owncloud.org/ns'

export function enfant(n: Noeud, ns: string, nom: string): Noeud | undefined {
  return n.enfants.find((e) => e.nom === nom && e.ns === ns)
}

/** Une `response` d'un `multistatus` : son adresse et ses propriétés trouvées (statut 200). */
export interface ReponseDav {
  href: string
  proprietes: Noeud[]
}

export function lireMultistatus(xml: string): ReponseDav[] {
  const racine = analyserXml(xml)
  if (racine.ns !== NS_DAV || racine.nom !== 'multistatus') throw new XmlInvalide('pas un multistatus')
  const reponses: ReponseDav[] = []
  for (const r of racine.enfants) {
    if (r.ns !== NS_DAV || r.nom !== 'response') continue
    const href = enfant(r, NS_DAV, 'href')?.texte.trim()
    if (!href) throw new XmlInvalide('réponse sans adresse')
    const proprietes: Noeud[] = []
    for (const p of r.enfants) {
      if (p.ns !== NS_DAV || p.nom !== 'propstat') continue
      if (!/^HTTP\/[\d.]+ 200\b/.test(enfant(p, NS_DAV, 'status')?.texte.trim() ?? '')) continue
      proprietes.push(...(enfant(p, NS_DAV, 'prop')?.enfants ?? []))
    }
    reponses.push({ href, proprietes })
  }
  return reponses
}
