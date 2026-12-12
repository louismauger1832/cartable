import type { PhaseGoogle } from '../../shared/connecteurs'
import type { FilLu, ListeFils, MessageLu, PieceJointe, ResumeFil } from '../../shared/gmail'
import { assainirHtml, decoderEntites, texteEnHtml, type OptionsAssainir } from './assainir'
import type { LibelleBrut } from './libelles'
import { LONGUEUR_MAX_EN_TETE, analyserAdresse, analyserListeAdresses, decoderMotsEncodes, enTete, type AnalyseMessage, type PartieGmail } from './mime'

/**
 * Mise en forme des fils Gmail (logique pure, testée) : résumé d'un fil pour la liste, message lu (HTML assaini),
 * validation du cache local.
 */

export interface MessageBrut {
  id: string
  threadId?: string
  labelIds?: string[]
  snippet?: string
  internalDate?: string
  payload?: PartieGmail
}

export interface FilBrut {
  id: string
  historyId?: string
  snippet?: string
  messages?: MessageBrut[]
}

export const SANS_OBJET = '(sans objet)'

function dateMessage(m: MessageBrut): number {
  const interne = Number(m.internalDate)
  if (Number.isFinite(interne) && interne > 0) return interne
  const d = Date.parse(enTete(m.payload?.headers, 'Date') ?? '')
  return Number.isFinite(d) ? d : 0
}

function trier(messages: MessageBrut[] | undefined): MessageBrut[] {
  return [...(messages ?? [])].sort((a, b) => dateMessage(a) - dateMessage(b))
}

function objetDe(m: MessageBrut | undefined): string {
  const s = decoderMotsEncodes((enTete(m?.payload?.headers, 'Subject') ?? '').slice(0, LONGUEUR_MAX_EN_TETE)).replace(/\s+/g, ' ').trim()
  return s || SANS_OBJET
}

function aPieceJointe(m: MessageBrut): boolean {
  const type = (m.payload?.mimeType || enTete(m.payload?.headers, 'Content-Type') || '').toLowerCase()
  return type.startsWith('multipart/mixed')
}

/** Résumé d'un fil (format « metadata ») pour la liste. `moi` : adresse du compte (affichée « moi »). */
export function resumerFil(fil: FilBrut, moi: string | null): ResumeFil {
  const messages = trier(fil.messages)
  const dernier = messages[messages.length - 1]
  const noms: string[] = []
  for (const m of messages) {
    const p = analyserAdresse(enTete(m.payload?.headers, 'From') ?? '')
    const nom = moi && p.adresse.toLowerCase() === moi.toLowerCase() ? 'moi' : p.nom
    if (nom && !noms.includes(nom)) noms.push(nom)
  }
  const expediteurs = noms.length > 3 ? `${noms[0]} … ${noms.slice(-2).join(', ')}` : noms.join(', ')
  return {
    id: fil.id,
    expediteurs: expediteurs || '(expéditeur inconnu)',
    objet: objetDe(messages[0]),
    extrait: decoderEntites(dernier?.snippet ?? fil.snippet ?? '').replace(/\s+/g, ' ').trim(),
    date: dernier ? dateMessage(dernier) : 0,
    nonLu: messages.some((m) => m.labelIds?.includes('UNREAD')),
    pieceJointe: messages.some(aPieceJointe),
    nbMessages: messages.length,
    version: fil.historyId ?? ''
  }
}

/** Corps décodé d'un message (HTML et/ou texte), lu par le principal. */
export interface CorpsDecode {
  html: string | null
  texte: string | null
}

export function construireMessage(
  m: MessageBrut,
  analyse: AnalyseMessage,
  corps: CorpsDecode,
  options: OptionsAssainir
): { message: MessageLu; imagesDistantes: string[] } {
  const h = m.payload?.headers
  let html = ''
  let fond: MessageLu['fond'] = 'sombre'
  let imagesBloquees = 0
  let imagesDistantes: string[] = []
  if (corps.html !== null && corps.html.trim()) {
    const r = assainirHtml(corps.html, options)
    html = r.html
    imagesBloquees = r.imagesBloquees
    imagesDistantes = r.imagesDistantes
    fond = 'clair'
  } else if (corps.texte !== null) {
    html = assainirHtml(texteEnHtml(corps.texte)).html
  }
  const piecesJointes: PieceJointe[] = analyse.piecesJointes.map(({ partId, nom, type, taille, pdf }) => ({ partId, nom, type, taille, pdf }))
  return {
    message: {
      id: m.id,
      de: analyserAdresse(enTete(h, 'From') ?? ''),
      a: analyserListeAdresses(enTete(h, 'To')),
      cc: analyserListeAdresses(enTete(h, 'Cc')),
      date: dateMessage(m),
      extrait: decoderEntites(m.snippet ?? '').replace(/\s+/g, ' ').trim(),
      nonLu: Boolean(m.labelIds?.includes('UNREAD')),
      html,
      fond,
      imagesBloquees,
      piecesJointes
    },
    imagesDistantes
  }
}

/** Messages d'un fil dans l'ordre chronologique, avec l'objet du premier. */
export function messagesTries(fil: FilBrut): MessageBrut[] {
  return trier(fil.messages)
}

export function objetFil(fil: FilBrut): string {
  return objetDe(trier(fil.messages)[0])
}

/** Adresse web du fil (ou de la boîte de réception) dans Gmail. */
export function lienGmail(filId: string | null): string {
  return filId ? `https://mail.google.com/mail/u/0/#all/${encodeURIComponent(filId)}` : 'https://mail.google.com/mail/u/0/#inbox'
}

// ---------- Validation des entrées IPC ----------

export const idValide = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{6,32}$/i.test(v)
export const dossierValide = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(v)
export const partieValide = (v: unknown): v is string => typeof v === 'string' && /^[0-9]{1,4}(?:\.[0-9]{1,4}){0,8}$/.test(v)

// ---------- Cache local ----------

export interface ListeEnCache extends ListeFils {
  pageSuivante: string | null
}

export const VERSION_CACHE = 2

export interface CacheGmail {
  /** Changée quand l'assainisseur change : les mails gardés avec l'ancien filtrage ne doivent plus être affichés. */
  version: typeof VERSION_CACHE
  compte: string | null
  historyId: string | null
  majA: number | null
  libelles: LibelleBrut[]
  boiteNonLus: number | null
  listes: Record<string, ListeEnCache>
  /** Fils lus récemment (lecture hors ligne), du plus ancien au plus récent. */
  fils: FilLu[]
}

export const MAX_FILS_EN_CACHE = 15
export const MAX_FILS_PAR_LISTE = 100
/** Un fil trop lourd (HTML énorme) n'est pas gardé sur le disque. */
export const TAILLE_MAX_FIL_EN_CACHE = 400 * 1024

export function cacheVide(compte: string | null): CacheGmail {
  return { version: VERSION_CACHE, compte, historyId: null, majA: null, libelles: [], boiteNonLus: null, listes: {}, fils: [] }
}

const estObjet = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

function resumeValide(v: unknown): v is ResumeFil {
  return (
    estObjet(v) &&
    idValide(v.id) &&
    typeof v.expediteurs === 'string' &&
    typeof v.objet === 'string' &&
    typeof v.extrait === 'string' &&
    typeof v.date === 'number' &&
    typeof v.nonLu === 'boolean' &&
    typeof v.pieceJointe === 'boolean' &&
    typeof v.nbMessages === 'number' &&
    typeof v.version === 'string'
  )
}

function filLuValide(v: unknown): v is FilLu {
  return (
    estObjet(v) &&
    idValide(v.id) &&
    typeof v.objet === 'string' &&
    Array.isArray(v.messages) &&
    v.messages.every((m) => estObjet(m) && idValide(m.id) && typeof m.html === 'string' && Array.isArray(m.piecesJointes))
  )
}

/** Relit le cache ; null s'il est absent, illisible ou d'une autre version (il sera reconstruit). */
export function lireCache(texte: string): CacheGmail | null {
  let brut: unknown
  try {
    brut = JSON.parse(texte)
  } catch {
    return null
  }
  if (!estObjet(brut) || brut.version !== VERSION_CACHE) return null
  const cache = cacheVide(typeof brut.compte === 'string' ? brut.compte : null)
  cache.historyId = typeof brut.historyId === 'string' ? brut.historyId : null
  cache.majA = typeof brut.majA === 'number' ? brut.majA : null
  cache.boiteNonLus = typeof brut.boiteNonLus === 'number' ? brut.boiteNonLus : null
  if (Array.isArray(brut.libelles)) {
    cache.libelles = brut.libelles.filter(
      (l): l is LibelleBrut => estObjet(l) && typeof l.id === 'string' && typeof l.name === 'string'
    )
  }
  if (estObjet(brut.listes)) {
    for (const [id, l] of Object.entries(brut.listes)) {
      if (!estObjet(l) || !Array.isArray(l.fils)) continue
      cache.listes[id] = {
        dossierId: id,
        fils: l.fils.filter(resumeValide).slice(0, MAX_FILS_PAR_LISTE),
        suivante: l.suivante === true,
        majA: typeof l.majA === 'number' ? l.majA : null,
        pageSuivante: typeof l.pageSuivante === 'string' ? l.pageSuivante : null
      }
    }
  }
  if (Array.isArray(brut.fils)) cache.fils = brut.fils.filter(filLuValide).slice(-MAX_FILS_EN_CACHE)
  return cache
}

/**
 * Le cache doit-il être effacé ? Oui après une déconnexion (ou le fichier client oublié), et dès que le compte
 * connecté n'est pas celui des mails gardés. Une erreur passagère (`erreur`, `connexion`) garde le cache.
 */
export function doitEffacerCache(g: { phase: PhaseGoogle; compte: string | null }, cache: CacheGmail): boolean {
  if (g.phase === 'deconnecte' || g.phase === 'non_configure') return true
  const vide = cache.compte === null && cache.majA === null
  return g.phase === 'connecte' && !vide && g.compte?.toLowerCase() !== cache.compte?.toLowerCase()
}

/** Garde un fil lu dans le cache (le plus récent en dernier), sans dépasser les limites. */
export function memoriserFil(cache: CacheGmail, fil: FilLu): void {
  cache.fils = cache.fils.filter((f) => f.id !== fil.id)
  if (JSON.stringify(fil).length <= TAILLE_MAX_FIL_EN_CACHE) cache.fils.push(fil)
  if (cache.fils.length > MAX_FILS_EN_CACHE) cache.fils = cache.fils.slice(-MAX_FILS_EN_CACHE)
}

/** Reporte l'état lu / non lu d'un fil dans toutes les listes et le fil en cache (sans attendre Google). */
export function marquerDansListes(cache: CacheGmail, filId: string, nonLu: boolean): void {
  for (const l of Object.values(cache.listes)) {
    for (const f of l.fils) if (f.id === filId) f.nonLu = nonLu
  }
  for (const f of cache.fils) {
    if (f.id === filId) for (const m of f.messages) m.nonLu = nonLu
  }
}
