import { app, BrowserWindow } from 'electron'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { CANAUX } from '../shared/ipc'
import { REGLAGES_DEFAUT, type Reglages } from '../shared/types'
import log from './journal'

let cache: Reglages | null = null

function fichier(): string {
  return join(app.getPath('userData'), 'reglages.json')
}

function nettoyer(brut: unknown): Reglages {
  const r: Reglages = { ...REGLAGES_DEFAUT }
  if (brut && typeof brut === 'object') {
    const o = brut as Record<string, unknown>
    if (o.curseurAnime === 'auto' || o.curseurAnime === 'oui' || o.curseurAnime === 'non') r.curseurAnime = o.curseurAnime
  }
  return r
}

export function lireReglages(): Reglages {
  if (cache) return cache
  try {
    cache = nettoyer(JSON.parse(readFileSync(fichier(), 'utf-8')))
  } catch {
    cache = { ...REGLAGES_DEFAUT }
  }
  return cache
}

export function ecrireReglages(partiel: unknown): Reglages {
  const suivant = nettoyer({ ...lireReglages(), ...(partiel && typeof partiel === 'object' ? partiel : {}) })
  cache = suivant
  try {
    mkdirSync(dirname(fichier()), { recursive: true })
    writeFileSync(fichier(), JSON.stringify(suivant, null, 2), 'utf-8')
  } catch (e) {
    log.error('Réglages : écriture impossible', e)
  }
  // Toutes les fenêtres (principale et outils) suivent le même réglage.
  for (const f of BrowserWindow.getAllWindows()) {
    if (!f.isDestroyed()) f.webContents.send(CANAUX.reglagesChangement, suivant)
  }
  return suivant
}
