import { app, safeStorage } from 'electron'
import { ligneJournal } from '../../shared/codes'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { FREQUENCE_DEFAUT_S, bornerFrequence, type ConfigServeur } from '../../shared/serveur'
import log from '../journal'

/**
 * Réglages du serveur, dans `<userData>/serveur.json` (fichier à part de reglages.json).
 * Le jeton y est chiffré avec safeStorage (DPAPI sous Windows) ; il n'est jamais écrit en clair ni envoyé au rendu.
 * Aucune valeur par défaut pour l'adresse (dépôt public).
 */

interface Fichier {
  adresse: string
  /** Jeton chiffré par safeStorage, en base64. */
  jetonChiffre: string | null
  frequenceS: number
}

const VIDE: Fichier = { adresse: '', jetonChiffre: null, frequenceS: FREQUENCE_DEFAUT_S }

let cache: Fichier | null = null
/** Jeton déchiffré gardé en mémoire du processus principal seulement. */
let jetonClair: string | null | undefined

function chemin(): string {
  return join(app.getPath('userData'), 'serveur.json')
}

function nettoyer(brut: unknown): Fichier {
  const f: Fichier = { ...VIDE }
  if (brut && typeof brut === 'object') {
    const o = brut as Record<string, unknown>
    if (typeof o.adresse === 'string') f.adresse = o.adresse
    if (typeof o.jetonChiffre === 'string' && o.jetonChiffre) f.jetonChiffre = o.jetonChiffre
    if (o.frequenceS !== undefined) f.frequenceS = bornerFrequence(o.frequenceS)
  }
  return f
}

function lire(): Fichier {
  if (cache) return cache
  try {
    cache = nettoyer(JSON.parse(readFileSync(chemin(), 'utf-8')))
  } catch {
    cache = { ...VIDE }
  }
  return cache
}

function ecrire(partiel: Partial<Fichier>): Fichier {
  const suivant = { ...lire(), ...partiel }
  cache = suivant
  try {
    mkdirSync(dirname(chemin()), { recursive: true })
    // Écriture atomique : un arrêt brutal ne laisse jamais un serveur.json tronqué (qui effacerait le jeton).
    const temporaire = `${chemin()}.tmp`
    writeFileSync(temporaire, JSON.stringify(suivant, null, 2), 'utf-8')
    renameSync(temporaire, chemin())
  } catch (e) {
    log.error('Serveur : écriture des réglages impossible', e)
  }
  return suivant
}

export function chiffrementDisponible(): boolean {
  try {
    return safeStorage.isEncryptionAvailable()
  } catch {
    return false
  }
}

export function configPublique(): ConfigServeur {
  const f = lire()
  return {
    adresse: f.adresse,
    jetonEnregistre: f.jetonChiffre !== null,
    frequenceS: f.frequenceS,
    chiffrementDisponible: chiffrementDisponible()
  }
}

export function lireAdresse(): string {
  return lire().adresse
}

export function lireFrequence(): number {
  return lire().frequenceS
}

/** Jeton en clair (processus principal seulement), ou null s'il est absent ou indéchiffrable. */
export function lireJeton(): string | null {
  if (jetonClair !== undefined) return jetonClair
  const chiffre = lire().jetonChiffre
  if (!chiffre) return (jetonClair = null)
  try {
    jetonClair = safeStorage.decryptString(Buffer.from(chiffre, 'base64'))
  } catch {
    log.warn(ligneJournal('CAR-146', 'Serveur : jeton enregistré indéchiffrable (profil Windows changé ?) : à saisir de nouveau'))
    jetonClair = null
  }
  return jetonClair
}

export function enregistrerAdresse(adresse: string): void {
  ecrire({ adresse })
}

export function enregistrerFrequence(secondes: number): void {
  ecrire({ frequenceS: bornerFrequence(secondes) })
}

/** Chiffre et enregistre le jeton. Lève une erreur si safeStorage est indisponible (jamais d'écriture en clair). */
export function enregistrerJeton(jeton: string): void {
  if (!chiffrementDisponible()) throw new Error('chiffrement indisponible')
  const chiffre = safeStorage.encryptString(jeton).toString('base64')
  ecrire({ jetonChiffre: chiffre })
  jetonClair = jeton
}

export function effacerJeton(): void {
  ecrire({ jetonChiffre: null })
  jetonClair = null
}
