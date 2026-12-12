import type { PieceJointe, Personne } from '../../shared/gmail'

/**
 * Analyse des messages renvoyés par l'API Gmail (format « full ») — logique pure, testée :
 * décodage base64url, jeux de caractères, mots encodés RFC 2047, adresses, choix du corps (HTML ou texte),
 * pièces jointes et images intégrées (cid:).
 */

export interface EnTeteGmail {
  name: string
  value: string
}

export interface PartieGmail {
  partId?: string
  mimeType?: string
  filename?: string
  headers?: EnTeteGmail[]
  body?: { size?: number; data?: string; attachmentId?: string }
  parts?: PartieGmail[]
}

/** Contenu d'une partie : données déjà présentes (base64url) ou à télécharger (attachmentId). */
export interface ContenuPartie {
  partId: string
  data?: string
  attachmentId?: string
  charset?: string
  taille: number
}

export interface PieceBrute extends PieceJointe {
  attachmentId?: string
  data?: string
}

export interface ImageIntegree {
  cid: string
  type: string
  partId: string
  taille: number
  attachmentId?: string
  data?: string
}

export interface AnalyseMessage {
  html: ContenuPartie | null
  texte: ContenuPartie | null
  piecesJointes: PieceBrute[]
  images: ImageIntegree[]
}

// ---------- Décodage ----------

export function decoderBase64Url(s: string): Uint8Array {
  const normal = s.replace(/[\s=]/g, '').replace(/-/g, '+').replace(/_/g, '/')
  return new Uint8Array(Buffer.from(normal, 'base64'))
}

const ALIAS_CHARSET: Record<string, string> = {
  'us-ascii': 'windows-1252',
  ascii: 'windows-1252',
  latin1: 'iso-8859-1',
  'latin-1': 'iso-8859-1',
  utf8: 'utf-8',
  cp1252: 'windows-1252'
}

function decodeur(charset: string | undefined): TextDecoder | null {
  if (!charset) return null
  const c = charset.trim().replace(/^["']|["']$/g, '').toLowerCase()
  try {
    return new TextDecoder(ALIAS_CHARSET[c] ?? c)
  } catch {
    return null
  }
}

/**
 * Octets → texte. L'API Gmail renvoie souvent les parties texte déjà en UTF-8 quel que soit le charset annoncé :
 * des octets UTF-8 valides contenant des caractères non ASCII sont donc lus en UTF-8 ; sinon le charset annoncé
 * est utilisé (windows-1252 à défaut, le cas le plus courant des vieux mails français).
 */
export function decoderTexte(octets: Uint8Array, charset?: string): string {
  const ascii = octets.every((o) => o < 0x80)
  if (!ascii) {
    try {
      return new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(octets)
    } catch {
      // Pas de l'UTF-8 : charset annoncé ci-dessous.
    }
  }
  const d = decodeur(charset)
  if (d && d.encoding !== 'utf-8') return d.decode(octets)
  return new TextDecoder(ascii ? 'utf-8' : 'windows-1252').decode(octets)
}

/** Mots encodés RFC 2047 (`=?utf-8?B?…?=`, `=?iso-8859-1?Q?…?=`) ; l'API les décode d'habitude, c'est un filet. */
export function decoderMotsEncodes(s: string): string {
  if (!s.includes('=?')) return s
  return s
    .replace(/(=\?[^?\s]+\?[bBqQ]\?[^?\s]*\?=)\s+(?==\?[^?\s]+\?[bBqQ]\?[^?\s]*\?=)/g, '$1')
    .replace(/=\?([^?\s]+)\?([bBqQ])\?([^?\s]*)\?=/g, (m, charset: string, mode: string, texte: string) => {
      let octets: Uint8Array
      if (mode.toUpperCase() === 'B') {
        octets = new Uint8Array(Buffer.from(texte, 'base64'))
      } else {
        const t = texte.replace(/_/g, ' ')
        const liste: number[] = []
        for (let i = 0; i < t.length; i++) {
          if (t[i] === '=' && /^[0-9a-fA-F]{2}$/.test(t.slice(i + 1, i + 3))) {
            liste.push(parseInt(t.slice(i + 1, i + 3), 16))
            i += 2
          } else liste.push(t.charCodeAt(i) & 0xff)
        }
        octets = new Uint8Array(liste)
      }
      const d = decodeur(charset.split('*')[0])
      return d ? d.decode(octets) : m
    })
}

export function enTete(entetes: EnTeteGmail[] | undefined, nom: string): string | undefined {
  const n = nom.toLowerCase()
  return entetes?.find((e) => e.name.toLowerCase() === n)?.value
}

/** Paramètre d'un en-tête structuré (`charset` de Content-Type, `filename` de Content-Disposition). */
export function parametre(valeur: string | undefined, nom: string): string | undefined {
  if (!valeur) return undefined
  const s = valeur.slice(0, LONGUEUR_MAX_EN_TETE)
  const re = new RegExp(`(?:^|;)\\s*${nom}\\s*=\\s*(?:"([^"]*)"|([^;\\s]*))`, 'i')
  const m = re.exec(s)
  return m ? (m[1] ?? m[2]) : undefined
}

// ---------- Adresses ----------

/**
 * En-têtes coupés avant toute analyse : ils viennent de l'expéditeur et sont lus pour la LISTE, donc sans même ouvrir
 * le mail, dans le processus principal. Un vrai objet, une vraie adresse font bien moins.
 */
export const LONGUEUR_MAX_ADRESSE = 1_000
export const LONGUEUR_MAX_EN_TETE = 4_000
const LONGUEUR_MAX_LISTE = 50_000
const MAX_ADRESSES = 200
const LONGUEUR_MAX_NOM = 300

/** Coupe « nom <adresse> » au DERNIER chevron ouvrant ; null si le texte ne finit pas par « > ». */
function separerAdresse(s: string): { nom: string; adresse: string } | null {
  const t = s.trimEnd()
  const ouvrant = t.endsWith('>') ? t.lastIndexOf('<') : -1
  if (ouvrant < 0) return null
  // L'adresse est lue à la fin, même si le nom est démesuré : couper l'en-tête par le début cacherait le vrai expéditeur.
  const adresse = t.slice(ouvrant + 1, -1).slice(0, LONGUEUR_MAX_ADRESSE).trim()
  return { nom: t.slice(0, Math.min(ouvrant, LONGUEUR_MAX_ADRESSE)), adresse }
}

/** « Mme Martin <martin@lycee.fr> », « "Martin, Anne" <a@b.fr> », « a@b.fr » → { nom, adresse }. */
export function analyserAdresse(brut: string): Personne {
  const direct = separerAdresse(brut)
  const decode = direct ? '' : decoderMotsEncodes(brut.slice(0, LONGUEUR_MAX_ADRESSE))
  const p = direct ?? separerAdresse(decode)
  if (p) {
    const nom = decoderMotsEncodes(p.nom).trim().replace(/^"(.*)"$/, '$1').replace(/\\(.)/g, '$1').trim()
    return { nom: nom || p.adresse.split('@')[0] || p.adresse, adresse: p.adresse }
  }
  const adresse = decode.trim().replace(/^"(.*)"$/, '$1')
  return { nom: adresse.split('@')[0] || adresse, adresse }
}

/** Liste d'adresses séparées par des virgules (hors guillemets et chevrons). */
export function analyserListeAdresses(entete: string | undefined): Personne[] {
  if (!entete) return []
  const brut = entete.slice(0, LONGUEUR_MAX_LISTE)
  const morceaux: string[] = []
  let guillemets = false
  let chevrons = 0
  let debut = 0
  for (let i = 0; i < brut.length; i++) {
    const c = brut[i]
    if (c === '"' && brut[i - 1] !== '\\') guillemets = !guillemets
    else if (!guillemets && c === '<') chevrons++
    else if (!guillemets && c === '>') chevrons = Math.max(0, chevrons - 1)
    else if (c === ',' && !guillemets && chevrons === 0) {
      morceaux.push(brut.slice(debut, i))
      debut = i + 1
    }
  }
  morceaux.push(brut.slice(debut))
  return morceaux.map((x) => x.trim()).filter(Boolean).slice(0, MAX_ADRESSES).map(analyserAdresse)
}

// ---------- Corps et pièces jointes ----------

function estPdf(type: string, nom: string): boolean {
  return type === 'application/pdf' || /\.pdf$/i.test(nom)
}

/** Parcourt l'arbre MIME : premier corps HTML et premier corps texte, pièces jointes, images intégrées. */
export function analyserMessage(racine: PartieGmail | undefined): AnalyseMessage {
  const analyse: AnalyseMessage = { html: null, texte: null, piecesJointes: [], images: [] }
  const parcourir = (p: PartieGmail, profondeur: number): void => {
    if (profondeur > 30) return
    const type = (p.mimeType ?? '').toLowerCase()
    const contentType = enTete(p.headers, 'Content-Type')
    const disposition = (enTete(p.headers, 'Content-Disposition') ?? '').toLowerCase()
    const nomBrut = p.filename || parametre(enTete(p.headers, 'Content-Disposition'), 'filename') || ''
    const nom = decoderMotsEncodes(nomBrut.slice(0, LONGUEUR_MAX_EN_TETE)).trim().slice(0, LONGUEUR_MAX_NOM)
    const cid = enTete(p.headers, 'Content-ID')?.trim().replace(/^<|>$/g, '')
    const taille = p.body?.size ?? 0
    const partId = p.partId ?? ''

    if (type.startsWith('multipart/') || (type === 'message/rfc822' && p.parts?.length)) {
      for (const enfant of p.parts ?? []) parcourir(enfant, profondeur + 1)
      return
    }
    const estPieceJointe = disposition.startsWith('attachment') || nom !== ''
    if (!estPieceJointe && (type === 'text/html' || type === 'text/plain')) {
      const contenu: ContenuPartie = {
        partId,
        data: p.body?.data,
        attachmentId: p.body?.attachmentId,
        charset: parametre(contentType, 'charset'),
        taille
      }
      if (type === 'text/html' && !analyse.html) analyse.html = contenu
      else if (type === 'text/plain' && !analyse.texte) analyse.texte = contenu
      return
    }
    if (cid && type.startsWith('image/') && !disposition.startsWith('attachment')) {
      analyse.images.push({ cid, type, partId, taille, attachmentId: p.body?.attachmentId, data: p.body?.data })
      return
    }
    if (!p.body?.attachmentId && !p.body?.data) return
    if (!partId) return
    const nomFinal = nom || (type === 'application/pdf' ? 'Document.pdf' : 'Pièce jointe')
    analyse.piecesJointes.push({
      partId,
      nom: nomFinal,
      type: type || 'application/octet-stream',
      taille,
      pdf: estPdf(type, nomFinal),
      attachmentId: p.body?.attachmentId,
      data: p.body?.data
    })
  }
  if (racine) parcourir(racine, 0)
  return analyse
}

/** Nom de fichier sûr pour Windows (enregistrement d'une pièce jointe). */
export function nomFichierSur(nom: string): string {
  const s = nom
    .slice(0, LONGUEUR_MAX_NOM)
    .replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g, '_')
    .replace(/^[\s.]+|[\s.]+$/g, '')
    .slice(0, 150)
  if (!s) return 'Pièce jointe'
  return /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(s) ? `_${s}` : s
}
