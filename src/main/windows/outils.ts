import type { BrowserWindow } from 'electron'
import { OUTILS } from '../../shared/outils'
import type { OutilId } from '../../shared/types'
import { creerFenetre, chargerRendu, montrerQuandPrete } from './commun'
import log from '../journal'
import { fenetresCachees } from '../mode'

const ouvertes = new Map<OutilId, BrowserWindow>()

/** Ouvre la fenêtre d'un outil, ou la remet au premier plan si elle existe déjà. */
export function ouvrirOutil(id: OutilId): BrowserWindow {
  const existante = ouvertes.get(id)
  if (existante && !existante.isDestroyed()) {
    if (fenetresCachees()) return existante
    if (existante.isMinimized()) existante.restore()
    existante.show()
    existante.focus()
    return existante
  }

  const def = OUTILS[id]
  const fenetre = creerFenetre(`outil ${id}`, {
    title: `${def.titre} · Cartable`,
    width: def.largeur,
    height: def.hauteur,
    minWidth: def.largeurMin,
    minHeight: def.hauteurMin,
    maximizable: false
  })
  ouvertes.set(id, fenetre)
  fenetre.on('closed', () => ouvertes.delete(id))
  montrerQuandPrete(fenetre)
  void chargerRendu(fenetre, `outil=${id}`)
  log.info(`Outil ouvert : ${id}`)
  return fenetre
}

export function fenetreOutil(id: OutilId): BrowserWindow | undefined {
  const f = ouvertes.get(id)
  return f && !f.isDestroyed() ? f : undefined
}
