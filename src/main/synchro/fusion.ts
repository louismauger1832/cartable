/**
 * Synchronisation des connecteurs entre les PC de Louis (0.6.5), logique pure testée par vitest.
 * Un fichier dans le Nextcloud de Louis porte, pour chaque connecteur (clé Wolfram, identifiants École Directe, adresse
 * et jeton du serveur), sa dernière valeur et le moment où elle a changé. Chaque PC garde, pour chaque connecteur,
 * l'empreinte de sa valeur locale et ce moment : la plus récente des deux gagne, une suppression compte comme une valeur.
 * Le fichier est brouillé (AES-GCM, clé tirée du compte Nextcloud) : sa vraie protection est l'accès au Nextcloud.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync } from 'node:crypto'

/** Ce que le Nextcloud garde pour un connecteur. `valeur` null : effacé sur un PC. */
export interface ElementDistant {
  valeur: unknown
  maj: number
}
export type Distant = Record<string, ElementDistant>

/** Ce que ce PC sait de sa valeur locale : empreinte et moment du dernier changement (0 : jamais rien eu). */
export interface ElementLocal {
  empreinte: string
  maj: number
}
export type Local = Record<string, ElementLocal>

export function empreinte(valeur: unknown): string {
  return createHash('sha256')
    .update(JSON.stringify(valeur ?? null))
    .digest('hex')
}

/**
 * Note les changements faits sur ce PC depuis la dernière fois. Premier passage : une valeur présente compte comme
 * nouvelle (maintenant), une absence comme ancienne (0), pour que l'autre PC la remplisse.
 */
export function noterLocaux(local: Local, valeurs: Record<string, unknown>, maintenant: number): Local {
  const suivant: Local = { ...local }
  for (const [nom, valeur] of Object.entries(valeurs)) {
    const e = empreinte(valeur)
    const connu = local[nom]
    if (!connu) suivant[nom] = { empreinte: e, maj: valeur === null || valeur === undefined ? 0 : maintenant }
    else if (connu.empreinte !== e) suivant[nom] = { empreinte: e, maj: maintenant }
  }
  return suivant
}

export interface Decision {
  /** Valeurs distantes plus récentes, à appliquer sur ce PC. */
  appliquer: Record<string, unknown>
  /** Contenu distant à écrire (null : rien à envoyer). */
  envoyer: Distant | null
}

/** Compare ce PC et le Nextcloud, connecteur par connecteur : le plus récent gagne. */
export function decider(local: Local, valeurs: Record<string, unknown>, distant: Distant): Decision {
  const appliquer: Record<string, unknown> = {}
  const nouveau: Distant = { ...distant }
  let change = false
  for (const nom of Object.keys(valeurs)) {
    const l = local[nom]
    const d = distant[nom]
    const majLocale = l?.maj ?? 0
    if (d && d.maj > majLocale) {
      if (empreinte(d.valeur) !== empreinte(valeurs[nom])) appliquer[nom] = d.valeur
    } else if (majLocale > (d?.maj ?? 0)) {
      nouveau[nom] = { valeur: valeurs[nom] ?? null, maj: majLocale }
      change = true
    }
  }
  return { appliquer, envoyer: change ? nouveau : null }
}

/** Après application : ce PC prend le moment distant, pour ne pas renvoyer ce qu'il vient de recevoir. */
export function noterAppliques(local: Local, distant: Distant, valeursApres: Record<string, unknown>, noms: string[]): Local {
  const suivant: Local = { ...local }
  for (const nom of noms) {
    const d = distant[nom]
    if (d) suivant[nom] = { empreinte: empreinte(valeursApres[nom]), maj: d.maj }
  }
  return suivant
}

// ---------- Brouillage du fichier ----------

const ENTETE = Buffer.from('CSY1')

function cle(compte: { base: string; uid: string }, sel: Buffer): Buffer {
  return scryptSync(`cartable-synchro\n${compte.base}\n${compte.uid}`, sel, 32)
}

export function brouiller(distant: Distant, compte: { base: string; uid: string }): Uint8Array {
  const sel = randomBytes(16)
  const iv = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', cle(compte, sel), iv)
  const corps = Buffer.concat([c.update(JSON.stringify({ version: 1, elements: distant }), 'utf8'), c.final()])
  return new Uint8Array(Buffer.concat([ENTETE, sel, iv, c.getAuthTag(), corps]))
}

/** null si le fichier est absent de forme, d'un autre compte ou abîmé. */
export function debrouiller(octets: Uint8Array, compte: { base: string; uid: string }): Distant | null {
  const b = Buffer.from(octets)
  if (b.length < 4 + 16 + 12 + 16 || !b.subarray(0, 4).equals(ENTETE)) return null
  try {
    const sel = b.subarray(4, 20)
    const iv = b.subarray(20, 32)
    const tag = b.subarray(32, 48)
    const d = createDecipheriv('aes-256-gcm', cle(compte, sel), iv)
    d.setAuthTag(tag)
    const texte = Buffer.concat([d.update(b.subarray(48)), d.final()]).toString('utf8')
    const o = JSON.parse(texte) as { elements?: unknown }
    if (!o || typeof o.elements !== 'object' || o.elements === null) return null
    const sortie: Distant = {}
    for (const [nom, e] of Object.entries(o.elements as Record<string, unknown>)) {
      const x = e as { valeur?: unknown; maj?: unknown } | null
      if (x && typeof x.maj === 'number' && Number.isFinite(x.maj)) sortie[nom] = { valeur: x.valeur ?? null, maj: x.maj }
    }
    return sortie
  } catch {
    return null
  }
}
