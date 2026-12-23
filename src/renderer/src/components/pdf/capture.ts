/**
 * Capture d'une zone du lecteur (P1) : nouveau rendu de la zone par pdf.js à pleine résolution, encodage PNG, envoi
 * au principal qui ouvre la fenêtre flottante. Rien n'est écrit sur le disque.
 */
import type { RectEcran } from '../../../../shared/captures'
import type { ModeClaude } from '../../../../shared/claude'
import type { MoteurPdf } from './moteur'
import { echelleCapture, tailleCssZone, type Rect } from './captureZone'

export interface DemandeZone {
  moteur: MoteurPdf
  page: number
  /** Zone en points de la vue (page tournée, échelle 1). */
  zone: Rect
  nomPdf: string
  google: boolean
  /** Rectangle du lecteur dans la fenêtre (px CSS). */
  lecteur: RectEcran
  /** 'claude' : la zone part dans la fenêtre Claude pour être expliquée (J7) au lieu d'ouvrir sa fenêtre flottante. */
  vers?: 'fenetre' | 'claude'
  /** Mode choisi dans le menu après le tracé (vers Claude). */
  mode?: ModeClaude
  /** Clé du PDF (celle des surlignages) : la zone apparaît ensuite dans le Visualiseur IA de ce PDF. */
  cle?: string
}

function enPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((ok, echec) => canvas.toBlob((b) => (b ? ok(b) : echec(new Error('encodage PNG impossible'))), 'image/png'))
}

/** Lance la capture ; renvoie un message (tutoiement) en cas d'échec, sinon null. */
export async function capturerZone(d: DemandeZone): Promise<string | null> {
  const zoom = d.moteur.zoom
  const dims = echelleCapture(d.zone, zoom, window.devicePixelRatio || 1)
  let canvas: HTMLCanvasElement | null = null
  try {
    const rendu = await d.moteur.rendreZone(d.page, d.zone, dims.echelle, dims.largeur, dims.hauteur)
    canvas = rendu.canvas
    const png = new Uint8Array(await (await enPng(canvas)).arrayBuffer())
    if (d.vers === 'claude') {
      const r = await window.cartable.claude.expliquerZone(
        png,
        { document: d.nomPdf, page: d.page + 1, cle: d.cle, zone: { x: d.zone.x, y: d.zone.y, largeur: d.zone.width, hauteur: d.zone.height } },
        d.mode ?? 'expliquer'
      )
      return r.ok ? null : r.erreur.titre
    }
    const css = tailleCssZone(d.zone, zoom)
    const r = await window.cartable.captures.creer({
      png,
      largeur: dims.largeur,
      hauteur: dims.hauteur,
      largeurCss: Math.max(1, css.largeur),
      hauteurCss: Math.max(1, css.hauteur),
      nomPdf: d.nomPdf,
      page: d.page + 1,
      google: d.google,
      lecteur: d.lecteur
    })
    return r.ok ? null : r.message
  } catch {
    return 'Capture impossible : réessaie.'
  } finally {
    // Mémoire du canvas libérée tout de suite (l'image vit désormais dans le principal).
    if (canvas) {
      canvas.width = 0
      canvas.height = 0
    }
  }
}
