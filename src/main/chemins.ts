import { app } from 'electron'
import { join } from 'node:path'

/** Icône de l'appli (fenêtres, notifications), en dev comme empaquetée. */
export function cheminIcone(): string {
  return app.isPackaged
    ? join(process.resourcesPath, 'icon.png')
    : join(app.getAppPath(), 'resources', 'icon.png')
}

export function cheminPreload(nom: 'index' | 'capture' = 'index'): string {
  return join(__dirname, `../preload/${nom}.js`)
}

export function cheminRendu(): string {
  return join(__dirname, '../renderer/index.html')
}
