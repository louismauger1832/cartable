/**
 * « Mes fichiers » : copies hors ligne des éléments ajoutés par Louis, chiffrées sur ce PC (testé contre un faux serveur).
 *
 * Règles de Louis (12/12/2026) :
 * - rien n'est téléchargé sans un clic (« Ajouter », « Mettre à jour », « Tout mettre à jour ») ;
 * - `verifier` ne fait que LIRE le Nextcloud et note les différences ;
 * - aucune copie n'est retirée d'elle-même : ni élément disparu du serveur, ni place manquante, ni clé illisible. Une
 *   ancienne version n'est effacée qu'une fois la nouvelle entièrement reçue, chiffrée et inscrite dans l'index.
 *
 * Sur le disque (`nextcloud-copies/`) : `index.chiffre` et `cle.chiffre` (gardés par `sceller`), et un fichier au nom
 * opaque par copie (chiffrement/morceaux.ts).
 */
import { createReadStream, createWriteStream, readFileSync } from 'node:fs'
import { mkdir, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import {
  BILAN_VIDE,
  LIMITE_COPIES,
  SEUIL_AVERTISSEMENT,
  type Bilan,
  type ElementCopie,
  type EtatCopie,
  type EtatCopies,
  type ResultatTelechargement,
  type TacheCopies
} from '../../shared/nextcloud'
import { CopieIllisible, EXT, chiffrerFlux, dechiffrerFlux, nouvelleCleCopies, ouvrir, sceller } from '../chiffrement'
import { dansOuEgal, memeChemin, segmentValide, type Chemin } from './chemins'
import type { ClientNextcloud, Compte, Infos } from './client'
import type { Journal } from './connexion'
import { ErreurNextcloud, versErreur } from './erreurs'
import { Jetons } from './registre'
import { typeFichier } from './types'

/** Place laissée libre sur le disque après un téléchargement. */
const MARGE_DISQUE = 200 * 1024 * 1024
/** Un ajout plus gros que cela est sans doute une erreur (et l'index est relu en entier). */
const ELEMENTS_MAX = 20_000
const PROFONDEUR_MAX = 60
const ENTRE_EMISSIONS_MS = 200
const ENTRE_SAUVEGARDES_MS = 2000

/** Erreurs qui concernent tout le serveur ou tout le PC : inutile d'essayer le fichier suivant. */
const GENERALES: ReadonlySet<string> = new Set([
  'non_connecte', 'reconnexion', 'injoignable', 'certificat', 'redirection', 'origine', 'maintenance', 'trop_de_demandes', 'place', 'chiffrement', 'annule'
])
export const estGenerale = (e: ErreurNextcloud): boolean => GENERALES.has(e.code)

interface Contenu {
  id: string
  /** Clé qui a servi à chiffrer. */
  cle: string
  taille: number
}

interface NoeudCopie {
  id: string
  nom: string
  dossier: boolean
  mime: string
  /** Fichier : version copiée. Dossier : version dont tout le contenu est copié. Null : pas encore. */
  etag: string | null
  taille: number | null
  modifie: string | null
  fileId: string | null
  contenu: Contenu | null
  /** Ce qu'a vu la dernière vérification. */
  distant: 'ok' | 'modifie' | 'supprime'
  /** Dossier : éléments présents sur le serveur et pas ici. */
  nouveaux: number
  /** Le fichier chiffré est abîmé ou absent du disque. */
  abime: boolean
  enfants: NoeudCopie[]
}

interface Racine {
  chemin: string[]
  noeud: NoeudCopie
}

interface Index {
  version: 1
  compte: { base: string; uid: string } | null
  verification: string | null
  racines: Racine[]
}

const INDEX_VIDE = (): Index => ({ version: 1, compte: null, verification: null, racines: [] })

// ---------- Relecture de l'index (rien de mal formé n'entre) ----------

const objet = (v: unknown): Record<string, unknown> => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('index')
  return v as Record<string, unknown>
}
const chaine = (v: unknown): string => {
  if (typeof v !== 'string') throw new Error('index')
  return v
}
const chaineOuNull = (v: unknown): string | null => (v === null ? null : chaine(v))
const nombre = (v: unknown): number => {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) throw new Error('index')
  return v
}
const opaque = (v: unknown): string => {
  const t = chaine(v)
  if (!/^[0-9a-f-]{36}$/.test(t)) throw new Error('index')
  return t
}
const segment = (v: unknown): string => {
  if (!segmentValide(v)) throw new Error('index')
  return v
}

function relireNoeud(v: unknown, profondeur = 0): NoeudCopie {
  if (profondeur > PROFONDEUR_MAX + 5) throw new Error('index')
  const o = objet(v)
  const c = o.contenu === null ? null : objet(o.contenu)
  const distant = chaine(o.distant)
  if (distant !== 'ok' && distant !== 'modifie' && distant !== 'supprime') throw new Error('index')
  return {
    id: opaque(o.id),
    nom: segment(o.nom),
    dossier: o.dossier === true,
    mime: chaine(o.mime),
    etag: chaineOuNull(o.etag),
    taille: o.taille === null ? null : nombre(o.taille),
    modifie: chaineOuNull(o.modifie),
    fileId: chaineOuNull(o.fileId),
    contenu: c && { id: opaque(c.id), cle: opaque(c.cle), taille: nombre(c.taille) },
    distant,
    nouveaux: nombre(o.nouveaux),
    abime: o.abime === true,
    enfants: Array.isArray(o.enfants) ? o.enfants.map((e) => relireNoeud(e, profondeur + 1)) : []
  }
}

function relireIndex(texte: string): Index {
  const o = objet(JSON.parse(texte))
  if (o.version !== 1 || !Array.isArray(o.racines)) throw new Error('index')
  const compte = o.compte === null ? null : objet(o.compte)
  return {
    version: 1,
    compte: compte && { base: chaine(compte.base), uid: chaine(compte.uid) },
    verification: chaineOuNull(o.verification),
    racines: o.racines.map((r) => {
      const { chemin, noeud } = objet(r)
      if (!Array.isArray(chemin) || chemin.length === 0) throw new Error('index')
      return { chemin: chemin.map(segment), noeud: relireNoeud(noeud) }
    })
  }
}

// ---------- Petites fonctions sur l'arbre ----------

function* parcourir(n: NoeudCopie): Generator<NoeudCopie> {
  yield n
  for (const e of n.enfants) yield* parcourir(e)
}

function noeudDe(i: Infos): NoeudCopie {
  return {
    id: randomUUID(), nom: i.nom, dossier: i.dossier, mime: i.mime, etag: null, taille: i.taille, modifie: i.modifie,
    fileId: i.fileId, contenu: null, distant: 'ok', nouveaux: 0, abime: false, enfants: []
  }
}

interface Telechargement {
  noeud: NoeudCopie
  chemin: string[]
  infos: Infos
}

interface Plan {
  telechargements: Telechargement[]
  /** Versions des dossiers, inscrites seulement si tout leur contenu est arrivé. */
  dossiers: Array<{ noeud: NoeudCopie; etag: string | null }>
  elements: number
}

/** Emplacement d'un élément dans l'arbre. */
interface Place {
  racine: Racine
  noeud: NoeudCopie
  parent: NoeudCopie | null
  chemin: string[]
}

export interface DependancesCopies {
  dossier: string
  journal: Journal
  surChangement(etat: EtatCopies): void
  /** Octets libres sur le disque des copies. */
  placeLibre(dossier: string): Promise<number>
  /** Seuils abaissés par les tests. */
  seuilAvertissement?: number
  limite?: number
}

export class CopiesHorsLigne {
  private readonly d: DependancesCopies
  private index: Index
  private indexIllisible = false
  private cle: { id: string; octets: Buffer } | null = null
  private cleAbsente = true
  private compteConnecte: Compte | null = null

  private tache: (TacheCopies & { controle: AbortController }) | null = null
  /** Éléments du téléchargement en cours qui ne sont pas encore arrivés. */
  private enAttente = new Set<string>()
  private travail: Promise<void> = Promise.resolve()
  private verification: { controle: AbortController; fin: Promise<void> } | null = null
  private erreurVerification: ErreurNextcloud | null = null
  private erreur: ErreurNextcloud | null = null
  private readonly confirmations = new Jetons<{ cible: string; taille: number }>()

  private revision = 0
  private derniereEmission = 0
  private minuterieEmission: NodeJS.Timeout | undefined
  private derniereSauvegarde = 0
  /** Anciennes versions à effacer, une fois l'index enregistré sans elles. */
  private aEffacer: string[] = []
  private ecriture: Promise<void> = Promise.resolve()

  constructor(d: DependancesCopies) {
    this.d = d
    this.index = this.lireIndex()
    this.lireCle()
  }

  // ---------- Fichiers ----------

  private cheminIndex(): string {
    return join(this.d.dossier, `index${EXT}`)
  }

  private cheminCle(): string {
    return join(this.d.dossier, `cle${EXT}`)
  }

  private cheminContenu(id: string): string {
    return join(this.d.dossier, `${id}${EXT}`)
  }

  private lireIndex(): Index {
    let octets: Buffer
    try {
      octets = readFileSync(this.cheminIndex())
    } catch (e) {
      this.indexIllisible = (e as NodeJS.ErrnoException).code !== 'ENOENT'
      return INDEX_VIDE()
    }
    try {
      return relireIndex(ouvrir(octets))
    } catch {
      this.d.journal.warn('Nextcloud : liste des copies illisible (rien n’est effacé)')
      this.indexIllisible = true
      return INDEX_VIDE()
    }
  }

  private lireCle(): void {
    let octets: Buffer
    try {
      octets = readFileSync(this.cheminCle())
    } catch (e) {
      this.cleAbsente = (e as NodeJS.ErrnoException).code === 'ENOENT'
      return
    }
    this.cleAbsente = false
    try {
      const o = objet(JSON.parse(ouvrir(octets)))
      const cle = Buffer.from(chaine(o.cle), 'base64')
      if (cle.length !== 32) throw new Error('clé')
      this.cle = { id: opaque(o.id), octets: cle }
    } catch {
      this.d.journal.warn('Nextcloud : clé des copies illisible (rien n’est effacé)')
    }
  }

  /** Clé pour écrire. Absente ou illisible : une nouvelle est créée ; l'ancienne est mise de côté, jamais effacée. */
  private async clePourEcrire(): Promise<{ id: string; octets: Buffer }> {
    if (this.cle) return this.cle
    const cle = { id: randomUUID(), octets: nouvelleCleCopies() }
    const scellee = sceller(JSON.stringify({ id: cle.id, cle: cle.octets.toString('base64') }))
    await mkdir(this.d.dossier, { recursive: true })
    if (!this.cleAbsente) await rename(this.cheminCle(), `${this.cheminCle()}.illisible-${Date.now()}`)
    await writeFile(`${this.cheminCle()}.tmp`, scellee, { mode: 0o600 })
    await rename(`${this.cheminCle()}.tmp`, this.cheminCle())
    this.cle = cle
    this.cleAbsente = false
    return cle
  }

  /** Enregistre l'index, une écriture à la fois. */
  private sauver(): Promise<void> {
    const fin = this.ecriture.catch(() => undefined).then(() => this.ecrireIndex())
    this.ecriture = fin
    return fin
  }

  private async ecrireIndex(): Promise<void> {
    if (this.indexIllisible) throw new ErreurNextcloud('disque', { titre: 'La liste de tes copies est illisible' })
    await mkdir(this.d.dossier, { recursive: true })
    // Relevé AVANT l'écriture : une version remplacée pendant celle-ci attendra la suivante.
    const anciens = this.aEffacer
    this.aEffacer = []
    try {
      await writeFile(`${this.cheminIndex()}.tmp`, sceller(JSON.stringify(this.index)), { mode: 0o600 })
      await rename(`${this.cheminIndex()}.tmp`, this.cheminIndex())
    } catch (e) {
      this.aEffacer.push(...anciens)
      throw e
    }
    this.derniereSauvegarde = Date.now()
    for (const id of anciens) await rm(this.cheminContenu(id), { force: true }).catch(() => undefined)
  }

  // ---------- État ----------

  private etatNoeud(n: NoeudCopie): EtatCopie {
    if (n.distant === 'supprime') return 'supprime'
    if (n.dossier) return 'a-jour'
    if (!n.contenu) return 'absent'
    if (n.abime || n.contenu.cle !== this.cle?.id) return 'illisible'
    return n.distant === 'modifie' ? 'nouvelle-version' : 'a-jour'
  }

  private bilan(n: NoeudCopie): Bilan {
    const etat = this.etatNoeud(n)
    const b: Bilan = {
      nouvellesVersions: etat === 'nouvelle-version' ? 1 : 0,
      nouveaux: n.nouveaux,
      supprimes: etat === 'supprime' ? 1 : 0,
      absents: etat === 'absent' ? 1 : 0,
      illisibles: etat === 'illisible' ? 1 : 0
    }
    // Dossier disparu du serveur : son contenu l'est aussi, il ne compte qu'une fois.
    if (etat === 'supprime') return { ...BILAN_VIDE, supprimes: 1 }
    for (const e of n.enfants) {
      const c = this.bilan(e)
      for (const k of Object.keys(b) as Array<keyof Bilan>) b[k] += c[k]
    }
    return b
  }

  private autreCompte(): boolean {
    const i = this.index.compte
    const c = this.compteConnecte
    return this.index.racines.length > 0 && i !== null && c !== null && (i.base !== c.base || i.uid !== c.uid)
  }

  etat(): EtatCopies {
    const bilan = { ...BILAN_VIDE }
    let octets = 0
    let elements = 0
    let cleIllisible = false
    for (const r of this.index.racines) {
      const b = this.bilan(r.noeud)
      for (const k of Object.keys(b) as Array<keyof Bilan>) bilan[k] += b[k]
      for (const n of parcourir(r.noeud)) {
        elements++
        octets += n.contenu?.taille ?? 0
        if (n.contenu && n.contenu.cle !== this.cle?.id) cleIllisible = true
      }
    }
    const t = this.tache
    return {
      stockage: this.indexIllisible ? 'index-illisible' : cleIllisible ? 'cle-illisible' : 'ok',
      autreCompte: this.autreCompte(),
      octets,
      elements,
      revision: this.revision,
      bilan,
      tache: t && { libelle: t.libelle, analyse: t.analyse, faits: t.faits, total: t.total, octets: t.octets, octetsTotal: t.octetsTotal, enCours: t.enCours },
      verification: { enCours: this.verification !== null, derniere: this.index.verification, erreur: this.erreurVerification?.affichee() ?? null },
      erreur: this.erreur?.affichee() ?? null
    }
  }

  /** Prévient le rendu, au plus toutes les 200 ms (la dernière valeur part toujours). */
  private emettre(contenuChange = false): void {
    if (contenuChange) this.revision++
    if (this.minuterieEmission) return
    const attente = Math.max(0, this.derniereEmission + ENTRE_EMISSIONS_MS - Date.now())
    this.minuterieEmission = setTimeout(() => {
      this.minuterieEmission = undefined
      this.derniereEmission = Date.now()
      this.d.surChangement(this.etat())
    }, attente)
  }

  compteChange(compte: Compte | null): void {
    this.compteConnecte = compte
    this.emettre(true)
  }

  private trouver(id: unknown): Place | null {
    if (typeof id !== 'string') return null
    for (const racine of this.index.racines) {
      const chercher = (noeud: NoeudCopie, parent: NoeudCopie | null, chemin: string[]): Place | null => {
        if (noeud.id === id) return { racine, noeud, parent, chemin }
        for (const e of noeud.enfants) {
          const p = chercher(e, noeud, [...chemin, e.nom])
          if (p) return p
        }
        return null
      }
      const p = chercher(racine.noeud, null, racine.chemin)
      if (p) return p
    }
    return null
  }

  /** Contenu d'un dossier (null : éléments ajoutés). Null s'il n'existe plus. */
  lister(dossier: unknown): ElementCopie[] | null {
    const racine = dossier === null
    const noeuds = racine ? this.index.racines.map((r) => r.noeud) : this.trouver(dossier)?.noeud.enfants
    if (!noeuds) return null
    return noeuds.map((n) => {
      const type = typeFichier(n)
      let copies = 0
      let enCours = false
      for (const x of parcourir(n)) {
        if (x.contenu && !x.abime && x.contenu.cle === this.cle?.id) copies++
        enCours ||= this.enAttente.has(x.id)
      }
      return {
        id: n.id, nom: n.nom, dossier: n.dossier, type, taille: n.taille, modifie: n.modifie, pdf: type === 'pdf',
        etat: this.etatNoeud(n), bilan: this.bilan(n), racine, copies, enCours
      }
    })
  }

  /** L'élément distant est déjà copié (lui-même, ou un dossier qui le contient). */
  contient(chemin: Chemin): boolean {
    return !this.autreCompte() && this.index.racines.some((r) => dansOuEgal(chemin, r.chemin))
  }

  fileId(id: unknown): string | null {
    return this.trouver(id)?.noeud.fileId ?? null
  }

  // ---------- Vérification (lecture seule) ----------

  /** Compare les copies avec le Nextcloud. Ne télécharge rien et n'efface rien. */
  verifier(client: () => ClientNextcloud): Promise<void> {
    if (this.verification) return this.verification.fin
    if (this.tache || this.indexIllisible || this.autreCompte()) return Promise.resolve()
    const controle = new AbortController()
    const fin = this.comparerTout(client, controle.signal).finally(() => {
      this.verification = null
      this.emettre(true)
    })
    this.verification = { controle, fin }
    this.emettre()
    return fin
  }

  private async comparerTout(client: () => ClientNextcloud, signal: AbortSignal): Promise<void> {
    this.erreurVerification = null
    try {
      const c = client()
      // La racine d'abord : un « introuvable » plus bas veut alors bien dire « supprimé », et pas « mauvais serveur ».
      await c.infos([], signal)
      for (const r of this.index.racines) {
        try {
          const infos = await c.infosOuNull(r.chemin, signal)
          if (infos) await this.comparer(c, r.noeud, infos, r.chemin, signal)
          else r.noeud.distant = 'supprime'
        } catch (e) {
          const erreur = versErreur(e)
          if (estGenerale(erreur)) throw erreur
          this.erreurVerification = erreur
        }
      }
      if (this.index.racines.length) {
        this.index.verification = new Date().toISOString()
        await this.sauver()
      }
    } catch (e) {
      const erreur = versErreur(e)
      if (erreur.code !== 'annule') this.erreurVerification = erreur
    }
  }

  /** Note les différences d'un élément. Vrai si la copie est complète et identique au serveur. */
  private async comparer(client: ClientNextcloud, n: NoeudCopie, infos: Infos, chemin: string[], signal: AbortSignal): Promise<boolean> {
    if (infos.dossier !== n.dossier) {
      n.distant = 'supprime'
      return false
    }
    if (!n.dossier) {
      const meme = infos.etag !== null && infos.etag === n.etag
      n.distant = meme || !n.contenu ? 'ok' : 'modifie'
      return meme && n.contenu !== null
    }
    n.distant = 'ok'
    // La version d'un dossier Nextcloud change dès que quelque chose change dedans, à n'importe quelle profondeur.
    if (infos.etag !== null && infos.etag === n.etag) return true
    const { dossier, enfants } = await client.lister(chemin, signal)
    const distants = new Map(enfants.map((e) => [`${e.dossier}/${e.nom}`, e]))
    let identique = true
    for (const e of n.enfants) {
      const cle = `${e.dossier}/${e.nom}`
      const d = distants.get(cle)
      distants.delete(cle)
      if (!d) {
        e.distant = 'supprime'
        identique = false
      } else if (!(await this.comparer(client, e, d, [...chemin, e.nom], signal))) {
        identique = false
      }
    }
    n.nouveaux = distants.size
    identique &&= distants.size === 0
    if (identique) n.etag = dossier.etag
    return identique
  }

  // ---------- Téléchargements (demandés par Louis) ----------

  ajouter(client: ClientNextcloud, infos: Infos, jeton?: unknown): Promise<ResultatTelechargement> {
    if (this.contient(infos.chemin)) throw new ErreurNextcloud('conflit', { titre: 'Déjà dans Cartable', detail: 'Utilise « Mettre à jour » dans Mes fichiers.' })
    if (this.autreCompte()) throw new ErreurNextcloud('interdit', { titre: 'Tes copies viennent d’un autre compte Nextcloud', detail: 'Retire-les d’abord de Cartable.' })
    return this.lancer(client, `ajout:${infos.chemin.join('/')}`, `Ajout de « ${infos.nom} »`, jeton, async (plan, signal) => {
      const noeud = await this.planifier(client, null, await client.infos(infos.chemin, signal), plan, signal)
      return () => {
        this.index.compte = { base: client.compte.base, uid: client.compte.uid }
        this.index.racines.push({ chemin: [...infos.chemin], noeud })
      }
    })
  }

  /** Télécharge les nouvelles versions, les nouveaux fichiers et les copies manquantes ou illisibles. Ne retire rien. */
  mettreAJour(client: ClientNextcloud, id: string | null, jeton?: unknown): Promise<ResultatTelechargement> {
    if (this.autreCompte()) throw new ErreurNextcloud('interdit', { titre: 'Tes copies viennent d’un autre compte Nextcloud' })
    const cible = id === null ? null : this.trouver(id)
    if (id !== null && !cible) throw new ErreurNextcloud('introuvable', { titre: 'Cet élément n’est plus dans Cartable' })
    const libelle = cible ? `Mise à jour de « ${cible.noeud.nom} »` : 'Mise à jour de tes fichiers'
    return this.lancer(client, `maj:${id ?? ''}`, libelle, jeton, async (plan, signal) => {
      const places = cible ? [cible] : this.index.racines.map((racine) => ({ racine, noeud: racine.noeud, parent: null, chemin: racine.chemin }))
      await client.infos([], signal)
      const suites: Array<() => void> = []
      for (const p of places) {
        const infos = await client.infosOuNull(p.chemin, signal)
        if (!infos || infos.dossier !== p.noeud.dossier) {
          suites.push(() => {
            p.noeud.distant = 'supprime'
          })
          continue
        }
        const suivant = await this.planifier(client, p.noeud, infos, plan, signal)
        suites.push(() => {
          if (p.parent) p.parent.enfants = p.parent.enfants.map((e) => (e === p.noeud ? suivant : e))
          else p.racine.noeud = suivant
        })
      }
      return () => suites.forEach((s) => s())
    })
  }

  /** Nouvel arbre pour un élément : l'existant n'est pas touché tant que Louis n'a pas tout accepté. */
  private async planifier(client: ClientNextcloud, avant: NoeudCopie | null, infos: Infos, plan: Plan, signal: AbortSignal): Promise<NoeudCopie> {
    if (++plan.elements > ELEMENTS_MAX || infos.chemin.length > PROFONDEUR_MAX) {
      throw new ErreurNextcloud('trop_gros', { titre: 'Dossier trop grand pour Cartable', detail: `Plus de ${ELEMENTS_MAX.toLocaleString('fr-FR')} éléments : ajoute plutôt un sous-dossier.` })
    }
    const n: NoeudCopie = avant ? { ...avant } : noeudDe(infos)
    if (!n.dossier) {
      const change = infos.etag === null || infos.etag !== n.etag
      n.distant = change && n.contenu ? 'modifie' : 'ok'
      if (change || this.etatNoeud(n) !== 'a-jour') plan.telechargements.push({ noeud: n, chemin: infos.chemin, infos })
      return n
    }
    n.distant = 'ok'
    const b = avant && this.bilan({ ...avant, distant: 'ok' })
    if (b && infos.etag !== null && infos.etag === n.etag && b.absents + b.illisibles === 0) return n
    const { dossier, enfants } = await client.lister(infos.chemin, signal)
    const restants = new Map(n.enfants.map((e) => [`${e.dossier}/${e.nom}`, e]))
    const suivants: NoeudCopie[] = []
    for (const i of enfants) {
      const cle = `${i.dossier}/${i.nom}`
      suivants.push(await this.planifier(client, restants.get(cle) ?? null, i, plan, signal))
      restants.delete(cle)
    }
    // Disparus du serveur : gardés, et signalés.
    for (const e of restants.values()) suivants.push({ ...e, distant: 'supprime' })
    n.enfants = suivants
    n.nouveaux = 0
    n.taille = infos.taille
    n.modifie = infos.modifie
    if (restants.size === 0) plan.dossiers.push({ noeud: n, etag: dossier.etag })
    return n
  }

  private async lancer(
    client: ClientNextcloud,
    cible: string,
    libelle: string,
    jeton: unknown,
    preparer: (plan: Plan, signal: AbortSignal) => Promise<() => void>
  ): Promise<ResultatTelechargement> {
    if (this.indexIllisible) throw new ErreurNextcloud('disque', { titre: 'La liste de tes copies est illisible' })
    if (this.tache) throw new ErreurNextcloud('occupe')
    const accord = this.confirmations.prendre(jeton)
    const controle = new AbortController()
    this.tache = { libelle, analyse: true, faits: 0, total: 0, octets: 0, octetsTotal: 0, enCours: null, controle }
    this.erreur = null
    this.emettre()
    let lance = false
    try {
      this.verification?.controle.abort()
      await this.verification?.fin
      const plan: Plan = { telechargements: [], dossiers: [], elements: 0 }
      const appliquer = await preparer(plan, controle.signal)
      const taille = plan.telechargements.reduce((n, t) => n + (t.infos.taille ?? 0), 0)
      await this.exigerPlace(plan, taille)
      if (taille > (this.d.seuilAvertissement ?? SEUIL_AVERTISSEMENT) && !(accord?.cible === cible && taille <= accord.taille)) {
        return { type: 'a-confirmer', jeton: this.confirmations.creer({ cible, taille }), taille }
      }
      const cle = plan.telechargements.length ? await this.clePourEcrire() : null
      if (controle.signal.aborted) throw new ErreurNextcloud('annule')
      appliquer()
      this.enAttente = new Set(plan.telechargements.map((t) => t.noeud.id))
      await this.sauver()
      this.emettre(true)
      Object.assign(this.tache, { analyse: false, total: plan.telechargements.length, octetsTotal: taille })
      lance = true
      this.travail = this.telechargerTout(client, plan, cle, controle.signal)
      return plan.telechargements.length ? { type: 'lance' } : { type: 'rien' }
    } finally {
      if (!lance) {
        this.tache = null
        this.enAttente.clear()
        this.emettre()
      }
    }
  }

  private async exigerPlace(plan: Plan, taille: number): Promise<void> {
    const limite = this.d.limite ?? LIMITE_COPIES
    let garde = 0
    for (const r of this.index.racines) for (const n of parcourir(r.noeud)) garde += n.contenu?.taille ?? 0
    const remplaces = plan.telechargements.reduce((n, t) => n + (t.noeud.contenu?.taille ?? 0), 0)
    const go = (o: number): string => `${(o / 1024 ** 3).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Go`
    if (garde - remplaces + taille > limite) {
      throw new ErreurNextcloud('trop_gros', { titre: `Limite de ${go(limite)} dépassée`, detail: `Tes copies prennent ${go(garde)}, il faudrait ${go(taille)} de plus. Rien n’a été téléchargé.` })
    }
    if (taille === 0) return
    await mkdir(this.d.dossier, { recursive: true })
    if ((await this.d.placeLibre(this.d.dossier)) < taille + MARGE_DISQUE) {
      throw new ErreurNextcloud('place', { detail: `Il faut ${go(taille + MARGE_DISQUE)} libres. Rien n’a été téléchargé, tes copies sont intactes.` })
    }
  }

  private async telechargerTout(client: ClientNextcloud, plan: Plan, cle: { id: string; octets: Buffer } | null, signal: AbortSignal): Promise<void> {
    const t = this.tache as NonNullable<typeof this.tache>
    const echecs: ErreurNextcloud[] = []
    let arret: ErreurNextcloud | null = null
    if (cle) await this.effacerRestes()
    for (const x of plan.telechargements) {
      t.enCours = x.infos.nom
      this.emettre()
      const avant = t.octets
      try {
        await this.telechargerUn(client, x, cle as { id: string; octets: Buffer }, signal, (n) => {
          t.octets += n
          this.emettre()
        })
        t.faits++
        this.enAttente.delete(x.noeud.id)
        this.emettre(true)
        if (Date.now() - this.derniereSauvegarde > ENTRE_SAUVEGARDES_MS) await this.sauver()
      } catch (e) {
        t.octets = avant
        const erreur = versErreur(e)
        if (estGenerale(erreur)) {
          arret = erreur
          break
        }
        echecs.push(erreur)
      }
    }
    try {
      if (!arret && echecs.length === 0) for (const d of plan.dossiers) d.noeud.etag = d.etag
      await this.sauver()
    } catch (e) {
      arret ??= versErreur(e)
    }
    if (arret && arret.code !== 'annule') this.erreur = arret
    else if (echecs.length) {
      this.erreur = new ErreurNextcloud(echecs[0].code, {
        titre: echecs.length === 1 ? 'Un fichier n’a pas pu être téléchargé' : `${echecs.length} fichiers n’ont pas pu être téléchargés`,
        detail: `${echecs[0].titre}. Clique sur « Mettre à jour » pour réessayer.`
      })
    }
    this.d.journal.info(`Nextcloud : copies, ${t.faits} fichier(s) sur ${t.total}${arret ? `, arrêt (${arret.message})` : ''}`)
    this.tache = null
    this.enAttente.clear()
    this.emettre(true)
  }

  private async telechargerUn(client: ClientNextcloud, x: Telechargement, cle: { id: string; octets: Buffer }, signal: AbortSignal, surOctets: (n: number) => void): Promise<void> {
    const id = randomUUID()
    const provisoire = `${this.cheminContenu(id)}.tmp`
    const attendu = x.infos.taille
    const change = new ErreurNextcloud('modifie', { titre: 'Le fichier a changé pendant le téléchargement' })
    let recu = 0
    const compter = async function* (): AsyncGenerator<Uint8Array> {
      for await (const morceau of client.telecharger(x.chemin, signal)) {
        recu += morceau.byteLength
        if (attendu === null || recu > attendu) throw change
        surOctets(morceau.byteLength)
        yield morceau
      }
      if (recu !== attendu) throw change
    }
    try {
      await pipeline(chiffrerFlux(compter(), cle.octets, id), createWriteStream(provisoire, { mode: 0o600 }))
      await rename(provisoire, this.cheminContenu(id))
    } catch (e) {
      await rm(provisoire, { force: true }).catch(() => undefined)
      throw e
    }
    const { noeud, infos } = x
    // L'ancienne version ne part qu'après l'enregistrement de l'index (voir `sauver`).
    if (noeud.contenu) this.aEffacer.push(noeud.contenu.id)
    Object.assign(noeud, {
      contenu: { id, cle: cle.id, taille: recu },
      etag: infos.etag, taille: infos.taille, modifie: infos.modifie, mime: infos.mime, fileId: infos.fileId, distant: 'ok', abime: false
    } satisfies Partial<NoeudCopie>)
  }

  /** Téléchargements coupés par un arrêt brutal : des bouts de fichiers inutilisables (jamais une copie terminée). */
  private async effacerRestes(): Promise<void> {
    const noms = await readdir(this.d.dossier).catch(() => [])
    for (const nom of noms) {
      if (/^[0-9a-f-]{36}\.chiffre\.tmp$/.test(nom)) await rm(join(this.d.dossier, nom), { force: true }).catch(() => undefined)
    }
  }

  /** Arrête le téléchargement en cours : ce qui est arrivé reste, le reste est marqué « non téléchargé ». */
  annuler(): void {
    this.tache?.controle.abort()
  }

  /** Fin de la tâche en cours (tests, déconnexion). */
  async attendre(): Promise<void> {
    await this.travail
    await this.verification?.fin
  }

  // ---------- Lecture d'une copie ----------

  /** Fichier copié, déchiffré à la volée. Abîmé : signalé, jamais effacé. */
  lire(id: unknown): { nom: string; mime: string; taille: number; fileId: string | null; flux: () => AsyncGenerator<Uint8Array> } {
    const p = this.trouver(id)
    if (!p || p.noeud.dossier) throw new ErreurNextcloud('introuvable', { titre: 'Ce fichier n’est plus dans Cartable' })
    const { noeud } = p
    const { contenu } = noeud
    if (!contenu) throw new ErreurNextcloud('introuvable', { titre: 'Fichier pas encore téléchargé', detail: 'Clique sur « Mettre à jour » pour l’avoir hors ligne.' })
    const illisible = (): ErreurNextcloud => new ErreurNextcloud('disque', { titre: 'Copie illisible', detail: 'Clique sur « Télécharger à nouveau ».' })
    const cle = this.cle
    if (!cle || cle.id !== contenu.cle) throw illisible()
    const chemin = this.cheminContenu(contenu.id)
    const flux = async function* (this: CopiesHorsLigne): AsyncGenerator<Uint8Array> {
      try {
        yield* dechiffrerFlux(createReadStream(chemin), cle.octets, contenu.id)
      } catch (e) {
        if (!(e instanceof CopieIllisible) && (e as NodeJS.ErrnoException).code !== 'ENOENT') throw e
        noeud.abime = true
        await this.sauver().catch(() => undefined)
        this.emettre(true)
        throw illisible()
      }
    }.bind(this)
    return { nom: noeud.nom, mime: noeud.mime, taille: contenu.taille, fileId: noeud.fileId, flux }
  }

  // ---------- Retirer (copie locale seulement) ----------

  /** « Retirer de Cartable » : efface la copie de ce PC. Le Nextcloud n'est pas contacté. */
  async retirer(id: unknown): Promise<void> {
    const p = this.trouver(id)
    if (!p) throw new ErreurNextcloud('introuvable', { titre: 'Cet élément n’est plus dans Cartable' })
    if (this.tache) throw new ErreurNextcloud('occupe')
    if (p.parent && p.noeud.distant !== 'supprime') {
      throw new ErreurNextcloud('interdit', { titre: 'Retire plutôt le dossier entier', detail: 'Cet élément fait partie d’un dossier ajouté.' })
    }
    this.verification?.controle.abort()
    await this.verification?.fin
    if (p.parent) p.parent.enfants = p.parent.enfants.filter((e) => e !== p.noeud)
    else this.index.racines = this.index.racines.filter((r) => r !== p.racine)
    for (const n of parcourir(p.noeud)) if (n.contenu) this.aEffacer.push(n.contenu.id)
    if (this.index.racines.length === 0) this.index.compte = null
    await this.sauver()
    this.emettre(true)
  }

  /** Louis a renommé ou déplacé un élément depuis Cartable : la copie suit, sans nouveau téléchargement. */
  async suivreDeplacement(ancien: Chemin, nouveau: Chemin): Promise<void> {
    if (this.autreCompte()) return
    let change = false
    for (const r of this.index.racines) {
      if (dansOuEgal(r.chemin, ancien)) {
        r.chemin = [...nouveau, ...r.chemin.slice(ancien.length)]
        r.noeud.nom = r.chemin[r.chemin.length - 1]
        change = true
      } else if (dansOuEgal(ancien, r.chemin) && memeChemin(ancien.slice(0, -1), nouveau.slice(0, -1))) {
        // Simple changement de nom à l'intérieur d'un dossier copié.
        let n: NoeudCopie | undefined = r.noeud
        for (const nom of ancien.slice(r.chemin.length)) n = n?.enfants.find((e) => e.nom === nom && e.distant !== 'supprime')
        if (!n) continue
        n.nom = nouveau[nouveau.length - 1]
        change = true
      }
    }
    if (!change) return
    await this.sauver()
    this.emettre(true)
  }

  /** Déconnexion demandée par Louis, ou liste illisible qu'il choisit de recommencer : tout est effacé de ce PC. */
  async toutEffacer(): Promise<void> {
    this.annuler()
    this.verification?.controle.abort()
    await this.attendre().catch(() => undefined)
    await rm(this.d.dossier, { recursive: true, force: true, maxRetries: 3 })
    this.index = INDEX_VIDE()
    this.indexIllisible = false
    this.cle = null
    this.cleAbsente = true
    this.aEffacer = []
    this.erreur = null
    this.erreurVerification = null
    this.confirmations.vider()
    this.emettre(true)
  }

  async recommencer(): Promise<void> {
    if (!this.indexIllisible) throw new ErreurNextcloud('interdit')
    await this.toutEffacer()
  }
}
