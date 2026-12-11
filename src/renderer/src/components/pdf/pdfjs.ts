/**
 * pdf.js (pdfjs-dist) dans Cartable : worker embarqué et ressources embarquées (polices standard, CMaps, wasm),
 * aucune requête réseau. Ce module n'est chargé qu'à l'ouverture du premier PDF (import dynamique du lecteur).
 */
import { GlobalWorkerOptions, getDocument, type PDFDocumentProxy } from 'pdfjs-dist'
import urlWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { surPdfRetire } from './magasin'

GlobalWorkerOptions.workerSrc = urlWorker

// Vite émet chaque fichier comme ressource de l'appli et donne son adresse (file:// une fois empaquetée).
const RESSOURCES = import.meta.glob(
  [
    '../../../../../node_modules/pdfjs-dist/cmaps/*.bcmap',
    '../../../../../node_modules/pdfjs-dist/standard_fonts/*.{pfb,ttf}',
    '../../../../../node_modules/pdfjs-dist/wasm/*.wasm'
  ],
  { query: '?url', import: 'default', eager: true }
) as Record<string, string>

const DOSSIER_VERS_TYPE: Record<string, string> = {
  cmaps: 'cMapUrl',
  standard_fonts: 'standardFontDataUrl',
  wasm: 'wasmUrl'
}

const INDEX = new Map<string, string>()
for (const [chemin, url] of Object.entries(RESSOURCES)) {
  const morceaux = chemin.split('/')
  const nom = morceaux.pop() ?? ''
  const type = DOSSIER_VERS_TYPE[morceaux.pop() ?? '']
  if (type) INDEX.set(`${type}/${nom}`, url)
}

/** fetch() ne lit pas file:// dans Chromium : repli sur XMLHttpRequest (comme pdf.js lui-même). */
async function chargerOctets(url: string): Promise<Uint8Array> {
  try {
    const r = await fetch(url)
    if (r.ok) return new Uint8Array(await r.arrayBuffer())
  } catch {
    /* repli ci-dessous */
  }
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('GET', url, true)
    xhr.responseType = 'arraybuffer'
    xhr.onload = () => (xhr.status === 200 || xhr.status === 0) && xhr.response ? resolve(new Uint8Array(xhr.response as ArrayBuffer)) : reject(new Error(url))
    xhr.onerror = () => reject(new Error(url))
    xhr.send()
  })
}

/** Fabrique de données binaires de pdf.js : sert les ressources embarquées par leur nom. */
class FabriqueRessources {
  constructor(_options: unknown) {}
  async fetch({ kind, filename }: { kind: string; filename: string }): Promise<Uint8Array> {
    const url = INDEX.get(`${kind}/${filename}`)
    if (!url) throw new Error(`Ressource pdf.js absente : ${kind}/${filename}`)
    return chargerOctets(url)
  }
}

const documents = new Map<string, Promise<PDFDocumentProxy>>()

/** Document pdf.js d'un PDF ouvert, gardé tant que le PDF est ouvert (changer de page ne le recharge pas). */
export function chargerDocument(id: string): Promise<PDFDocumentProxy> {
  const existant = documents.get(id)
  if (existant) return existant
  const promesse = (async () => {
    const octets = await window.cartable.google.lirePdf(id)
    if (!octets) throw new Error('Fichier PDF introuvable.')
    return getDocument({
      data: octets,
      BinaryDataFactory: FabriqueRessources,
      useWorkerFetch: false,
      cMapPacked: true,
      enableXfa: false,
      stopAtErrors: false
    }).promise
  })()
  documents.set(id, promesse)
  promesse.catch(() => documents.delete(id))
  return promesse
}

// PDF fermé ou remplacé : on détruit le document (pages, worker, mémoire). Différé d'une tâche pour que le lecteur
// soit d'abord démonté (son moteur annule les rendus et nettoie ses pages) : rien ne tourne sur un document détruit.
surPdfRetire((id) => {
  const p = documents.get(id)
  documents.delete(id)
  if (!p) return
  window.setTimeout(() => {
    void p.then((d) => d.loadingTask.destroy()).catch(() => undefined)
  }, 0)
})
