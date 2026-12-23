import { app, BrowserWindow, ipcMain, nativeImage, shell } from 'electron'
import { execFile, spawn } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { homedir, hostname } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { CANAUX_CLAUDE as C, type EtatClaude, type EvenementClaude } from '../../shared/claude'
import { signalerCode } from '../codes'
import { expediteurValide } from '../ipc'
import { fenetresCachees } from '../mode'
import { ouvrirOutil } from '../windows/outils'
import { ServiceClaude, type Processus } from './service'

/**
 * Claude professeur (J7), branchement Electron du service (service.ts). Canaux de `CANAUX_CLAUDE` validés par
 * `expediteurValide` ; événements de réponse et changements d'état envoyés à toutes les fenêtres.
 * La commande est l'exécutable `claude.exe` installé sur le PC (abonnement de Louis) ; jamais de shell.
 */

let service: ServiceClaude | null = null

/** Pour la synchronisation entre PC (conversations). */
export function sourceConversations(): { lister(): { id: string; maj: number; contenu: unknown | null }[]; appliquer(id: string, contenu: unknown | null, maj: number): void } | null {
  const s = service
  return s ? { lister: () => s.elementsSynchro(), appliquer: (id, contenu, maj) => s.appliquerSynchro(id, contenu, maj) } : null
}

function diffuser(canal: string, valeur: unknown): void {
  for (const f of BrowserWindow.getAllWindows()) {
    if (!f.isDestroyed()) f.webContents.send(canal, valeur)
  }
}

function version(chemin: string): Promise<string | null> {
  return new Promise((ok) => {
    execFile(chemin, ['--version'], { timeout: 15_000, windowsHide: true }, (err, sortie) => {
      if (err) return ok(null)
      const v = /\d+\.\d+\.\d+/.exec(String(sortie))
      ok(v ? v[0] : String(sortie).trim().slice(0, 40) || null)
    })
  })
}

function ouEst(): Promise<string[]> {
  return new Promise((ok) => {
    execFile('where.exe', ['claude'], { timeout: 10_000, windowsHide: true }, (err, sortie) => {
      ok(err ? [] : String(sortie).split(/\r?\n/).map((l) => l.trim()).filter(Boolean))
    })
  })
}

/** `claude.exe` : installation native (~\.local\bin), puis le PATH. Les scripts .cmd (npm) ne sont pas lancés. */
async function trouver(): Promise<{ chemin: string; version: string } | null> {
  const candidats = [join(homedir(), '.local', 'bin', 'claude.exe'), ...(await ouEst()).filter((c) => /\.exe$/i.test(c))]
  for (const c of candidats) {
    if (!existsSync(c)) continue
    const v = await version(c)
    if (v) return { chemin: c, version: v }
  }
  return null
}

function lancer(chemin: string, args: string[], cwd: string): Processus {
  const enfant = spawn(chemin, args, { cwd, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] })
  enfant.stdout.setEncoding('utf8')
  enfant.stderr.setEncoding('utf8')
  const lignes = createInterface({ input: enfant.stdout })
  return {
    ecrire: (t) => {
      enfant.stdin.end(t, 'utf8')
    },
    surLigne: (f) => lignes.on('line', f),
    surErreur: (f) => enfant.stderr.on('data', (d: string) => f(d)),
    surFin: (f) => {
      enfant.on('error', () => f(-1))
      enfant.on('close', (code) => f(code))
    },
    tuer: () => {
      if (enfant.pid && enfant.exitCode === null) {
        // Arbre entier (claude peut lancer des sous-processus) : taskkill /T.
        execFile('taskkill.exe', ['/PID', String(enfant.pid), '/T', '/F'], { windowsHide: true }, () => undefined)
      }
    }
  }
}

/** Fenêtre de console avec `claude auth login` : Louis s'y connecte lui-même (rien ne passe par Cartable). */
function ouvrirTerminal(chemin: string): void {
  spawn('cmd.exe', ['/d', '/c', 'start', '"Connexion à Claude"', 'cmd.exe', '/k', `"${chemin}" auth login`], {
    detached: true,
    stdio: 'ignore',
    windowsVerbatimArguments: true
  }).unref()
}

function vignette(png: Uint8Array): string {
  try {
    const img = nativeImage.createFromBuffer(Buffer.from(png))
    const { width } = img.getSize()
    return (width > 360 ? img.resize({ width: 360, quality: 'good' }) : img).toDataURL()
  } catch {
    return ''
  }
}

export function demarrerClaude(principale: BrowserWindow): void {
  void principale
  if (service) return
  const s = new ServiceClaude({
    machine: hostname(),
    dossierDonnees: join(app.getPath('userData'), 'claude'),
    dossierTravail: join(app.getPath('documents'), 'Cartable Claude'),
    trouver,
    lancer,
    vignette,
    ouvrirTerminal,
    journal: (code, message) => {
      signalerCode(code, message)
    },
    surEvenement: (e: EvenementClaude) => diffuser(C.evenement, e),
    surEtat: (e: EtatClaude) => diffuser(C.changement, e)
  })
  service = s
  app.on('before-quit', () => s.fermer())

  ipcMain.handle(C.etat, (e) => (expediteurValide(e) ? s.etat() : null))
  ipcMain.handle(C.lister, (e) => (expediteurValide(e) ? s.lister() : null))
  ipcMain.handle(C.ouvrir, (e, id: unknown) => (expediteurValide(e) ? s.ouvrir(id) : null))
  ipcMain.handle(C.nouvelle, (e) => (expediteurValide(e) ? s.nouvelle() : null))
  ipcMain.handle(C.envoyer, (e, conv: unknown, texte: unknown, pieces: unknown) => (expediteurValide(e) ? s.envoyer(conv, texte, pieces) : null))
  ipcMain.handle(C.arreter, (e, conv: unknown) => (expediteurValide(e) ? s.arreter(conv) : null))
  ipcMain.handle(C.supprimer, (e, id: unknown) => (expediteurValide(e) ? s.supprimer(id) : null))
  ipcMain.handle(C.seConnecter, (e) => (expediteurValide(e) ? s.seConnecter() : null))
  ipcMain.handle(C.expliquerZone, (e, png: unknown, contexte: unknown, mode: unknown) => {
    if (!expediteurValide(e)) return null
    ouvrirOutil('claude-code')
    return s.expliquerZone(png, contexte, mode)
  })
  ipcMain.handle(C.analyserPdf, (e, octets: unknown, contexte: unknown, action: unknown) => {
    if (!expediteurValide(e)) return null
    ouvrirOutil('claude-code')
    return s.analyserPdf(octets, contexte, action)
  })
  ipcMain.handle(C.demander, (e, texte: unknown, mode: unknown, titre: unknown) => {
    if (!expediteurValide(e)) return null
    ouvrirOutil('claude-code')
    return s.demander(texte, mode, titre)
  })
  ipcMain.handle(C.zones, (e, cle: unknown) => (expediteurValide(e) ? s.zones(cle) : null))
  ipcMain.handle(C.rechercher, (e, texte: unknown) => (expediteurValide(e) ? s.rechercher(texte) : null))
  ipcMain.handle(C.montrer, (e, id: unknown) => {
    if (!expediteurValide(e)) return null
    ouvrirOutil('claude-code')
    s.montrer(id)
    return null
  })
  // Export : la fenêtre qui demande s'imprime elle-même (sa feuille d'impression ne garde que le message choisi).
  ipcMain.handle(C.exporterPdf, async (e, titre: unknown) => {
    if (!expediteurValide(e)) return null
    // Les marges du PDF prennent la couleur de fond de la fenêtre : blanche le temps de l'export.
    const fenetre = BrowserWindow.fromWebContents(e.sender)
    const fond = fenetre?.getBackgroundColor()
    try {
      fenetre?.setBackgroundColor('#ffffff')
      const octets = await e.sender.printToPDF({ printBackground: true, pageSize: 'A4', margins: { top: 0.6, bottom: 0.6, left: 0.6, right: 0.6 } })
      const dossier = join(app.getPath('documents'), 'Cartable Claude', 'exports')
      mkdirSync(dossier, { recursive: true })
      const base = (typeof titre === 'string' && titre.trim() ? titre.trim() : 'Claude').replace(/[\\/:*?"<>|]/g, '_').slice(0, 80)
      const d = new Date()
      const deux = (n: number): string => String(n).padStart(2, '0')
      const jour = `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())} ${deux(d.getHours())}h${deux(d.getMinutes())}`
      const chemin = join(dossier, `${base} (${jour}).pdf`)
      writeFileSync(chemin, octets)
      if (!fenetresCachees()) void shell.openPath(chemin)
      return { ok: true, chemin }
    } catch {
      return { ok: false, erreur: { code: 'CAR-808', titre: 'Export PDF impossible', detail: 'Vérifie la place libre dans Documents.' } }
    } finally {
      if (fond && fenetre && !fenetre.isDestroyed()) fenetre.setBackgroundColor(fond)
    }
  })
}
