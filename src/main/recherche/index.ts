import { ipcMain } from 'electron'
import { CANAUX_RECHERCHE as C } from '../../shared/recherche'
import { rechercherFils } from '../gmail'
import { expediteurValide } from '../ipc'
import { nextcloudRecherche } from '../nextcloud'

/** Recherche globale (Ctrl K) : texte borné, erreurs avalées (une source en panne ne bloque pas les autres). */
export function demarrerRecherche(): void {
  const texte = (v: unknown): string => (typeof v === 'string' ? v.trim().slice(0, 200) : '')
  ipcMain.handle(C.gmail, async (e, q: unknown) => {
    if (!expediteurValide(e) || !texte(q)) return []
    return rechercherFils(texte(q)).catch(() => [])
  })
  ipcMain.handle(C.nextcloud, async (e, q: unknown) => {
    if (!expediteurValide(e) || !texte(q)) return []
    return nextcloudRecherche(texte(q)).catch(() => [])
  })
}
