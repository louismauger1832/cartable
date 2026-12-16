import { screen, type BrowserWindow } from 'electron'
import { positionCascade, tailleInitiale, tailleMinimale, type RectEcran } from '../../shared/captures'
import { creerFenetre, chargerRendu, montrerQuandPrete } from './commun'
import { marquerFenetreCapture } from '../ipc'
import { fenetresCachees } from '../mode'

export interface OptionsFenetreCapture {
  id: string
  titre: string
  /** Taille de la zone à l'écran (px CSS = DIP) et de l'image (pixels) : proportions de la fenêtre. */
  largeurCss: number
  hauteurCss: number
  largeur: number
  hauteur: number
  /** Lecteur en coordonnées de l'écran (DIP) : la fenêtre s'ouvre en cascade près de lui. */
  lecteurEcran: RectEcran
  /** Nombre de fenêtres de capture déjà ouvertes (pas de la cascade). */
  rang: number
}

/**
 * Fenêtre flottante d'une capture : sans cadre, au thème Cartable, toujours au premier plan (sauf en mode caché),
 * redimensionnable en gardant les proportions de l'image. Seul le preload restreint aux captures y est exposé
 * (argument ARGUMENT_FENETRE_CAPTURE). En mode capture / headless, elle est créée cachée comme les autres.
 */
export function creerFenetreCapture(o: OptionsFenetreCapture): BrowserWindow {
  const rapport = o.largeur / o.hauteur
  const ecran = screen.getDisplayMatching({
    x: Math.round(o.lecteurEcran.x),
    y: Math.round(o.lecteurEcran.y),
    width: Math.max(1, Math.round(o.lecteurEcran.width)),
    height: Math.max(1, Math.round(o.lecteurEcran.height))
  })
  const zone = ecran.workArea
  // Proportions de l'IMAGE (pas de la zone CSS arrondie) : la fenêtre colle exactement à l'image.
  const taille = tailleInitiale(o.largeurCss, o.largeurCss / rapport, zone)
  const position = positionCascade(o.rang, o.lecteurEcran, taille, zone)
  const min = tailleMinimale(rapport)

  const fenetre = creerFenetre(
    `capture ${o.id.slice(0, 8)}`,
    {
      title: o.titre,
      x: position.x,
      y: position.y,
      width: taille.width,
      height: taille.height,
      useContentSize: true,
      minWidth: min.width,
      minHeight: min.height,
      resizable: true,
      maximizable: false,
      fullscreenable: false,
      // Jamais au premier plan en mode caché (aucune fenêtre ne doit passer devant).
      alwaysOnTop: !fenetresCachees()
    },
    'capture'
  )
  // Défense en profondeur : les canaux de la fenêtre principale refusent tout message de cette fenêtre.
  marquerFenetreCapture(fenetre.webContents)
  fenetre.setAspectRatio(rapport)
  montrerQuandPrete(fenetre)
  void chargerRendu(fenetre, `capture=${o.id}`)
  return fenetre
}

/** Remet la fenêtre à la taille de la zone capturée (double clic), sans sortir de l'écran. */
export function tailleOrigineFenetre(fenetre: BrowserWindow, largeurCss: number, largeur: number, hauteur: number): void {
  const zone = screen.getDisplayMatching(fenetre.getBounds()).workArea
  const taille = tailleInitiale(largeurCss, (largeurCss * hauteur) / largeur, zone)
  const b = fenetre.getContentBounds()
  const x = Math.max(zone.x, Math.min(b.x, zone.x + zone.width - taille.width))
  const y = Math.max(zone.y, Math.min(b.y, zone.y + zone.height - taille.height))
  fenetre.setContentBounds({ x, y, width: taille.width, height: taille.height })
}
