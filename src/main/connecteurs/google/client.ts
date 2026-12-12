/**
 * Fichier client OAuth Google (logique pure, testée) : validation du JSON téléchargé depuis Google Cloud
 * (type « Application de bureau », clé `installed`). Le contenu n'est jamais journalisé ni envoyé au rendu.
 */

export interface ClientGoogle {
  clientId: string
  clientSecret: string
  projet: string | null
}

export type ResultatClient = { ok: true; client: ClientGoogle } | { ok: false; message: string }

/** Un vrai fichier client fait moins d'1 Ko : au-delà de 64 Ko, ce n'est pas lui. */
export const TAILLE_MAX_CLIENT = 64 * 1024

const ID_CLIENT = /^[A-Za-z0-9._-]+\.apps\.googleusercontent\.com$/

export function validerFichierClient(texte: string): ResultatClient {
  if (texte.length > TAILLE_MAX_CLIENT) return { ok: false, message: 'Fichier trop gros pour être un fichier client Google.' }
  let brut: unknown
  try {
    brut = JSON.parse(texte.replace(/^﻿/, ''))
  } catch {
    return { ok: false, message: 'Ce fichier n’est pas un JSON valide.' }
  }
  if (!brut || typeof brut !== 'object') return { ok: false, message: 'Ce fichier n’est pas un fichier client Google.' }
  const o = brut as Record<string, unknown>
  if (o.web && !o.installed) {
    return {
      ok: false,
      message: 'C’est un client « Application Web » : crée un identifiant OAuth de type « Application de bureau ».'
    }
  }
  if (o.type === 'service_account') {
    return { ok: false, message: 'C’est un compte de service : il faut un client OAuth « Application de bureau ».' }
  }
  const installe = o.installed
  if (!installe || typeof installe !== 'object') {
    return { ok: false, message: 'Clé « installed » absente : télécharge le JSON d’un client « Application de bureau ».' }
  }
  const i = installe as Record<string, unknown>
  const clientId = typeof i.client_id === 'string' ? i.client_id.trim() : ''
  const clientSecret = typeof i.client_secret === 'string' ? i.client_secret.trim() : ''
  if (!ID_CLIENT.test(clientId)) return { ok: false, message: 'Identifiant client (client_id) absent ou invalide.' }
  if (!clientSecret || clientSecret.length > 512) return { ok: false, message: 'Code secret du client (client_secret) absent.' }
  const projet = typeof i.project_id === 'string' && i.project_id.trim() ? i.project_id.trim().slice(0, 100) : null
  return { ok: true, client: { clientId, clientSecret, projet } }
}

/** Forme écrite (chiffrée) dans `userData/google-client.chiffre` : seulement ce qui sert, au format de Google. */
export function serialiserClient(c: ClientGoogle): string {
  return JSON.stringify(
    { installed: { client_id: c.clientId, client_secret: c.clientSecret, ...(c.projet ? { project_id: c.projet } : {}) } },
    null,
    2
  )
}
