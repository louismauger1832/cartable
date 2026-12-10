import { app, type BrowserWindow } from 'electron'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { CANAUX } from '../shared/ipc'
import { etatMaj } from './updater'
import { ouvrirOutil } from './windows/outils'
import log from './journal'

/**
 * Mode capture (outil de développement) : actif SEULEMENT si la variable d'environnement
 * CARTABLE_CAPTURE=<dossier> est définie. Capture les fenêtres CACHÉES (webContents.capturePage, jamais montrées
 * ni mises au premier plan ; la souris est simulée par sendInputEvent) puis quitte.
 * Sans la variable, ce module ne fait rien.
 */
export function dossierCapture(): string | null {
  const v = process.env['CARTABLE_CAPTURE']
  return v && v.trim() ? resolve(v.trim()) : null
}

const pause = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

/** Attend que la page soit chargée (la fenêtre reste cachée : jamais montrée, jamais de focus). */
function attendreChargement(f: BrowserWindow): Promise<void> {
  return new Promise((r) => {
    if (!f.webContents.isLoading()) r()
    else f.webContents.once('did-finish-load', () => r())
  })
}

function souris(f: BrowserWindow, x: number, y: number): void {
  f.webContents.sendInputEvent({ type: 'mouseMove', x, y })
}

/** Déplace la souris en plusieurs pas, pour que le ressort de l'anneau et le halo suivent. */
async function glisserSouris(f: BrowserWindow, de: [number, number], a: [number, number], pas = 14): Promise<void> {
  for (let i = 1; i <= pas; i++) {
    const t = i / pas
    souris(f, Math.round(de[0] + (a[0] - de[0]) * t), Math.round(de[1] + (a[1] - de[1]) * t))
    await pause(16)
  }
}

interface Mesure {
  images: number
  moyenne: number
  max: number
  lentes: number
  coutCurseur: { images: number; ms: number } | null
}

/**
 * Mesure de fluidité (journal). Relève pendant 2 s les intervalles entre images (requestAnimationFrame) :
 * - « reference » : rien ne bouge ;
 * - « temoin » : un carré de 20 px déplacé en transform à chaque image (le minimum possible) ;
 * - « curseur » : mouvements de souris continus, le curseur maison travaille.
 * Pour le curseur, on relève aussi le temps JavaScript passé dans sa boucle par image.
 * En mode capture, le rendu est hors écran (fréquence demandée : 240 images/s) : la mesure indique le rythme tenu
 * hors écran et le coût JavaScript du curseur par image ; la mesure à l'écran (240 Hz) se fait avec CARTABLE_FPS=1.
 */
async function mesurer(f: BrowserWindow, mode: 'reference' | 'temoin' | 'curseur'): Promise<void> {
  const script = `new Promise((fin) => {
    const s0 = window.__statsCurseur ? { ...window.__statsCurseur } : null;
    let carre = null;
    if (${mode === 'temoin'}) {
      carre = document.createElement('div');
      carre.style.cssText = 'position:fixed;left:0;top:0;width:20px;height:20px;background:#5874a8;z-index:99999;will-change:transform';
      document.body.appendChild(carre);
    }
    const t = []; const limite = performance.now() + 2000;
    const image = (n) => {
      t.push(n);
      if (carre) carre.style.transform = 'translate3d(' + (t.length % 400) + 'px, 300px, 0)';
      if (n < limite) { requestAnimationFrame(image); return; }
      if (carre) carre.remove();
      const d = t.slice(1).map((v, i) => v - t[i]);
      const s1 = window.__statsCurseur;
      fin({ images: d.length, moyenne: d.reduce((a, b) => a + b, 0) / d.length, max: Math.max(...d),
        lentes: d.filter((x) => x > 20).length,
        coutCurseur: s0 && s1 ? { images: s1.images - s0.images, ms: s1.ms - s0.ms } : null });
    };
    requestAnimationFrame(image);
  })`
  const resultat = f.webContents.executeJavaScript(script) as Promise<Mesure>
  const debut = Date.now()
  while (Date.now() - debut < 2100) {
    const angle = ((Date.now() - debut) / 1000) * Math.PI * 2
    if (mode === 'curseur') souris(f, Math.round(760 + Math.cos(angle) * 180), Math.round(400 + Math.sin(angle) * 140))
    await pause(8)
  }
  const r = await resultat
  const libelle = { reference: 'référence (rien ne bouge)', temoin: 'témoin (carré déplacé en transform)', curseur: 'curseur maison (souris en mouvement continu)' }[mode]
  let ligne =
    `Mesure ${libelle} : ${r.images} images en 2 s, ${(1000 / r.moyenne).toFixed(1)} images/s, ` +
    `intervalle max ${r.max.toFixed(1)} ms, ${r.lentes} image(s) au-delà de 20 ms`
  if (mode === 'curseur' && r.coutCurseur && r.coutCurseur.images > 0) {
    ligne += `, boucle du curseur : ${r.coutCurseur.images} passages, ${((r.coutCurseur.ms / r.coutCurseur.images) * 1000).toFixed(0)} µs par image en moyenne`
  }
  log.info(ligne)
}

async function capturer(f: BrowserWindow, dossier: string, nom: string): Promise<void> {
  const image = await f.webContents.capturePage()
  const chemin = join(dossier, nom)
  writeFileSync(chemin, image.toPNG())
  const t = image.getSize()
  log.info(`Capture : ${chemin} (${t.width}×${t.height})`)
}

export async function lancerCapture(principale: BrowserWindow, dossier: string): Promise<void> {
  try {
    mkdirSync(dossier, { recursive: true })
    await attendreChargement(principale)
    await pause(1500)

    // 0. Mesure de fluidité du curseur (journal).
    await mesurer(principale, 'reference')
    await mesurer(principale, 'temoin')
    await mesurer(principale, 'curseur')

    // 1. Barre repliée, souris sur le contenu (halo et bord éclairé de la carte).
    await glisserSouris(principale, [940, 400], [820, 470])
    await pause(900)
    await capturer(principale, dossier, '01-principale-barre-repliee.png')

    // 2. Survol de la barre : elle se déplie, effet magnétique sur « Gmail ».
    await glisserSouris(principale, [820, 470], [36, 152])
    await pause(1100)
    await capturer(principale, dossier, '02-principale-barre-depliee.png')

    // 3. Paramètres (on attend la fin de la vérification des mises à jour si elle tourne).
    principale.webContents.send(CANAUX.navigationAller, 'parametres')
    await glisserSouris(principale, [36, 152], [1010, 300])
    for (let i = 0; i < 40 && ['inactive', 'verification'].includes(etatMaj().phase) && app.isPackaged; i++) {
      await pause(250)
    }
    await pause(900)
    await capturer(principale, dossier, '03-parametres.png')

    // 4. Une fenêtre outil.
    const outil = ouvrirOutil('calculatrice')
    await attendreChargement(outil)
    await pause(1300)
    await glisserSouris(outil, [880, 600], [520, 380])
    await pause(900)
    await capturer(outil, dossier, '04-outil-calculatrice.png')

    log.info('Capture terminée, fermeture de l’appli')
  } catch (e) {
    log.error('Capture : échec', e)
  } finally {
    app.quit()
  }
}

