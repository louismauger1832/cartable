/**
 * Wolfram|Alpha (J5a), logique pure sans Electron (testée dans requete.test.ts) : URL de l'API Full Results v2, masque
 * de la clé pour le journal, lien vers la page wolframalpha.com, lecture de la réponse JSON et messages d'erreur.
 */
export const URL_API = 'https://api.wolframalpha.com/v2/query'
export const DELAI_MS = 15_000
export const QUESTION_MAX = 300
/** Réponse JSON de l'API : au-delà, elle est refusée. */
export const REPONSE_MAX = 2 * 1024 * 1024
/** Pods gardés au plus (une entrée par sous-pod) et images téléchargées au plus. */
export const PODS_MAX = 12
export const IMAGES_MAX = 8
/** Taille d'une image et de l'ensemble des images d'une réponse. */
export const IMAGE_MAX = 1024 * 1024
export const IMAGES_TOTAL_MAX = 4 * 1024 * 1024

/** Messages montrés tels quels (tutoiement). */
export const MESSAGES = {
  sansCle: 'Ajoute ta clé Wolfram dans Paramètres → Connecteurs.',
  questionVide: 'La question est vide.',
  questionLongue: `La question dépasse ${QUESTION_MAX} caractères : raccourcis-la.`,
  cleRefusee: 'Wolfram|Alpha refuse ta clé (AppID) : vérifie-la dans Paramètres → Connecteurs.',
  quotaWolfram: 'Wolfram|Alpha refuse : le quota de ta clé est épuisé. Ouvre le lien pour voir la réponse sur wolframalpha.com.',
  quotaLocal: 'Tu as utilisé les 2 000 questions gratuites de ce mois. Ouvre le lien pour voir la réponse sur wolframalpha.com.',
  delai: `Wolfram|Alpha n’a pas répondu en ${DELAI_MS / 1000} s : réessaie dans un instant.`,
  reseau: 'Wolfram|Alpha est injoignable : vérifie ta connexion Internet.',
  rienTrouve: 'Wolfram|Alpha n’a rien trouvé pour cette question.',
  illisible: 'Réponse de Wolfram|Alpha illisible : réessaie, ou ouvre le lien.',
  occupe: 'Trop de questions en attente : attends la réponse aux précédentes.',
  cleInvalide: 'Cette clé n’a pas la forme d’un AppID Wolfram (lettres, chiffres et tirets, ex. ABC123-DEF456GHIJ).',
  chiffrement: 'Chiffrement Windows indisponible : la clé ne peut pas être gardée sur ce PC.'
} as const

/** AppID : lettres, chiffres et tirets (forme habituelle « XXXXXX-XXXXXXXXXX »), assez large pour les variantes. */
export function validerCle(saisie: unknown): string | null {
  if (typeof saisie !== 'string') return null
  const cle = saisie.trim()
  return /^[A-Za-z0-9][A-Za-z0-9-]{5,63}$/.test(cle) ? cle : null
}

export type Question = { ok: true; question: string } | { ok: false; erreur: string }

export function validerQuestion(saisie: unknown): Question {
  if (typeof saisie !== 'string') return { ok: false, erreur: MESSAGES.questionVide }
  // Espaces et caractères de contrôle ramenés à un seul espace.
  // eslint-disable-next-line no-control-regex
  const question = saisie.replace(/[\s\u0000-\u001f\u007f]+/g, ' ').trim()
  if (!question) return { ok: false, erreur: MESSAGES.questionVide }
  if (question.length > QUESTION_MAX) return { ok: false, erreur: MESSAGES.questionLongue }
  return { ok: true, question }
}

/** Page wolframalpha.com de la question (lien « Ouvrir sur Wolfram|Alpha »), sans clé. */
export function lienPage(question: string): string {
  const q = typeof question === 'string' ? question.trim().slice(0, QUESTION_MAX) : ''
  return q ? `https://www.wolframalpha.com/input?i=${encodeURIComponent(q)}` : 'https://www.wolframalpha.com/'
}

/** URL de l'API Full Results v2 : JSON, texte et images. La clé n'y est que pour net.fetch, jamais pour le journal. */
export function construireUrl(cle: string, question: string): string {
  const p = new URLSearchParams({ appid: cle, input: question, output: 'json', format: 'plaintext,image' })
  return `${URL_API}?${p.toString()}`
}

/** Même URL, clé masquée : la seule forme qui peut aller dans un journal. */
export function masquerUrl(url: string): string {
  return url.replace(/([?&]appid=)[^&#]*/gi, '$1•••')
}

/** Images des pods : https seulement, depuis les domaines de Wolfram. */
export function imageAutorisee(url: unknown): url is string {
  if (typeof url !== 'string' || url.length > 2000) return false
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return false
  }
  if (u.protocol !== 'https:' || u.username || u.password || (u.port && u.port !== '443')) return false
  const hote = u.hostname.toLowerCase()
  return ['wolframalpha.com', 'wolframcdn.com', 'wolfram.com'].some((d) => hote === d || hote.endsWith(`.${d}`))
}

/** Types d'image acceptés (pas de SVG : il pourrait porter du script). */
export function typeImage(enTete: string | null): string | null {
  const t = (enTete ?? '').split(';')[0].trim().toLowerCase()
  return ['image/gif', 'image/png', 'image/jpeg', 'image/webp'].includes(t) ? t : null
}

/** Pod lu dans la réponse, avec l'adresse de son image (à télécharger par le principal). */
export interface PodBrut {
  titre: string
  texte: string
  imageUrl?: string
}

export type Lecture =
  | { type: 'pods'; pods: PodBrut[] }
  | { type: 'cle' }
  | { type: 'quota' }
  | { type: 'rien'; suggestion?: string }
  | { type: 'illisible' }

const objet = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null)
const liste = (v: unknown): unknown[] => (Array.isArray(v) ? v : v && typeof v === 'object' ? [v] : [])
const texte = (v: unknown, max = 4000): string => (typeof v === 'string' ? v.trim().slice(0, max) : '')

/** Message d'erreur de Wolfram classé : clé refusée ou quota (les autres → illisible). */
export function classerErreur(code: unknown, message: unknown): 'cle' | 'quota' | null {
  const msg = typeof message === 'string' ? message : ''
  if (/limit|exceed|quota|too many/i.test(msg)) return 'quota'
  if (/appid/i.test(msg) || String(code) === '1' || String(code) === '2') return 'cle'
  return null
}

/** Lit le corps JSON de l'API Full Results v2. */
export function lireReponse(corps: string): Lecture {
  let brut: unknown
  try {
    brut = JSON.parse(corps)
  } catch {
    return { type: 'illisible' }
  }
  const q = objet(objet(brut)?.queryresult)
  if (!q) return { type: 'illisible' }

  const erreur = objet(q.error)
  if (erreur || q.error === true) {
    const classe = classerErreur(erreur?.code, erreur?.msg)
    return classe ? { type: classe } : { type: 'illisible' }
  }

  const pods: PodBrut[] = []
  if (q.success === true || q.success === 'true') {
    for (const p of liste(q.pods)) {
      const pod = objet(p)
      if (!pod || objet(pod.error)) continue
      const titrePod = texte(pod.title, 200)
      const sous = liste(pod.subpods).map(objet).filter((s): s is Record<string, unknown> => s !== null)
      for (const s of sous) {
        if (pods.length >= PODS_MAX) break
        const titreSous = texte(s.title, 200)
        const src = objet(s.img)?.src
        const imageUrl = imageAutorisee(src) ? src : undefined
        const t = texte(s.plaintext)
        if (!t && !imageUrl) continue
        pods.push({
          titre: titreSous && sous.length > 1 ? `${titrePod} · ${titreSous}` : titrePod || titreSous,
          texte: t,
          ...(imageUrl ? { imageUrl } : {})
        })
      }
    }
  }
  if (pods.length > 0) return { type: 'pods', pods }

  // Rien trouvé : Wolfram propose parfois une autre formulation (« did you mean »).
  const proposition = liste(q.didyoumeans)
    .map((d) => (typeof d === 'string' ? d : texte(objet(d)?.val, 200)))
    .find((d) => d.length > 0)
  return proposition ? { type: 'rien', suggestion: proposition } : { type: 'rien' }
}

/** Statut HTTP de l'API (hors 200) classé. */
export function classerStatut(statut: number, corps: string): 'cle' | 'quota' | 'illisible' {
  if (statut === 429) return 'quota'
  if (statut === 401 || statut === 403) return classerErreur(undefined, corps) === 'quota' ? 'quota' : 'cle'
  return 'illisible'
}

/** Erreur de net.fetch classée : délai dépassé ou réseau. */
export function classerErreurReseau(e: unknown): 'delai' | 'reseau' {
  const nom = (e as { name?: string } | null)?.name
  return nom === 'TimeoutError' || nom === 'AbortError' ? 'delai' : 'reseau'
}

/** Message affiché pour une lecture en échec. */
export function messageLecture(l: Exclude<Lecture, { type: 'pods' }>): string {
  switch (l.type) {
    case 'cle':
      return MESSAGES.cleRefusee
    case 'quota':
      return MESSAGES.quotaWolfram
    case 'rien':
      return l.suggestion ? `${MESSAGES.rienTrouve} Essaie plutôt : « ${l.suggestion} ».` : MESSAGES.rienTrouve
    case 'illisible':
      return MESSAGES.illisible
  }
}
