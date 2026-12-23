/**
 * Lecture du flux `claude -p --output-format stream-json --verbose --include-partial-messages` (J7), logique pure.
 * Une ligne JSON par événement : `system/init` (identifiant de session), `stream_event` (morceaux de texte),
 * `assistant` (outils utilisés), `result` (fin, ou erreur).
 */
import { basename } from 'node:path'
import type { ActionDocument, ErreurClaude, ModeClaude, OutilUtilise } from '../../shared/claude'

export type Lu =
  | { type: 'session'; id: string }
  | { type: 'texte'; texte: string }
  | { type: 'bloc' }
  | { type: 'outil'; outil: OutilUtilise }
  | { type: 'fin'; texte: string; session: string | null }
  | { type: 'erreur'; erreur: ErreurClaude; session: string | null }
  | null

const LIBELLES: Record<string, string> = {
  Read: 'Lecture d’un fichier',
  Glob: 'Recherche de fichiers',
  Grep: 'Recherche dans les fichiers',
  WebSearch: 'Recherche sur le web',
  WebFetch: 'Lecture d’une page web'
}

function objet(v: unknown): Record<string, unknown> | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null
}
const chaine = (v: unknown): string | null => (typeof v === 'string' && v ? v : null)

/** Détail court d'un outil, sans donnée sensible : nom de fichier, requête, site. */
function detailOutil(nom: string, entree: Record<string, unknown> | null): string | null {
  if (!entree) return null
  const chemin = chaine(entree.file_path) ?? chaine(entree.path)
  if (nom === 'Read' && chemin) return basename(chemin)
  if (nom === 'WebSearch') return chaine(entree.query)
  if (nom === 'WebFetch') {
    try {
      return new URL(String(entree.url)).hostname
    } catch {
      return null
    }
  }
  return chaine(entree.pattern) ?? (chemin ? basename(chemin) : null)
}

/** Erreur de la commande → fiche CAR-80x. */
export function classerErreur(texte: string): ErreurClaude {
  if (/authenticat|log ?in|auth login|oauth|token.*(expired|invalid)|time limit/i.test(texte))
    return { code: 'CAR-802', titre: 'Connexion à Claude expirée', detail: 'Clique sur « Se connecter » et connecte-toi dans la fenêtre qui s’ouvre.' }
  if (/usage limit|rate limit|limit reached|quota|overloaded|429/i.test(texte))
    return { code: 'CAR-803', titre: 'Limite d’usage de Claude atteinte', detail: 'Réessaie plus tard : la limite se renouvelle toute seule.' }
  return { code: 'CAR-804', titre: 'Claude n’a pas pu répondre', detail: texte.slice(0, 200) || undefined }
}

export function lireLigne(ligne: string): Lu {
  let o: Record<string, unknown> | null
  try {
    o = objet(JSON.parse(ligne))
  } catch {
    return null
  }
  if (!o) return null
  const type = o.type
  if (type === 'system' && o.subtype === 'init' && chaine(o.session_id)) return { type: 'session', id: o.session_id as string }
  if (type === 'stream_event') {
    const ev = objet(o.event)
    if (ev?.type === 'content_block_start' && objet(ev.content_block)?.type === 'text') return { type: 'bloc' }
    const delta = objet(ev?.delta)
    if (ev?.type === 'content_block_delta' && delta?.type === 'text_delta' && typeof delta.text === 'string') return { type: 'texte', texte: delta.text }
    return null
  }
  if (type === 'assistant') {
    const contenu = objet(o.message)?.content
    if (Array.isArray(contenu)) {
      for (const b of contenu) {
        const bloc = objet(b)
        if (bloc?.type === 'tool_use' && chaine(bloc.name)) {
          const nom = bloc.name as string
          return { type: 'outil', outil: { libelle: LIBELLES[nom] ?? nom, detail: detailOutil(nom, objet(bloc.input)) } }
        }
      }
    }
    return null
  }
  if (type === 'result') {
    const texte = typeof o.result === 'string' ? o.result : ''
    const session = chaine(o.session_id)
    if (o.is_error === true || (typeof o.subtype === 'string' && o.subtype !== 'success')) return { type: 'erreur', erreur: classerErreur(texte), session }
    return { type: 'fin', texte, session }
  }
  return null
}

/** Consigne de professeur ajoutée à celle de Claude Code. */
export const CONSIGNE_PROFESSEUR = [
  'Tu es le professeur particulier d’un élève de BTS (informatique, réseaux, cybersécurité, électronique, et matières générales), dans l’application Cartable.',
  'Réponds en français et tutoie l’élève. Explique pas à pas, avec des mots simples, puis donne un exemple concret ou un petit exercice quand c’est utile.',
  'Écris les formules en LaTeX entre $…$ (ou $$…$$ sur une ligne à part). Utilise du Markdown (titres courts, listes, gras) sans en abuser.',
  'Quand on te montre une image (zone d’un cours), commence par dire ce qu’elle contient, puis explique les notions importantes.',
  'Tu peux lire les fichiers joints (outil Read) et chercher sur le web ; tu ne modifies jamais aucun fichier et tu ne lances aucune commande.'
].join('\n')

/** Consigne du mode choisi dans le menu déroulant, placée en tête du message. */
export const CONSIGNES_MODE: Record<ModeClaude, string> = {
  expliquer:
    '[Mode : explique sans résoudre] Explique la méthode, les notions et la démarche, donne des indices progressifs, mais ne donne PAS la solution finale ni les résultats numériques : laisse l’élève les trouver.',
  resoudre: '[Mode : résous] Donne la résolution complète, étape par étape, jusqu’au résultat final, puis vérifie-le.',
  exercices:
    '[Mode : crée des exercices similaires] Propose 3 exercices du même type, de difficulté croissante. Mets tous les corrigés à la fin, sous un titre « Corrigés ».'
}

/** Demande pour un PDF entier (fiche, quiz, plan de révision). `aujourdhui` : date lisible, pour le plan. */
export function demandeDocument(action: ActionDocument, document: string, aujourdhui: string): string {
  const lire = `Lis tout le PDF joint (« ${document} »), page par page.`
  if (action === 'fiche')
    return `${lire} Fais une fiche de révision complète : notions clés, définitions, formules (en LaTeX), méthodes, pièges fréquents, et un mini-exemple par notion. Titres courts, pas de blabla.`
  if (action === 'quiz')
    return [
      `${lire} Fais un quiz de 10 questions qui couvre tout le cours, de difficulté croissante.`,
      'Écris une phrase d’introduction, puis UN SEUL bloc de code dont la langue est « quiz », contenant un tableau JSON :',
      '[{"question": "…", "choix": ["…", "…", "…", "…"], "bonne": 0, "explication": "…"}]',
      '« bonne » est l’indice (à partir de 0) de la bonne réponse. Formules en LaTeX entre $…$ (antislashs doublés dans le JSON). Rien après le bloc.'
    ].join('\n')
  return `${lire} Propose un plan de révision de ce cours : des séances de 30 à 45 minutes sur les prochains jours (aujourd’hui : ${aujourdhui}), avec pour chaque séance les notions à revoir, un exercice et un moyen de vérifier que c’est su. Termine par une check-list.`
}
