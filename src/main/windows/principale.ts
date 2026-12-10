import { app, screen, type BrowserWindow, type Rectangle } from 'electron'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { creerFenetre, chargerRendu, montrerQuandPrete } from './commun'
import log from '../journal'
import { fenetresCachees } from '../mode'

const LARGEUR_MIN = 1000
const HAUTEUR_MIN = 650

interface EtatFenetre {
  bounds: Rectangle
  agrandie: boolean
}

function fichierEtat(): string {
  return join(app.getPath('userData'), 'fenetre-principale.json')
}

function lireEtat(): EtatFenetre | null {
  try {
    const brut = JSON.parse(readFileSync(fichierEtat(), 'utf-8')) as EtatFenetre
    const b = brut.bounds
    if (![b?.x, b?.y, b?.width, b?.height].every((n) => Number.isFinite(n))) return null
    // La fenêtre doit rester visible sur l'un des écrans actuels.
    const visible = screen.getAllDisplays().some(({ workArea: z }) => {
      return b.x + 80 < z.x + z.width && b.x + b.width - 80 > z.x && b.y >= z.y - 10 && b.y + 40 < z.y + z.height
    })
    if (!visible) return null
    return {
      bounds: { ...b, width: Math.max(b.width, LARGEUR_MIN), height: Math.max(b.height, HAUTEUR_MIN) },
      agrandie: Boolean(brut.agrandie)
    }
  } catch {
    return null
  }
}

function ecrireEtat(fenetre: BrowserWindow): void {
  if (fenetre.isDestroyed() || fenetre.isMinimized()) return
  const etat: EtatFenetre = { bounds: fenetre.getNormalBounds(), agrandie: fenetre.isMaximized() }
  try {
    mkdirSync(dirname(fichierEtat()), { recursive: true })
    writeFileSync(fichierEtat(), JSON.stringify(etat), 'utf-8')
  } catch (e) {
    log.warn('Fenêtre principale : état non enregistré', e)
  }
}

/** Fenêtre principale. `retenirEtat` = false en mode capture (taille fixe, rien d'enregistré). */
export function creerFenetrePrincipale(retenirEtat = true): BrowserWindow {
  const etat = retenirEtat ? lireEtat() : null
  const fenetre = creerFenetre('principale', {
    title: 'Cartable',
    width: etat?.bounds.width ?? 1280,
    height: etat?.bounds.height ?? 800,
    x: etat?.bounds.x,
    y: etat?.bounds.y,
    minWidth: LARGEUR_MIN,
    minHeight: HAUTEUR_MIN
  })
  if (etat?.agrandie && !fenetresCachees()) fenetre.maximize()

  if (retenirEtat) {
    let minuterie: NodeJS.Timeout | undefined
    const planifier = (): void => {
      clearTimeout(minuterie)
      minuterie = setTimeout(() => ecrireEtat(fenetre), 400)
    }
    fenetre.on('resize', planifier)
    fenetre.on('move', planifier)
    fenetre.on('close', () => {
      clearTimeout(minuterie)
      ecrireEtat(fenetre)
    })
  }

  montrerQuandPrete(fenetre)
  void chargerRendu(fenetre)
  return fenetre
}
