import { ipcRenderer, type IpcRendererEvent } from 'electron'

/** Abonne un rappel à un canal ; renvoie la fonction de désabonnement. */
export function ecouter<T>(canal: string, rappel: (valeur: T) => void): () => void {
  const auditeur = (_e: IpcRendererEvent, valeur: T): void => rappel(valeur)
  ipcRenderer.on(canal, auditeur)
  return () => {
    ipcRenderer.removeListener(canal, auditeur)
  }
}
