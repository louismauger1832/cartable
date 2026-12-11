import { app, shell, type DownloadItem, type Session } from 'electron'
import { createHash, randomUUID } from 'node:crypto'
import { mkdirSync, rmSync } from 'node:fs'
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { PdfOuvert, Surlignage, VueGoogle } from '../../shared/google'
import {
  commenceParPdf,
  idFichierDrive,
  nomDepuisContentDisposition,
  nomDepuisUrl,
  nettoyerNomFichier,
  ouvrableDehors,
  type LienPdf
} from './liens'
import { PdfTropGros, TAILLE_MAX_PDF, lireFluxBorne, tailleAnnonceeTropGrosse } from './flux'
import { surlignagesValides } from './validation'
import log from '../journal'

export { PdfTropGros, TAILLE_MAX_PDF }

/** PDF téléchargés par Cartable : dossier temporaire de l'appli, vidé au lancement, à la fermeture et à la déconnexion. */
export function dossierPdf(): string {
  return join(app.getPath('temp'), 'Cartable-pdf')
}

/** Surlignages de l'utilisateur : conservés localement, un fichier par PDF (jamais envoyés à Google). */
function dossierSurlignages(): string {
  return join(app.getPath('userData'), 'surlignages')
}

interface FichierPdf extends PdfOuvert {
  chemin: string
}

const fichiers = new Map<string, FichierPdf>()

/** Efface les PDF temporaires et oublie leurs identifiants (lancement, fermeture de l'appli, déconnexion). */
export function viderDossierPdf(): void {
  fichiers.clear()
  try {
    rmSync(dossierPdf(), { recursive: true, force: true })
  } catch (e) {
    log.warn('PDF : dossier temporaire non vidé', e)
  }
}

function empreinte(octets: Uint8Array): string {
  return createHash('sha256').update(octets).digest('hex')
}

async function enregistrer(
  octets: Uint8Array,
  infos: { nom: string | null; cle: string | null; source: string; origine: VueGoogle }
): Promise<PdfOuvert> {
  await mkdir(dossierPdf(), { recursive: true })
  const id = randomUUID()
  const chemin = join(dossierPdf(), `${id}.pdf`)
  await writeFile(chemin, octets)
  const pdf: PdfOuvert = {
    id,
    nom: infos.nom ?? 'Document.pdf',
    cle: infos.cle ?? `sha256:${empreinte(octets)}`,
    origine: infos.origine,
    taille: octets.byteLength,
    source: infos.source
  }
  fichiers.set(id, { ...pdf, chemin })
  return pdf
}

/**
 * Télécharge un lien (probablement) PDF avec la session persist:google (cookies inclus).
 * Renvoie null si ce n'est pas un PDF (document Google natif, page d'avertissement de Drive…) : l'appelant affiche
 * alors le lien dans la vue. Lève PdfTropGros au-delà de TAILLE_MAX_PDF : la lecture s'arrête dès le dépassement
 * (en flux, même sans Content-Length), la requête est abandonnée.
 */
export async function telechargerPdf(ses: Session, lien: LienPdf, origine: VueGoogle, source: string): Promise<PdfOuvert | null> {
  const abandon = new AbortController()
  const reponse = await ses.fetch(lien.telechargement, {
    redirect: 'follow',
    credentials: 'include',
    signal: AbortSignal.any([abandon.signal, AbortSignal.timeout(90_000)])
  })
  if (!reponse.ok) {
    await reponse.body?.cancel().catch(() => undefined)
    if (reponse.status === 404 || reponse.status === 403) return null
    throw new Error(`HTTP ${reponse.status}`)
  }
  const type = reponse.headers.get('content-type') ?? ''
  const nomEntete = nomDepuisContentDisposition(reponse.headers.get('content-disposition'))
  const peutEtrePdf = /application\/(?:pdf|x-pdf|octet-stream)|binary\/octet-stream/i.test(type) || /\.pdf$/i.test(nomEntete ?? '')
  if (!peutEtrePdf || !reponse.body) {
    await reponse.body?.cancel().catch(() => undefined)
    return null
  }
  if (tailleAnnonceeTropGrosse(reponse.headers.get('content-length'), TAILLE_MAX_PDF)) {
    abandon.abort()
    await reponse.body.cancel().catch(() => undefined)
    throw new PdfTropGros()
  }
  const octets = await lireFluxBorne(reponse.body, TAILLE_MAX_PDF, () => abandon.abort())
  if (!commenceParPdf(octets)) return null
  const nom = nomEntete ?? nomDepuisUrl(lien.telechargement)
  return enregistrer(octets, {
    nom: nom && !/\.pdf$/i.test(nom) ? `${nom}.pdf` : nom,
    cle: lien.type === 'drive' ? `drive:${lien.id}` : null,
    source,
    origine
  })
}

/** Téléchargement lancé par la page elle-même (bouton « Télécharger ») : un PDF est détourné vers le lecteur. */
export function estTelechargementPdf(item: DownloadItem): boolean {
  return item.getMimeType() === 'application/pdf' || /\.pdf$/i.test(item.getFilename())
}

export type FinInterception = { pdf: PdfOuvert } | { pdf: null; raison: 'trop-gros' | 'echec' }

/**
 * Détourne un téléchargement PDF vers le dossier temporaire. Limite appliquée : refus si la taille annoncée dépasse
 * TAILLE_MAX_PDF, puis annulation dès que la taille reçue la dépasse.
 */
export function intercepterTelechargement(item: DownloadItem, origine: VueGoogle, surFin: (fin: FinInterception) => void): void {
  const provisoire = join(dossierPdf(), `${randomUUID()}.part`)
  let tropGros = tailleAnnonceeTropGrosse(item.getTotalBytes(), TAILLE_MAX_PDF)
  try {
    // Synchrone : le dossier doit exister AVANT setSavePath (il vient peut-être d'être vidé).
    mkdirSync(dossierPdf(), { recursive: true })
  } catch (e) {
    log.warn('PDF : dossier temporaire impossible à créer', e)
  }
  item.setSavePath(provisoire)
  if (tropGros) {
    item.cancel()
  } else {
    item.on('updated', () => {
      if (!tropGros && item.getReceivedBytes() > TAILLE_MAX_PDF) {
        tropGros = true
        item.cancel()
      }
    })
  }
  item.once('done', (_e, etat) => {
    if (etat !== 'completed' || tropGros) {
      void rm(provisoire, { force: true }).catch(() => undefined)
      surFin({ pdf: null, raison: tropGros ? 'trop-gros' : 'echec' })
      return
    }
    void (async () => {
      try {
        if ((await stat(provisoire)).size > TAILLE_MAX_PDF) {
          surFin({ pdf: null, raison: 'trop-gros' })
          return
        }
        const octets = new Uint8Array(await readFile(provisoire))
        if (!commenceParPdf(octets)) throw new Error('fichier non PDF')
        const url = item.getURL()
        const idDrive = idFichierDrive(url)
        const pdf = await enregistrer(octets, {
          nom: nettoyerNomFichier(item.getFilename()),
          cle: idDrive ? `drive:${idDrive}` : null,
          source: ouvrableDehors(url) ? url : '',
          origine
        })
        surFin({ pdf })
      } catch (e) {
        log.warn('PDF : téléchargement intercepté illisible', e)
        surFin({ pdf: null, raison: 'echec' })
      } finally {
        await rm(provisoire, { force: true }).catch(() => undefined)
      }
    })()
  })
}

export async function lirePdf(id: unknown): Promise<Uint8Array | null> {
  if (typeof id !== 'string') return null
  const f = fichiers.get(id)
  if (!f) return null
  try {
    return new Uint8Array(await readFile(f.chemin))
  } catch (e) {
    log.warn('PDF : lecture impossible', e)
    return null
  }
}

export function ouvrirSource(id: unknown): void {
  if (typeof id !== 'string') return
  const f = fichiers.get(id)
  if (f && ouvrableDehors(f.source)) void shell.openExternal(f.source)
}

function fichierSurlignages(cle: string): string {
  // Nom dérivé de la clé par empreinte : aucun chemin fourni par le rendu n'atteint le disque.
  return join(dossierSurlignages(), `${createHash('sha1').update(cle).digest('hex')}.json`)
}

export async function lireSurlignages(cle: string): Promise<Surlignage[]> {
  try {
    const brut = JSON.parse(await readFile(fichierSurlignages(cle), 'utf-8')) as { surlignages?: unknown }
    return surlignagesValides(brut.surlignages)
  } catch {
    return []
  }
}

export async function ecrireSurlignages(cle: string, liste: unknown): Promise<boolean> {
  try {
    await mkdir(dossierSurlignages(), { recursive: true })
    const contenu = { version: 1, cle, modifie: new Date().toISOString(), surlignages: surlignagesValides(liste) }
    await writeFile(fichierSurlignages(cle), JSON.stringify(contenu), 'utf-8')
    return true
  } catch (e) {
    log.error('Surlignages : écriture impossible', e)
    return false
  }
}
