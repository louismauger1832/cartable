/**
 * Fonction commune du principal pour écrire au journal une erreur, un avertissement ou un état avec son code
 * (`[CAR-112] Serveur : …`), sans secret. Sans Electron : la sortie est branchée par journal.ts au démarrage
 * (testé par codes.test.ts avec une sortie factice).
 */
import { ficheCode, ligneJournal } from '../shared/codes'

export type NiveauJournal = 'info' | 'warn' | 'error'
export type SortieJournal = (niveau: NiveauJournal, ligne: string) => void

let sortie: SortieJournal | null = null

/** Branchée par journal.ts (electron-log). Sans sortie (tests), rien n'est écrit. */
export function brancherSortie(s: SortieJournal | null): void {
  sortie = s
}

/**
 * Retire ce qui pourrait être secret d'un message : jetons Bearer, paramètres sensibles d'URL (`token=`, `appid=`,
 * `key=`, `password=`…), en-têtes Authorization, longues suites hexadécimales ou base64 (jetons, clés).
 */
export function nettoyerSecrets(texte: string): string {
  return texte
    .replace(/(authorization\s*[:=]\s*)(bearer\s+)?\S+/gi, '$1***')
    .replace(/bearer\s+[\w.~+/=-]+/gi, 'Bearer ***')
    .replace(/([?&](?:access_token|refresh_token|token|appid|key|code|password|pass|secret)=)[^&\s)]+/gi, '$1***')
    .replace(/\b[A-Za-z0-9_\-+/=]{32,}\b/g, '***')
}

interface Options {
  /** Niveau forcé ; par défaut : `info` pour un code « info », `warn` sinon. */
  niveau?: NiveauJournal
  /**
   * Clé de dédoublonnage : le même message n'est réécrit pour cette clé que s'il change, ou après `delaiMs`.
   * Par défaut : le code et le message (une même erreur répétée toutes les 30 s n'inonde pas le journal).
   */
  cle?: string
  /** Délai avant de réécrire un message identique (10 min par défaut ; 0 : toujours écrire). */
  delaiMs?: number
  maintenant?: number
}

const derniers = new Map<string, { ligne: string; t: number }>()
const DELAI_DEFAUT_MS = 10 * 60 * 1000

/** Écrit « [code] message » au journal (nettoyé). Renvoie vrai si la ligne a été écrite (pas un doublon récent). */
export function signalerCode(code: string, message: string, options: Options = {}): boolean {
  const ligne = ligneJournal(code, nettoyerSecrets(message))
  const cle = options.cle ?? `${code}|${ligne}`
  const t = options.maintenant ?? Date.now()
  const delai = options.delaiMs ?? DELAI_DEFAUT_MS
  const avant = derniers.get(cle)
  if (avant && avant.ligne === ligne && t - avant.t < delai) return false
  if (derniers.size > 500) derniers.clear()
  derniers.set(cle, { ligne, t })
  const niveau = options.niveau ?? (ficheCode(code)?.gravite === 'info' ? 'info' : 'warn')
  sortie?.(niveau, ligne)
  return true
}

/** Réservé aux tests : oublie les lignes déjà écrites. */
export function oublierDoublons(): void {
  derniers.clear()
}
