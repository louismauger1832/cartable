import { app, shell, type DownloadItem, type Session } from 'electron'
import { createHash, randomUUID } from 'node:crypto'
import { mkdirSync, rmSync } from 'node:fs'
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { CANAUX_GOOGLE, estVueGoogle, type PdfOuvert, type Surlignage, type TelechargementPdf, type VueGoogle } from '../../shared/google'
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
import { EXT, ouvrir, ouvrirPdf, sceller, scellerPdf } from '../chiffrement'
import { cleValide, surlignagesValides } from './validation'
import { OuvertureRemplacee, TicketsOuverture } from './ouvertures'
import { requeteGoogle } from '../connecteurs/google'
import { ErreurGoogle } from '../connecteurs/google/erreurs'
import { telechargerFichierDrive } from '../drive/telechargement'
import log from '../journal'

export { PdfTropGros, TAILLE_MAX_PDF }

/** PDF téléchargés par Cartable, CHIFFRÉS avec la clé de la session de l'appli : dossier temporaire de l'appli, vidé au lancement, à la fermeture et à la déconnexion. */
export function dossierPdf(): string {
  return join(app.getPath('temp'), 'Cartable-pdf')
}

/** Surlignages de l'utilisateur : conservés localement et CHIFFRÉS, un fichier par PDF (jamais envoyés à Google). */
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
  const chemin = join(dossierPdf(), `${id}${EXT}`)
  await writeFile(chemin, scellerPdf(octets))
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
    return ouvrirPdf(await readFile(f.chemin))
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
  return join(dossierSurlignages(), `${createHash('sha1').update(cle).digest('hex')}${EXT}`)
}

export async function lireSurlignages(cle: string): Promise<Surlignage[]> {
  try {
    const brut = JSON.parse(ouvrir(await readFile(fichierSurlignages(cle)))) as { surlignages?: unknown }
    return surlignagesValides(brut.surlignages)
  } catch {
    return []
  }
}

/** Synchronisation entre PC : tous les surlignages de ce PC (id = empreinte de la clé, date = dernière modification). */
export async function listerSurlignages(): Promise<{ id: string; maj: number; contenu: unknown }[]> {
  let noms: string[]
  try {
    noms = await readdir(dossierSurlignages())
  } catch {
    return []
  }
  const sortie: { id: string; maj: number; contenu: unknown }[] = []
  for (const nom of noms) {
    if (!nom.endsWith(EXT)) continue
    try {
      const o = JSON.parse(ouvrir(await readFile(join(dossierSurlignages(), nom)))) as { cle?: unknown; modifie?: unknown; surlignages?: unknown }
      const maj = typeof o.modifie === 'string' ? Date.parse(o.modifie) : NaN
      if (cleValide(o.cle) && Number.isFinite(maj)) sortie.push({ id: nom.slice(0, -EXT.length), maj, contenu: { cle: o.cle, surlignages: surlignagesValides(o.surlignages) } })
    } catch {
      /* fichier illisible (autre profil Windows) : ignoré */
    }
  }
  return sortie
}

/** Surlignages reçus de l'autre PC : écrits avec LEUR date (sinon ils repartiraient aussitôt dans l'autre sens). */
export async function ecrireSurlignagesRecus(contenu: unknown, maj: number): Promise<void> {
  const o = contenu as { cle?: unknown; surlignages?: unknown } | null
  if (!o || !cleValide(o.cle) || !Number.isFinite(maj)) return
  await mkdir(dossierSurlignages(), { recursive: true })
  const propre = { version: 1, cle: o.cle, modifie: new Date(maj).toISOString(), surlignages: surlignagesValides(o.surlignages) }
  await writeFile(fichierSurlignages(o.cle), sceller(JSON.stringify(propre)))
}

export async function ecrireSurlignages(cle: string, liste: unknown): Promise<boolean> {
  try {
    await mkdir(dossierSurlignages(), { recursive: true })
    const contenu = { version: 1, cle, modifie: new Date().toISOString(), surlignages: surlignagesValides(liste) }
    await writeFile(fichierSurlignages(cle), sceller(JSON.stringify(contenu)))
    return true
  } catch (e) {
    log.error('Surlignages : écriture impossible', e)
    return false
  }
}

// ------------------------------------------------------------------------------------------- Lecteur commun (J3b)

export { OuvertureRemplacee }

type Envoyer = (canal: string, valeur: unknown) => void
let envoyerRendu: Envoyer | null = null
/** Seule la dernière ouverture demandée pour une page s'affiche (deux clics rapprochés). */
const tickets = new TicketsOuverture<VueGoogle>()

/** Branché par demarrerGoogle : les PDF ouverts par Cours, Gmail et Drive partent vers la fenêtre principale. */
export function brancherLecteurCommun(envoyer: Envoyer): void {
  envoyerRendu = envoyer
}

/** Ouvertures en cours abandonnées (déconnexion, autre compte) : aucune ne s'affichera en finissant. */
export function annulerOuvertures(): void {
  tickets.toutAnnuler()
}

function signaler(t: TelechargementPdf): void {
  envoyerRendu?.(CANAUX_GOOGLE.pdfTelechargement, t)
}

/** Oublie un PDF enregistré qui ne sera pas affiché, et supprime son fichier temporaire. */
async function oublierPdf(id: string): Promise<void> {
  const f = fichiers.get(id)
  fichiers.delete(id)
  if (f) await rm(f.chemin, { force: true }).catch(() => undefined)
}

const MO_MAX = Math.round(TAILLE_MAX_PDF / (1024 * 1024))
export const MESSAGE_PDF_TROP_GROS = `Ce PDF dépasse ${MO_MAX} Mo : ouvre-le dans Google.`

/** Message lisible (tutoiement) pour un échec d'ouverture dans le lecteur. */
export function messageEchecPdf(e: unknown): string {
  if (e instanceof PdfTropGros) return MESSAGE_PDF_TROP_GROS
  if (e instanceof OuvertureRemplacee) return 'Ouverture abandonnée.'
  if (e instanceof ErreurGoogle) {
    if (e.raison === 'exportSizeLimitExceeded') return 'Ce document est trop gros pour être converti en PDF : ouvre-le dans le navigateur.'
    if (e.code === 'reseau') return 'Google est injoignable : vérifie ta connexion puis réessaie.'
    if (e.code === 'non_connecte' || e.code === 'non_configure' || e.code === 'reconnexion') return `${e.titre} (Paramètres → Connecteurs).`
    return e.titre
  }
  if (e instanceof Error && e.message === 'pas un PDF') return 'Ce fichier n’est pas un PDF lisible.'
  return 'Impossible d’ouvrir ce PDF dans Cartable.'
}

/**
 * Affiche « Ouverture du PDF… » dans le lecteur de la page `origine` (à appeler avant un téléchargement qui
 * précède `ouvrirPdfOctets`, par exemple une pièce jointe Gmail). `ouvrirPdfOctets` termine l'état.
 * Renvoie un ticket à passer (facultatif) à `ouvrirPdfOctets` et `signalerEchecPdf` : si une autre ouverture est
 * demandée entre-temps pour la même page, celle-ci ne s'affichera pas.
 */
export function annoncerOuverturePdf(origine: VueGoogle): number {
  const ticket = tickets.nouveau(origine)
  if (estVueGoogle(origine)) signaler({ origine, etape: 'debut' })
  return ticket
}

/** Affiche un échec dans le lecteur de la page `origine` (rien si le ticket est dépassé ou l'ouverture remplacée). */
export function signalerEchecPdf(origine: VueGoogle, e: unknown, ticket?: number): void {
  if (!estVueGoogle(origine) || e instanceof OuvertureRemplacee) return
  if (ticket !== undefined && !tickets.estDernier(origine, ticket)) return
  signaler({ origine, etape: 'erreur', message: messageEchecPdf(e) })
}

/**
 * Ouvre des octets PDF dans le lecteur de la page `origine` (pièce jointe Gmail, fichier Drive…).
 * Vérifie la limite de taille (lève PdfTropGros) et la signature `%PDF-` (lève Error('pas un PDF')), enregistre le
 * fichier sous un identifiant opaque, puis l'envoie au rendu : le lecteur de la page `origine` s'ouvre.
 * `cle` : clé de surlignage stable (`drive:<id>`, `gmail:<message>:<pièce>`…) ; à défaut, empreinte sha256.
 * `source` : adresse « Ouvrir dans le navigateur » (http/https seulement, sinon ignorée).
 * `ticket` (facultatif) : celui d'`annoncerOuverturePdf` ; sans ticket, l'appel compte comme la dernière demande.
 * Échec : le message s'affiche dans le lecteur de la page, puis l'erreur est relancée. Ouverture dépassée par une plus
 * récente : lève OuvertureRemplacee, sans rien afficher.
 */
export async function ouvrirPdfOctets(
  octets: Uint8Array,
  infos: { nom: string; cle?: string; source?: string; origine: VueGoogle; ticket?: number }
): Promise<PdfOuvert> {
  const origine: VueGoogle = estVueGoogle(infos.origine) ? infos.origine : 'drive'
  const ticket = infos.ticket ?? tickets.nouveau(origine)
  if (!tickets.estDernier(origine, ticket)) throw new OuvertureRemplacee()
  try {
    if (octets.byteLength > TAILLE_MAX_PDF) throw new PdfTropGros()
    if (!commenceParPdf(octets)) throw new Error('pas un PDF')
    const nom = nettoyerNomFichier(infos.nom ?? '') ?? 'Document.pdf'
    const pdf = await enregistrer(octets, {
      nom: /\.pdf$/i.test(nom) ? nom : `${nom}.pdf`,
      cle: infos.cle && cleValide(infos.cle) ? infos.cle : null,
      source: infos.source && ouvrableDehors(infos.source) ? infos.source : '',
      origine
    })
    if (!tickets.estDernier(origine, ticket)) {
      await oublierPdf(pdf.id)
      throw new OuvertureRemplacee()
    }
    log.info(`PDF ouvert dans le lecteur (${origine}, ${Math.round(pdf.taille / 1024)} Ko)`)
    envoyerRendu?.(CANAUX_GOOGLE.pdfOuvert, pdf)
    signaler({ origine, etape: 'fin' })
    return pdf
  } catch (e) {
    if (!(e instanceof OuvertureRemplacee)) {
      log.warn(`PDF : ouverture refusée (${e instanceof PdfTropGros ? `plus de ${MO_MAX} Mo` : String(e)})`)
      signalerEchecPdf(origine, e, ticket)
    }
    throw e
  }
}

/**
 * Ouvre un fichier Drive dans le lecteur de la page `origine`, via `requeteGoogle` (portée drive.readonly) :
 * PDF → `files/{id}?alt=media` lu en flux borné à 150 Mo ; Google Docs/Sheets/Slides → export PDF ;
 * autre type (ou téléchargement bloqué par le propriétaire) → 'pas-pdf' : l'appelant propose « Ouvrir dans le
 * navigateur ». Clé de surlignage `drive:<id>`. Le lecteur affiche le chargement puis le PDF, ou le message d'erreur
 * (l'erreur est ensuite relancée : PdfTropGros, ErreurGoogle, Error). Si une autre ouverture est demandée pour la même
 * page pendant le téléchargement, celle-ci lève OuvertureRemplacee sans rien afficher.
 */
export async function ouvrirFichierDrive(fileId: string, origine: VueGoogle): Promise<PdfOuvert | 'pas-pdf'> {
  const page: VueGoogle = estVueGoogle(origine) ? origine : 'drive'
  const ticket = annoncerOuverturePdf(page)
  let lu: Awaited<ReturnType<typeof telechargerFichierDrive>>
  try {
    lu = await telechargerFichierDrive(fileId, requeteGoogle)
  } catch (e) {
    if (!tickets.estDernier(page, ticket)) throw new OuvertureRemplacee()
    log.warn(`PDF : fichier Drive non ouvert (${e instanceof PdfTropGros ? `plus de ${MO_MAX} Mo` : String(e)})`)
    signalerEchecPdf(page, e, ticket)
    throw e
  }
  if (!tickets.estDernier(page, ticket)) throw new OuvertureRemplacee()
  if (lu === 'pas-pdf') {
    signaler({ origine: page, etape: 'fin' })
    return 'pas-pdf'
  }
  return ouvrirPdfOctets(lu.octets, { nom: lu.nom, cle: `drive:${lu.id}`, source: lu.source, origine: page, ticket })
}
