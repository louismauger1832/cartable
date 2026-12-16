/**
 * Logique pure des vues Google (aucun import Electron : testée par vitest).
 * - filtre des domaines où les vues ont le droit de naviguer ;
 * - reconnaissance des liens PDF (Drive, Classroom, liens directs) et adresse de téléchargement ;
 * - détection du refus de connexion Google ;
 * - agent utilisateur « Chrome stable ».
 */

/** Hôtes exacts autorisés en navigation principale (contrat J3 + étapes nécessaires de la connexion Google). */
const HOTES_AUTORISES = new Set([
  'accounts.google.com',
  'classroom.google.com',
  'mail.google.com',
  'drive.google.com',
  'docs.google.com',
  // Ajouts nécessaires (écart noté) : la connexion Google passe par accounts.youtube.com (pose des cookies),
  // et les liens de Classroom/Gmail passent par le redirecteur www.google.com/url.
  'accounts.youtube.com',
  'www.google.com',
  'drive.usercontent.google.com'
])

/** Suffixes autorisés (sous-domaines). */
const SUFFIXES_AUTORISES = ['.googleusercontent.com', '.gstatic.com']

/**
 * accounts.google.fr, accounts.google.co.uk, accounts.google.com.br : la connexion pose aussi ses cookies sur le
 * domaine du pays. Codes pays à 2 lettres SEULEMENT (jamais .top, .xyz, .app… qui n'appartiennent pas à Google).
 */
const RE_ACCOUNTS_PAYS = /^accounts\.google\.(?:[a-z]{2}|co\.[a-z]{2}|com\.[a-z]{2})$/

/** decodeURIComponent qui ne lève jamais d'exception (séquence %ZZ, UTF-8 tronqué…) : renvoie alors le texte brut. */
export function decoderSur(texte: string): string {
  try {
    return decodeURIComponent(texte)
  } catch {
    return texte
  }
}

function analyser(url: string): URL | null {
  try {
    return new URL(url)
  } catch {
    return null
  }
}

/** La vue a-t-elle le droit d'afficher cette adresse ? (https uniquement, domaines Google nécessaires). */
export function domaineAutorise(url: string): boolean {
  const u = analyser(url)
  if (!u || u.protocol !== 'https:' || u.username || u.password) return false
  const hote = u.hostname.toLowerCase()
  if (HOTES_AUTORISES.has(hote) || RE_ACCOUNTS_PAYS.test(hote)) return true
  return SUFFIXES_AUTORISES.some((s) => hote.endsWith(s) && hote.length > s.length)
}

/** Page de connexion Google (point de départ possible d'une connexion SSO d'établissement). */
export function estPageConnexionGoogle(url: string): boolean {
  const u = analyser(url)
  return !!u && u.protocol === 'https:' && (u.hostname === 'accounts.google.com' || RE_ACCOUNTS_PAYS.test(u.hostname))
}

/**
 * Connexion SSO (ENT, Microsoft…) : une navigation https HORS Google n'est tolérée que si elle part de la page de
 * connexion Google, ou si la vue est déjà dans ce parcours ; il se termine au retour sur un domaine Google.
 */
export function navigationSsoPermise(urlActuelle: string, cible: string, dejaEnSso: boolean): boolean {
  const c = analyser(cible)
  if (!c || c.protocol !== 'https:' || c.username || c.password) return false
  return dejaEnSso || estPageConnexionGoogle(urlActuelle)
}

/** Adresse que l'on peut confier au navigateur par défaut (http/https seulement). */
export function ouvrableDehors(url: string): boolean {
  const u = analyser(url)
  return !!u && (u.protocol === 'https:' || u.protocol === 'http:')
}

/** Déballe le redirecteur de Google (https://www.google.com/url?q=<cible>) ; renvoie l'adresse telle quelle sinon. */
export function deballerRedirection(url: string): string {
  const u = analyser(url)
  if (!u) return url
  const hote = u.hostname.toLowerCase()
  if ((hote === 'www.google.com' || hote === 'google.com') && u.pathname === '/url') {
    const cible = u.searchParams.get('q') ?? u.searchParams.get('url')
    if (cible && ouvrableDehors(cible)) return cible
  }
  return url
}

const RE_ID = /^[A-Za-z0-9_-]{10,}$/

/** Identifiant de fichier Drive contenu dans un lien Drive/Docs « fichier » (pas un document Google Docs natif). */
export function idFichierDrive(url: string): string | null {
  const u = analyser(url)
  if (!u || u.protocol !== 'https:') return null
  const hote = u.hostname.toLowerCase()
  if (hote !== 'drive.google.com' && hote !== 'docs.google.com' && hote !== 'drive.usercontent.google.com') return null
  // /file/d/<id>/…, /file/u/0/d/<id>/…
  const m = u.pathname.match(/^\/file(?:\/u\/\d+)?\/d\/([^/]+)/)
  if (m && RE_ID.test(m[1])) return m[1]
  // /open?id=…, /uc?id=…, /u/0/uc?id=…, /download?id=…
  if (/^(?:\/u\/\d+)?\/(?:open|uc|download)\/?$/.test(u.pathname)) {
    const id = u.searchParams.get('id')
    if (id && RE_ID.test(id)) return id
  }
  return null
}

/** Compte Google visé par le lien (authuser=N ou /u/N/), s'il est précisé. */
export function compteDuLien(url: string): number | null {
  const u = analyser(url)
  if (!u) return null
  const a = u.searchParams.get('authuser')
  if (a !== null && /^\d{1,2}$/.test(a)) return Number(a)
  const m = u.pathname.match(/\/u\/(\d{1,2})\//)
  return m ? Number(m[1]) : null
}

/** Adresse de téléchargement direct d'un fichier Drive (suit la redirection vers drive.usercontent.google.com). */
export function urlTelechargementDrive(id: string, compte: number | null = null): string {
  const base = `https://drive.google.com/uc?export=download&id=${encodeURIComponent(id)}`
  return compte === null ? base : `${base}&authuser=${compte}`
}

export type LienPdf =
  | { type: 'drive'; id: string; telechargement: string }
  | { type: 'direct'; telechargement: string }

/**
 * Le lien mène-t-il (probablement) à un PDF à ouvrir dans le lecteur ?
 * - lien Drive « fichier » : on ne connaît pas encore le type, le téléchargement le dira (sinon repli sur Drive) ;
 * - lien https dont le chemin finit par .pdf.
 */
export function analyserLienPdf(brut: string): LienPdf | null {
  const url = deballerRedirection(brut)
  const id = idFichierDrive(url)
  if (id) return { type: 'drive', id, telechargement: urlTelechargementDrive(id, compteDuLien(url)) }
  const u = analyser(url)
  if (u && u.protocol === 'https:' && /\.pdf$/i.test(decoderSur(u.pathname))) return { type: 'direct', telechargement: u.href }
  return null
}

/** Page « Ce navigateur ou cette application ne sont peut-être pas sécurisés » (ou erreur OAuth disallowed_useragent). */
export function estRefusConnexion(url: string): boolean {
  const u = analyser(url)
  if (!u) return false
  const hote = u.hostname.toLowerCase()
  if (hote !== 'accounts.google.com' && !RE_ACCOUNTS_PAYS.test(hote)) return false
  const chemin = u.pathname.toLowerCase()
  return (
    /\/signin\/(?:v\d\/)?(?:rejected|deniedsigninrejected)/.test(chemin) ||
    chemin.includes('deniedsigninrejected') ||
    /disallowed_useragent/i.test(u.search)
  )
}

/** Version majeure de Chromium (« 140.0.7339.80 » → 140). */
export function versionMajeure(versionChrome: string): number {
  const n = parseInt(versionChrome, 10)
  return Number.isFinite(n) && n > 0 ? n : 140
}

/**
 * Agent utilisateur de Chrome stable pour Windows, au format réduit de Chrome (« Chrome/140.0.0.0 »),
 * sans « Electron » ni « Cartable », pour que Google accepte la connexion.
 */
export function agentUtilisateurChrome(versionChrome: string): string {
  return (
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) ' +
    `Chrome/${versionMajeure(versionChrome)}.0.0.0 Safari/537.36`
  )
}

/** En-tête Sec-CH-UA d'un Chrome stable de même version (remplace une liste qui ne cite pas « Google Chrome »). */
export function secChUaChrome(versionChrome: string): string {
  const v = versionMajeure(versionChrome)
  return `"Google Chrome";v="${v}", "Chromium";v="${v}", "Not.A/Brand";v="99"`
}

/** Nom de fichier lu dans un en-tête Content-Disposition (filename*=UTF-8''… prioritaire). */
export function nomDepuisContentDisposition(entete: string | null | undefined): string | null {
  if (!entete) return null
  const etoile = entete.match(/filename\*\s*=\s*(?:UTF-8|utf-8)?'[^']*'([^;]+)/)
  if (etoile) {
    try {
      return nettoyerNomFichier(decodeURIComponent(etoile[1].trim().replace(/^"|"$/g, '')))
    } catch {
      /* encodage invalide : on tente filename= */
    }
  }
  const simple = entete.match(/filename\s*=\s*("([^"]*)"|[^;]+)/i)
  if (simple) return nettoyerNomFichier((simple[2] ?? simple[1]).trim())
  return null
}

const LONGUEUR_NOM_MAX = 120
/** Noms réservés par Windows, avec ou sans extension, toute casse (« nul.txt » ouvre le périphérique NUL, pas un fichier). */
const RESERVES = /^(?:con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³]|conin\$|conout\$)(?:\s*\..*)?$/i

/**
 * Nom de fichier sûr pour Windows : sans dossier ni caractère interdit, sans point ni espace final, jamais un nom réservé (CON,
 * NUL, COM1…, préfixé par « _ »), 120 caractères au plus en gardant l'extension.
 */
export function nettoyerNomFichier(nom: string): string | null {
  const base = nom.split(/[\\/]/).pop() ?? ''
  const sansFin = (t: string): string => t.replace(/[. ]+$/, '')
  // eslint-disable-next-line no-control-regex
  let propre = sansFin(base.replace(/[<>:"|?*\u0000-\u001f]/g, '_').replace(/^\.+/, '').trim())
  if (propre.length > LONGUEUR_NOM_MAX) {
    const extension = /\.[^.\s]{1,16}$/.exec(propre)?.[0] ?? ''
    propre = sansFin(propre.slice(0, LONGUEUR_NOM_MAX - extension.length)) + extension
  }
  if (RESERVES.test(propre)) propre = `_${propre}`
  return propre || null
}

/** Nom lisible d'un PDF depuis son adresse (dernier segment du chemin), à défaut d'en-tête. */
export function nomDepuisUrl(url: string): string | null {
  const u = analyser(url)
  if (!u) return null
  const segment = u.pathname.split('/').filter(Boolean).pop()
  if (!segment) return null
  return nettoyerNomFichier(decoderSur(segment))
}

/** Le fichier commence-t-il par « %PDF- » ? (la norme tolère des octets parasites dans les 1024 premiers octets) */
export function commenceParPdf(octets: Uint8Array): boolean {
  const fin = Math.min(octets.length - 5, 1024)
  for (let i = 0; i <= fin; i++) {
    if (octets[i] === 0x25 && octets[i + 1] === 0x50 && octets[i + 2] === 0x44 && octets[i + 3] === 0x46 && octets[i + 4] === 0x2d) {
      return true
    }
  }
  return false
}

/** Message lisible pour un échec de chargement du cadre principal (codes réseau de Chromium). */
export function messageErreurReseau(code: number, description: string): string {
  switch (code) {
    case -106:
      return 'Pas de connexion Internet.'
    case -105:
    case -137:
      return 'Google est introuvable : vérifie ta connexion.'
    case -7:
    case -118:
      return 'Google met trop de temps à répondre.'
    case -101:
    case -102:
    case -109:
      return 'La connexion à Google a été coupée.'
    case -21:
      return 'Le réseau a changé pendant le chargement.'
    default:
      return `Chargement impossible (${description || `code ${code}`}).`
  }
}

/** Clé d'un lien PDF (pour retenir ceux qui se sont révélés ne pas être des PDF). */
export function cleLienPdf(lien: LienPdf): string {
  return lien.type === 'drive' ? `drive:${lien.id}` : lien.telechargement
}

export interface ContexteLien {
  /** Liens déjà vérifiés qui ne sont pas des PDF. */
  nonPdf: ReadonlySet<string>
  /** Adresse actuelle de la vue (pour la tolérance SSO). */
  urlActuelle: string
  enSso: boolean
  /** Ouverture d'une nouvelle fenêtre (jamais de SSO dans ce cas). */
  nouvelleFenetre: boolean
}

export type DecisionLien =
  | { type: 'pdf'; lien: LienPdf; cible: string }
  | { type: 'google'; cible: string }
  | { type: 'sso' }
  | { type: 'dehors'; cible: string }
  | { type: 'bloquer' }

/**
 * Sort d'un lien ouvert depuis une page Google : lecteur PDF, vue Google, parcours SSO, navigateur, ou blocage.
 * Ne lève JAMAIS d'exception : toute erreur imprévue donne « bloquer » (échec fermé).
 */
export function deciderLien(url: string, ctx: ContexteLien): DecisionLien {
  try {
    const cible = deballerRedirection(url)
    const lien = analyserLienPdf(cible)
    if (lien && !ctx.nonPdf.has(cleLienPdf(lien))) return { type: 'pdf', lien, cible }
    if (domaineAutorise(cible)) return { type: 'google', cible }
    if (!ctx.nouvelleFenetre && navigationSsoPermise(ctx.urlActuelle, cible, ctx.enSso)) return { type: 'sso' }
    if (ouvrableDehors(cible)) return { type: 'dehors', cible }
    return { type: 'bloquer' }
  } catch {
    return { type: 'bloquer' }
  }
}
