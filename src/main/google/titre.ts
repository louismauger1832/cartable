/** Lecture du titre de la page Gmail (logique pure, testée par vitest). */

export interface InfosTitreGmail {
  /** Nombre de non-lus de la boîte de réception ; null si le titre ne concerne pas la boîte de réception. */
  nonLus: number | null
  /** Adresse du compte affichée dans le titre, si présente. */
  compte: string | null
}

// « Boîte de réception (3) - louis@exemple.fr - Gmail », « Inbox (1,234) - louis@exemple.fr - Gmail »,
// « Boîte de réception - louis@exemple.fr - Gmail » (aucun non-lu).
const RE_BOITE = /^\s*(?:bo[iî]te de r[ée]ception|inbox)\s*(?:\(([\d\s  .,]+)\))?\s*[-–—]/i
const RE_COMPTE = /[-–—]\s*([^\s<>()@]+@[^\s<>()@]+\.[a-z]{2,})\s*[-–—]\s*Gmail\s*$/i

export function lireTitreGmail(titre: string | null | undefined): InfosTitreGmail {
  const t = (titre ?? '').trim()
  const compte = t.match(RE_COMPTE)?.[1] ?? null
  const m = t.match(RE_BOITE)
  if (!m) return { nonLus: null, compte }
  if (m[1] === undefined) return { nonLus: 0, compte }
  const chiffres = m[1].replace(/\D/g, '')
  const n = chiffres ? Number(chiffres) : NaN
  return { nonLus: Number.isFinite(n) ? n : null, compte }
}
