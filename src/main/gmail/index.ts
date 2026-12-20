import { app, dialog, ipcMain, net, session, shell, type BrowserWindow, type IpcMainEvent, type IpcMainInvokeEvent, type Session } from 'electron'
import { readFileSync, rmSync } from 'node:fs'
import { rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { ouvrir, sceller } from '../chiffrement'
import type { ErreurAffichee, EtatGoogle } from '../../shared/connecteurs'
import {
  BOITE_RECEPTION,
  CANAUX_GMAIL as C,
  type ArbreGmail,
  type ConnexionGmail,
  type EtatGmail,
  type FilLu,
  type ListeFils,
  type MessageLu,
  type ResultatLecture,
  type ResultatPieceJointe,
  type ResumeFil
} from '../../shared/gmail'
import { CANAUX } from '../../shared/ipc'
import { etatGoogle, requeteGoogleJson, surChangementGoogle, type OptionsRequete } from '../connecteurs/google'
import { ErreurGoogle, versErreurGoogle } from '../connecteurs/google/erreurs'
import { OuvertureRemplacee, PdfTropGros, TAILLE_MAX_PDF, annoncerOuverturePdf, messageEchecPdf, ouvrirPdfOctets, signalerEchecPdf } from '../google/pdf'
import { expediteurValide } from '../ipc'
import { fenetresCachees } from '../mode'
import log from '../journal'
import { lienSur, type OptionsAssainir } from './assainir'
import {
  MAX_FILS_PAR_LISTE,
  cacheVide,
  construireMessage,
  doitEffacerCache,
  dossierValide,
  idValide,
  lienGmail,
  lireCache,
  marquerDansListes,
  memoriserFil,
  messagesTries,
  objetFil,
  partieValide,
  resumerFil,
  type CacheGmail,
  type CorpsDecode,
  type FilBrut,
  type ListeEnCache,
  type MessageBrut
} from './fils'
import { chargerImages, demanderImage, typeImage, versDataUrl, type ReseauImages } from './images'
import { construireArbre, libellesVisibles, type LibelleBrut } from './libelles'
import { analyserMessage, decoderBase64Url, decoderTexte, nomFichierSur, type AnalyseMessage, type ContenuPartie, type PieceBrute } from './mime'
import { ajouterActualites, retirerActualites } from '../actualites'
import { detecterProfsAbsents } from './profAbsent'

/**
 * Gmail natif (J3b-2 B), processus principal : toutes les requêtes à l'API Gmail (via `requeteGoogleJson`, portée
 * gmail.modify), cache local CHIFFRÉ (`userData/gmail-cache.chiffre`), rafraîchissement en arrière-plan (historyId toutes les
 * 60 s), IPC validé (`expediteurValide` + fenêtre principale seulement). Lecture seule + marquer lu / non lu :
 * rien n'est jamais supprimé, déplacé ni envoyé (le script de tri de Louis range les mails côté Google).
 */

const API = 'https://gmail.googleapis.com/gmail/v1/users/me'
const PAR_PAGE = 25
const SIMULTANEES = 6
const INTERVALLE_VERIFICATION_MS = 60_000
const DELAI_PREMIERE_MAJ_MS = 4_000
/** Une liste plus vieille que ça est rafraîchie quand on l'ouvre. */
const FRAICHEUR_LISTE_MS = 30_000
/** Au-delà, rafraîchissement complet même sans changement signalé par l'historique. */
const FRAICHEUR_MAX_MS = 15 * 60_000
const MAX_FILS_EN_MEMOIRE = 20
const TAILLE_MAX_CORPS = 10 * 1024 * 1024
const TAILLE_MAX_IMAGE_INTEGREE = 3 * 1024 * 1024
const TAILLE_MAX_IMAGES_INTEGREES = 8 * 1024 * 1024
const MAX_IMAGES_INTEGREES = 40

let principale: BrowserWindow | null = null
let cache: CacheGmail = cacheVide(null)
let enCours = false
let erreur: ErreurAffichee | null = null
let dossierCourant = BOITE_RECEPTION
let actualisation: Promise<void> | null = null
let phaseAvant: EtatGoogle['phase'] = 'non_configure'
/**
 * Augmentée à chaque effacement (déconnexion, autre compte). Toute opération note la génération à son départ : dès
 * qu'elle a changé, l'opération s'arrête sans plus rien demander à Google ni rien enregistrer.
 */
let generation = 0
const rafraichissements = new Map<string, Promise<boolean>>()
/** Dernière opération de chaque dossier : rafraîchir et « Charger plus » se suivent, jamais en même temps. */
const files = new Map<string, Promise<unknown>>()

/** Ce qu'il faut garder d'un message lu pour les pièces jointes et « Afficher les images ». */
interface SourceMessage {
  brut: MessageBrut
  analyse: AnalyseMessage
  corps: CorpsDecode
  cids: Map<string, string>
  imagesDistantes: string[]
  images: Map<string, string> | null
}
const memoire = new Map<string, Map<string, SourceMessage>>()
const messageVersFil = new Map<string, string>()

// ---------- Cache disque ----------

function cheminCache(): string {
  return join(app.getPath('userData'), 'gmail-cache.chiffre')
}

function chargerCache(): void {
  try {
    cache = lireCache(ouvrir(readFileSync(cheminCache()))) ?? cacheVide(null)
  } catch {
    cache = cacheVide(null)
  }
}

/**
 * Professeurs absents (J6) : les annonces arrivent par mail. Les fils de la boîte de réception des 14 derniers jours
 * sont passés à la détection (objet + début du message) ; les ids sont stables, l'Accueil ne voit chaque mail qu'une fois.
 */
function detecterAbsences(): void {
  try {
    const fils = cache.listes[BOITE_RECEPTION]?.fils ?? []
    const nouvelles = detecterProfsAbsents(
      fils.map((f) => ({ id: f.id, objet: f.objet, extrait: f.extrait, date: f.date })),
      Date.now()
    )
    if (nouvelles.length) ajouterActualites(nouvelles)
  } catch (e) {
    log.warn(`Gmail : détection des professeurs absents impossible (${e instanceof Error ? e.name : 'erreur'})`)
  }
}

let minuterieSauvegarde: NodeJS.Timeout | undefined
let ecriture: Promise<void> = Promise.resolve()

function sauver(): void {
  clearTimeout(minuterieSauvegarde)
  minuterieSauvegarde = setTimeout(() => {
    const texte = JSON.stringify(cache)
    const chemin = cheminCache()
    ecriture = ecriture
      .then(async () => {
        await writeFile(`${chemin}.tmp`, sceller(texte))
        await rename(`${chemin}.tmp`, chemin)
      })
      .catch((e: unknown) => log.warn(`Gmail : cache non écrit (${String(e)})`))
  }, 1500)
}

/** Plus rien de l'ancien compte, ni en mémoire ni sur le disque, et les opérations en cours n'écriront plus rien. */
function oublierTout(): void {
  generation++
  clearTimeout(minuterieSauvegarde)
  clearTimeout(minuterieLibelles)
  cache = cacheVide(null)
  // Les actualités tirées des mails de ce compte partent avec eux.
  retirerActualites('gmail')
  memoire.clear()
  messageVersFil.clear()
  rafraichissements.clear()
  files.clear()
  actualisation = null
  enCours = false
  erreur = null
  dossierCourant = BOITE_RECEPTION
  const fichiers = [cheminCache(), `${cheminCache()}.tmp`]
  // Tout de suite (l'appli peut être fermée juste après), puis encore après une écriture déjà commencée.
  for (const f of fichiers) {
    try {
      rmSync(f, { force: true })
    } catch (e) {
      log.warn(`Gmail : cache non effacé (${String(e)})`)
    }
  }
  ecriture = ecriture
    .then(async () => {
      for (const f of fichiers) await rm(f, { force: true })
    })
    .catch((e: unknown) => log.warn(`Gmail : cache non effacé (${String(e)})`))
}

// ---------- État envoyé au rendu ----------

function connexion(): ConnexionGmail {
  const e = etatGoogle()
  if (e.phase === 'connecte') return 'connecte'
  if ((e.phase === 'erreur' || e.phase === 'connexion') && cache.majA !== null) return 'reconnexion'
  return 'non_connecte'
}

function etat(): EtatGmail {
  return { connexion: connexion(), compte: etatGoogle().compte, majA: cache.majA, enCours, erreur }
}

function arbre(): ArbreGmail {
  return { boiteNonLus: cache.boiteNonLus ?? 0, libelles: construireArbre(cache.libelles) }
}

function nonLus(): number | null {
  return connexion() === 'non_connecte' ? null : cache.boiteNonLus
}

function vueListe(id: string): ListeFils {
  const l = cache.listes[id]
  return l ? { dossierId: id, fils: l.fils, suivante: l.suivante, majA: l.majA } : { dossierId: id, fils: [], suivante: false, majA: null }
}

function envoyer(canal: string, valeur: unknown): void {
  if (principale && !principale.isDestroyed()) principale.webContents.send(canal, valeur)
}

function emettreTout(): void {
  envoyer(C.etatChangement, etat())
  envoyer(C.dossiersChangement, arbre())
  envoyer(C.nonLusChangement, nonLus())
}

// ---------- Requêtes ----------

/** Arrête une opération commencée avant une déconnexion ou un changement de compte. */
function verifierGeneration(gen: number): void {
  if (gen !== generation) throw new ErreurGoogle('annule', { raison: 'compte_change' })
}

/**
 * Seul chemin vers l'API Gmail. La génération est vérifiée AVANT (la requête partirait avec le jeton du nouveau
 * compte) et APRÈS. Elle l'est encore juste avant chaque enregistrement dans le cache.
 */
async function api<T>(gen: number, chemin: string, options?: OptionsRequete): Promise<T> {
  verifierGeneration(gen)
  try {
    return await requeteGoogleJson<T>(`${API}${chemin}`, options)
  } finally {
    verifierGeneration(gen)
  }
}

/**
 * Applique `fn` à chaque élément, `SIMULTANEES` à la fois. La première erreur arrête tout et est relancée : une
 * liste incomplète ne doit jamais remplacer celle du cache. `fn` décide elle-même des échecs sans gravité.
 */
async function parallele<T, R>(elements: T[], fn: (e: T) => Promise<R>): Promise<R[]> {
  const resultats = new Array<R>(elements.length)
  let suivant = 0
  let echec = false
  const travailleur = async (): Promise<void> => {
    while (!echec && suivant < elements.length) {
      const i = suivant++
      try {
        resultats[i] = await fn(elements[i])
      } catch (e) {
        echec = true
        throw e
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(SIMULTANEES, elements.length) }, travailleur))
  return resultats
}

/** Échec propre à UN élément (404, 500…), par opposition à une panne qui touche tout (réseau, connexion, quota). */
function echecIsole(e: unknown): boolean {
  return e instanceof ErreurGoogle && e.code === 'http'
}

async function actualiserLibelles(gen: number): Promise<void> {
  const r = await api<{ labels?: LibelleBrut[] }>(gen, '/labels')
  // Gmail renvoie toujours au moins ses libellés système : une réponse vide est une réponse abîmée.
  if (!r.labels?.length) throw new ErreurGoogle('http', { raison: 'labels_vides', titre: 'Réponse de Gmail incomplète' })
  const visibles = libellesVisibles(r.labels)
  const champs = 'fields=id,name,type,labelListVisibility,threadsUnread,messagesUnread'
  const boite = await api<LibelleBrut>(gen, `/labels/${BOITE_RECEPTION}?${champs}`)
  const anciens = new Map(cache.libelles.map((l) => [l.id, l]))
  const details = await parallele(visibles, async (l) => {
    try {
      return await api<LibelleBrut>(gen, `/labels/${encodeURIComponent(l.id)}?${champs}`)
    } catch (e) {
      if (!echecIsole(e)) throw e
      // Le libellé reste affiché, avec son dernier compteur connu.
      return { ...l, threadsUnread: anciens.get(l.id)?.threadsUnread }
    }
  })
  verifierGeneration(gen)
  cache.boiteNonLus = Math.max(0, boite.threadsUnread ?? 0)
  cache.libelles = details
}

function resumesConnus(): Map<string, ResumeFil> {
  const m = new Map<string, ResumeFil>()
  for (const l of Object.values(cache.listes)) for (const f of l.fils) m.set(f.id, f)
  return m
}

/** Renvoie false si un fil n'a pas pu être relu (son ancien résumé est gardé) : il faudra repasser. */
async function chargerDossier(gen: number, id: string, suite: boolean): Promise<boolean> {
  verifierGeneration(gen)
  const ancienne = cache.listes[id]
  if (suite && !ancienne?.pageSuivante) return true
  // Un rafraîchissement relit autant de fils qu'il y en avait : la liste ne se replie pas après « Charger plus ».
  const pages = suite ? 1 : Math.max(1, Math.ceil((ancienne?.fils.length ?? 0) / PAR_PAGE))
  const params = new URLSearchParams({ labelIds: id, maxResults: String(Math.min(pages * PAR_PAGE, MAX_FILS_PAR_LISTE)) })
  if (suite && ancienne?.pageSuivante) params.set('pageToken', ancienne.pageSuivante)
  const r = await api<{ threads?: Array<{ id?: string; historyId?: string }>; nextPageToken?: string }>(gen, `/threads?${params}`)
  const connus = resumesConnus()
  const moi = etatGoogle().compte
  const entrees = (r.threads ?? []).filter((t): t is { id: string; historyId?: string } => idValide(t.id))
  let complet = true
  const resumes = await parallele(entrees, async (t): Promise<ResumeFil | null> => {
    const ancien = connus.get(t.id)
    if (ancien && t.historyId && ancien.version === t.historyId) return ancien
    const champs =
      'format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date&metadataHeaders=Content-Type' +
      '&fields=id,historyId,snippet,messages(id,labelIds,snippet,internalDate,payload(mimeType,headers))'
    try {
      return resumerFil(await api<FilBrut>(gen, `/threads/${t.id}?${champs}`), moi)
    } catch (e) {
      // Supprimé entre les deux requêtes : il n'a plus sa place dans la liste.
      if (e instanceof ErreurGoogle && e.statut === 404) return null
      if (!ancien || !echecIsole(e)) throw e
      complet = false
      return ancien
    }
  })
  const nouveaux = resumes.filter((x): x is ResumeFil => x !== null)
  let fils = nouveaux
  if (suite && ancienne) {
    const vus = new Set(ancienne.fils.map((f) => f.id))
    fils = [...ancienne.fils, ...nouveaux.filter((f) => !vus.has(f.id))]
  }
  const liste: ListeEnCache = {
    dossierId: id,
    fils: fils.slice(0, MAX_FILS_PAR_LISTE),
    suivante: Boolean(r.nextPageToken) && fils.length < MAX_FILS_PAR_LISTE,
    majA: Date.now(),
    pageSuivante: r.nextPageToken ?? null
  }
  verifierGeneration(gen)
  cache.listes[id] = liste
  envoyer(C.filsChangement, vueListe(id))
  sauver()
  if (id === BOITE_RECEPTION) detecterAbsences()
  return complet
}

/**
 * Rafraîchit un dossier ou charge sa suite. Une même demande n'est faite qu'une fois ; deux demandes différentes sur
 * un dossier passent l'une après l'autre, sinon un rafraîchissement effacerait la page que « Charger plus » ajoute.
 */
function rafraichirDossier(id: string, suite = false): Promise<boolean> {
  const cle = `${id}${suite ? ':suite' : ''}`
  const dejaLa = rafraichissements.get(cle)
  if (dejaLa) return dejaLa
  const gen = generation
  const precedente = files.get(id) ?? Promise.resolve()
  const p = precedente
    .catch(() => undefined)
    .then(() => chargerDossier(gen, id, suite))
    .finally(() => {
      if (rafraichissements.get(cle) === p) rafraichissements.delete(cle)
      if (files.get(id) === p) files.delete(id)
    })
  rafraichissements.set(cle, p)
  files.set(id, p)
  return p
}

function noterErreur(e: unknown, contexte: string): void {
  const err = versErreurGoogle(e)
  // Opération d'un compte qui n'est plus là : elle n'a plus rien à dire.
  if (err.code === 'annule') return
  log.warn(`Gmail : ${contexte} impossible (${err.message})`)
  // Connexion perdue : c'est l'état Google (bandeau « Reconnecte Google ») qui le dit, pas une erreur de plus.
  erreur = err.code === 'reconnexion' || err.code === 'non_connecte' ? null : err.affichee()
}

/** Rafraîchissement complet : compteurs, boîte de réception, dossier ouvert. */
function actualiser(): Promise<void> {
  if (actualisation) return actualisation
  if (etatGoogle().phase !== 'connecte') return Promise.resolve()
  const gen = generation
  const p = (async () => {
    enCours = true
    envoyer(C.etatChangement, etat())
    try {
      const profil = await api<{ historyId?: string }>(gen, '/profile')
      await actualiserLibelles(gen)
      const complets = await Promise.all([
        rafraichirDossier(BOITE_RECEPTION),
        dossierCourant === BOITE_RECEPTION || rafraichirDossier(dossierCourant)
      ])
      verifierGeneration(gen)
      // Un fil n'a pas pu être relu : l'historique n'est pas validé, la prochaine vérification repassera.
      cache.historyId = complets.every(Boolean) ? (profil.historyId ?? null) : null
      cache.majA = Date.now()
      erreur = null
      sauver()
    } catch (e) {
      noterErreur(e, 'actualisation')
    } finally {
      if (gen === generation) {
        enCours = false
        actualisation = null
        emettreTout()
      }
    }
  })()
  if (gen === generation) actualisation = p
  return p
}

/** Toutes les 60 s : l'historique Gmail dit s'il y a du nouveau (une seule petite requête sinon). */
async function verifierChangements(): Promise<void> {
  if (etatGoogle().phase !== 'connecte' || actualisation) return
  const gen = generation
  if (!cache.historyId || !cache.majA || Date.now() - cache.majA > FRAICHEUR_MAX_MS) return actualiser()
  try {
    const h = await api<{ history?: unknown[]; historyId?: string }>(
      gen,
      `/history?startHistoryId=${encodeURIComponent(cache.historyId)}&maxResults=20&fields=history(id),historyId`
    )
    if (h.history?.length) await actualiser()
    else if (h.historyId && gen === generation) cache.historyId = h.historyId
  } catch (e) {
    // 404 : historyId trop ancien → rafraîchissement complet.
    if (e instanceof ErreurGoogle && e.statut === 404) {
      cache.historyId = null
      await actualiser()
    } else noterErreur(e, 'vérification')
  }
}

let minuterieLibelles: NodeJS.Timeout | undefined
/** Après un « marquer lu / non lu » : compteurs relus un peu plus tard (plusieurs clics = une requête). */
function planifierLibelles(): void {
  clearTimeout(minuterieLibelles)
  const gen = generation
  minuterieLibelles = setTimeout(() => {
    actualiserLibelles(gen)
      .then(() => {
        sauver()
        emettreTout()
      })
      .catch((e: unknown) => noterErreur(e, 'mise à jour des compteurs'))
  }, 1500)
}

// ---------- Lecture d'un fil ----------

async function donneesPiece(gen: number, messageId: string, p: { data?: string; attachmentId?: string }, delaiMs = 60_000): Promise<string | null> {
  if (p.data) return p.data
  if (!p.attachmentId) return null
  const r = await api<{ data?: string }>(
    gen,
    `/messages/${messageId}/attachments/${encodeURIComponent(p.attachmentId)}`,
    { delaiMs }
  )
  return r.data ?? null
}

async function lireContenu(gen: number, messageId: string, c: ContenuPartie | null): Promise<string | null> {
  if (!c || c.taille > TAILLE_MAX_CORPS) return null
  const data = await donneesPiece(gen, messageId, c, 30_000)
  return data ? decoderTexte(decoderBase64Url(data), c.charset) : ''
}

async function chargerImagesIntegrees(gen: number, messageId: string, analyse: AnalyseMessage): Promise<Map<string, string>> {
  const cids = new Map<string, string>()
  let total = 0
  for (const image of analyse.images.slice(0, MAX_IMAGES_INTEGREES)) {
    const type = typeImage(image.type)
    if (!type || image.taille > TAILLE_MAX_IMAGE_INTEGREE || total + image.taille > TAILLE_MAX_IMAGES_INTEGREES) continue
    try {
      const data = await donneesPiece(gen, messageId, image, 30_000)
      if (!data) continue
      const octets = decoderBase64Url(data)
      total += octets.byteLength
      cids.set(image.cid, versDataUrl(type, octets))
    } catch {
      verifierGeneration(gen)
      // Image intégrée illisible : elle reste masquée.
    }
  }
  return cids
}

function optionsPour(src: SourceMessage): OptionsAssainir {
  return {
    imageCid: (cid) => src.cids.get(cid) ?? null,
    imageDistante: (url) => src.images?.get(url) ?? null
  }
}

function memoriser(filId: string, sources: Map<string, SourceMessage>): void {
  memoire.delete(filId)
  memoire.set(filId, sources)
  for (const id of sources.keys()) messageVersFil.set(id, filId)
  while (memoire.size > MAX_FILS_EN_MEMOIRE) {
    const [ancien, s] = memoire.entries().next().value as [string, Map<string, SourceMessage>]
    memoire.delete(ancien)
    for (const id of s.keys()) messageVersFil.delete(id)
  }
}

async function lireFil(filId: string): Promise<ResultatLecture> {
  const gen = generation
  try {
    const brut = await api<FilBrut>(gen, `/threads/${filId}?format=full`, { delaiMs: 30_000 })
    const sources = new Map<string, SourceMessage>()
    const messages: MessageLu[] = []
    for (const m of messagesTries(brut)) {
      if (!idValide(m.id)) continue
      const analyse = analyserMessage(m.payload)
      const [html, texte] = await Promise.all([lireContenu(gen, m.id, analyse.html), lireContenu(gen, m.id, analyse.texte)])
      const src: SourceMessage = {
        brut: m,
        analyse,
        corps: { html, texte },
        cids: await chargerImagesIntegrees(gen, m.id, analyse),
        imagesDistantes: [],
        images: null
      }
      const r = construireMessage(m, analyse, src.corps, optionsPour(src))
      src.imagesDistantes = r.imagesDistantes
      sources.set(m.id, src)
      messages.push(r.message)
    }
    verifierGeneration(gen)
    memoriser(filId, sources)
    const fil: FilLu = { id: filId, objet: objetFil(brut), messages }
    // Ouvrir un mail le marque comme lu (comme sur Gmail) ; le script de tri de Louis le range ensuite.
    if (messages.some((m) => m.nonLu)) void marquer(filId, true)
    memoriserFil(cache, { ...fil, messages: messages.map((m) => ({ ...m, nonLu: false })) })
    sauver()
    return { ok: true, fil, horsLigne: false }
  } catch (e) {
    const err = versErreurGoogle(e)
    log.warn(`Gmail : lecture d'un fil impossible (${err.message})`)
    const enCache = err.code === 'annule' ? undefined : cache.fils.find((f) => f.id === filId)
    if (enCache) return { ok: true, fil: enCache, horsLigne: true }
    return { ok: false, erreur: err.affichee() }
  }
}

async function marquer(filId: string, lu: boolean): Promise<boolean> {
  const gen = generation
  try {
    await api(gen, `/threads/${filId}/modify`, {
      method: 'POST',
      json: lu ? { removeLabelIds: ['UNREAD'] } : { addLabelIds: ['UNREAD'] }
    })
    verifierGeneration(gen)
  } catch (e) {
    noterErreur(e, lu ? 'marquer comme lu' : 'marquer comme non lu')
    envoyer(C.etatChangement, etat())
    return false
  }
  marquerDansListes(cache, filId, !lu)
  for (const [id, l] of Object.entries(cache.listes)) if (l.fils.some((f) => f.id === filId)) envoyer(C.filsChangement, vueListe(id))
  sauver()
  planifierLibelles()
  return true
}

async function afficherImages(filId: string, messageId: string): Promise<string | null> {
  const src = memoire.get(filId)?.get(messageId)
  if (!src) return null
  const gen = generation
  src.images ??= await chargerImages(src.imagesDistantes, reseauImages)
  if (gen !== generation) return null
  return construireMessage(src.brut, src.analyse, src.corps, optionsPour(src)).message.html
}

let sessionImagesCree: Session | null = null
/** Session réseau en mémoire, sans cookies du compte : les images distantes ne savent pas qui les charge. */
function sessionImages(): Session {
  sessionImagesCree ??= session.fromPartition('cartable-gmail-images', { cache: false })
  return sessionImagesCree
}

const reseauImages: ReseauImages = {
  resoudre: async (hote) => (await sessionImages().resolveHost(hote)).endpoints.map((e) => e.address),
  demander: (url, max, signal) => demanderImage((options) => net.request({ ...options, session: sessionImages() }), url, max, signal)
}

// ---------- Pièces jointes ----------

function trouverPiece(messageId: string, partId: string): { filId: string; piece: PieceBrute } | null {
  const filId = messageVersFil.get(messageId)
  const piece = filId ? memoire.get(filId)?.get(messageId)?.analyse.piecesJointes.find((p) => p.partId === partId) : undefined
  return filId && piece ? { filId, piece } : null
}

async function octetsPiece(gen: number, messageId: string, piece: PieceBrute): Promise<Uint8Array> {
  const data = await donneesPiece(gen, messageId, piece, 90_000)
  if (!data) throw new Error('pièce jointe vide')
  return decoderBase64Url(data)
}

/** Échec sans rien à dire (annulé, remplacé, déconnecté) : le rendu n'affiche pas de message vide. */
const SANS_MESSAGE: ResultatPieceJointe = { ok: false, message: '' }
const PIECE_INCONNUE: ResultatPieceJointe = { ok: false, message: 'Rouvre le mail puis réessaie.' }

async function ouvrirPieceJointe(messageId: string, partId: string): Promise<ResultatPieceJointe> {
  const t = trouverPiece(messageId, partId)
  if (!t) return PIECE_INCONNUE
  if (!t.piece.pdf) return { ok: false, message: 'Ce fichier n’est pas un PDF : enregistre-le pour l’ouvrir.' }
  const gen = generation
  // Le ticket fait de cette demande la dernière : une pièce plus lente demandée avant ne s'affichera pas après.
  const ticket = annoncerOuverturePdf('gmail')
  let octets: Uint8Array
  try {
    if (t.piece.taille > TAILLE_MAX_PDF) throw new PdfTropGros()
    octets = await octetsPiece(gen, messageId, t.piece)
  } catch (e) {
    if (gen !== generation) return SANS_MESSAGE
    log.warn(`Gmail : pièce jointe non téléchargée (${String(e)})`)
    signalerEchecPdf('gmail', e, ticket)
    return { ok: false, message: messageEchecPdf(e) }
  }
  try {
    await ouvrirPdfOctets(octets, {
      nom: t.piece.nom,
      cle: `gmail:${messageId}:${partId}`,
      source: lienGmail(t.filId),
      origine: 'gmail',
      ticket
    })
    return { ok: true }
  } catch (e) {
    // Remplacée par une demande plus récente (ou déconnexion) : c'est normal, rien à signaler.
    return e instanceof OuvertureRemplacee ? SANS_MESSAGE : { ok: false, message: messageEchecPdf(e) }
  }
}

/**
 * Marque « vient d'Internet » de Windows (flux NTFS Zone.Identifier) : sans elle, ni SmartScreen ni le mode protégé
 * de Word ne se méfient du fichier. Une clé USB en FAT ne sait pas la garder : le fichier reste enregistré.
 */
async function marquerInternet(chemin: string): Promise<void> {
  if (process.platform !== 'win32') return
  try {
    await writeFile(`${chemin}:Zone.Identifier`, '[ZoneTransfer]\r\nZoneId=3\r\n', 'utf-8')
  } catch (e) {
    log.warn(`Gmail : marque « vient d’Internet » non posée (${(e as NodeJS.ErrnoException).code ?? 'erreur'})`)
  }
}

async function enregistrerPieceJointe(messageId: string, partId: string): Promise<ResultatPieceJointe> {
  const t = trouverPiece(messageId, partId)
  if (!t || !principale) return PIECE_INCONNUE
  const gen = generation
  const choix = await dialog.showSaveDialog(principale, {
    title: 'Enregistrer la pièce jointe',
    buttonLabel: 'Enregistrer',
    defaultPath: join(app.getPath('downloads'), nomFichierSur(t.piece.nom))
  })
  if (choix.canceled || !choix.filePath) return SANS_MESSAGE
  try {
    await writeFile(choix.filePath, await octetsPiece(gen, messageId, t.piece))
    await marquerInternet(choix.filePath)
    log.info('Gmail : pièce jointe enregistrée')
    return { ok: true }
  } catch (e) {
    if (gen !== generation) return SANS_MESSAGE
    log.warn(`Gmail : pièce jointe non enregistrée (${String(e)})`)
    return { ok: false, message: e instanceof ErreurGoogle ? e.titre : 'Impossible d’enregistrer ce fichier.' }
  }
}

// ---------- Démarrage ----------

/** Démarre le module Gmail natif (J3b-2 B) côté principal. Appelé une fois la fenêtre principale créée. */
export function demarrerGmail(fenetre: BrowserWindow): void {
  principale = fenetre
  chargerCache()
  const depart = etatGoogle()
  if (doitEffacerCache(depart, cache)) oublierTout()
  if (depart.phase === 'connecte') cache.compte = depart.compte
  phaseAvant = depart.phase
  // Mails déjà gardés sur ce PC : la détection n'attend pas le réseau.
  if (cache.majA !== null) detecterAbsences()

  const valide = (e: IpcMainEvent | IpcMainInvokeEvent): boolean =>
    expediteurValide(e) && !fenetre.isDestroyed() && e.sender === fenetre.webContents

  surChangementGoogle((g) => {
    // Déconnexion ou autre compte : les mails gardés sur ce PC sont effacés, et rien de ce qui est en cours ne les réécrit.
    const efface = doitEffacerCache(g, cache)
    if (efface) oublierTout()
    if (g.phase === 'connecte') cache.compte = g.compte
    const nouvelle = g.phase === 'connecte' && (phaseAvant !== 'connecte' || efface)
    phaseAvant = g.phase
    emettreTout()
    if (nouvelle) void actualiser()
  })

  ipcMain.handle(C.etat, (e) => (valide(e) ? etat() : null))
  ipcMain.handle(C.dossiers, (e) => (valide(e) ? arbre() : null))
  ipcMain.handle(C.nonLus, (e) => (valide(e) ? nonLus() : null))

  ipcMain.handle(C.fils, (e, id: unknown) => {
    if (!valide(e) || !dossierValide(id)) return null
    dossierCourant = id
    const l = cache.listes[id]
    if (etatGoogle().phase === 'connecte' && (!l?.majA || Date.now() - l.majA > FRAICHEUR_LISTE_MS)) {
      rafraichirDossier(id).catch((err: unknown) => {
        noterErreur(err, 'chargement du dossier')
        envoyer(C.etatChangement, etat())
      })
    }
    return vueListe(id)
  })

  ipcMain.handle(C.plus, async (e, id: unknown) => {
    if (!valide(e) || !dossierValide(id)) return null
    try {
      await rafraichirDossier(id, true)
    } catch (err) {
      noterErreur(err, 'chargement de la suite')
      envoyer(C.etatChangement, etat())
    }
    return vueListe(id)
  })

  ipcMain.handle(C.lireFil, (e, id: unknown) => (valide(e) && idValide(id) ? lireFil(id) : null))
  ipcMain.handle(C.marquer, (e, id: unknown, lu: unknown) =>
    valide(e) && idValide(id) && typeof lu === 'boolean' ? marquer(id, lu) : false
  )
  ipcMain.handle(C.afficherImages, (e, filId: unknown, messageId: unknown) =>
    valide(e) && idValide(filId) && idValide(messageId) ? afficherImages(filId, messageId) : null
  )
  ipcMain.handle(C.ouvrirPieceJointe, (e, messageId: unknown, partId: unknown) =>
    valide(e) && idValide(messageId) && partieValide(partId) ? ouvrirPieceJointe(messageId, partId) : null
  )
  ipcMain.handle(C.enregistrerPieceJointe, (e, messageId: unknown, partId: unknown) =>
    valide(e) && idValide(messageId) && partieValide(partId) ? enregistrerPieceJointe(messageId, partId) : null
  )
  ipcMain.handle(C.actualiser, async (e) => {
    if (valide(e)) await actualiser()
  })

  ipcMain.on(C.ouvrirLien, (e, url: unknown) => {
    if (!valide(e) || typeof url !== 'string') return
    const lien = lienSur(url)
    if (lien) void shell.openExternal(lien)
  })
  ipcMain.on(C.ouvrirDansGmail, (e, filId: unknown) => {
    if (valide(e)) void shell.openExternal(lienGmail(idValide(filId) ? filId : null))
  })
  ipcMain.on(C.allerConnecteurs, (e) => {
    if (valide(e)) fenetre.webContents.send(CANAUX.navigationAller, 'parametres')
  })

  // Modes capture / headless : aucun appel réseau automatique (l'IPC répond quand même).
  if (fenetresCachees()) return
  setTimeout(() => void actualiser(), DELAI_PREMIERE_MAJ_MS)
  setInterval(() => void verifierChangements(), INTERVALLE_VERIFICATION_MS)
}
