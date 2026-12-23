/**
 * Claude professeur (J7), sans Electron (tout est injecté) : conversations gardées sur le PC, un processus `claude -p`
 * par message (reprise de la session avec --resume), outils de LECTURE seulement, consigne de professeur.
 * Pièces jointes copiées dans le dossier de travail (Documents\Cartable Claude\pieces) que Claude lit avec Read.
 */
import { randomUUID } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { basename, extname, isAbsolute, join } from 'node:path'
import { ACTIONS_DOCUMENT, MODES_CLAUDE, type ActionDocument, type Conversation, type ErreurClaude, type EtatClaude, type EvenementClaude, type MessageClaude, type ModeClaude, type PieceJointe, type RectZone, type Resultat, type ResumeConversation, type ZoneExpliquee } from '../../shared/claude'
import { CONSIGNE_PROFESSEUR, CONSIGNES_MODE, classerErreur, demandeDocument, lireLigne } from './flux'

const modeValide = (m: unknown): ModeClaude => (MODES_CLAUDE.some((x) => x.id === m) ? (m as ModeClaude) : 'expliquer')
const nombre = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
function rectValide(v: unknown): RectZone | null {
  const r = v as Partial<RectZone> | null
  return r && nombre(r.x) && nombre(r.y) && nombre(r.largeur) && nombre(r.hauteur) && r.largeur > 0 && r.hauteur > 0 ? { x: r.x, y: r.y, largeur: r.largeur, hauteur: r.hauteur } : null
}
const MAX_RAPPEL = 30_000
/** Échanges précédents, les plus récents d'abord gardés, pour reprendre une conversation commencée sur l'autre PC. */
export function rappelEchanges(messages: MessageClaude[]): string[] {
  const lignes: string[] = []
  let taille = 0
  for (const m of [...messages].reverse()) {
    if (!m.texte.trim()) continue
    const l = `${m.role === 'eleve' ? 'Élève' : 'Toi'} : ${m.texte.trim()}`
    if (taille + l.length > MAX_RAPPEL) break
    taille += l.length
    lignes.unshift(l)
  }
  return lignes.length ? ['[Début de notre conversation, pour mémoire]', ...lignes, '[Fin du rappel. Nouvelle demande :]', ''] : []
}

/** Début d'une réponse, sans Markdown, pour l'aperçu du Visualiseur IA. */
function apercuDe(texte: string): string {
  return texte
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\$\$[\s\S]*?\$\$/g, ' ')
    .replace(/[#*_>`|]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180)
}

export const MAX_TEXTE = 20_000
export const MAX_PIECES = 6
export const MAX_IMAGE = 12 * 1024 * 1024
export const MAX_FICHIER = 30 * 1024 * 1024
const OUTILS = ['Read', 'Glob', 'Grep', 'WebSearch', 'WebFetch']

/** Processus lancé (child_process.spawn en vrai, faux dans les tests). */
export interface Processus {
  ecrire(texte: string): void
  surLigne(f: (ligne: string) => void): void
  surErreur(f: (texte: string) => void): void
  surFin(f: (code: number | null) => void): void
  tuer(): void
}

export interface DependancesClaude {
  /** Nom de ce PC (os.hostname). */
  machine: string
  /** Conversations (userData\claude). */
  dossierDonnees: string
  /** Dossier de travail de Claude (Documents\Cartable Claude). */
  dossierTravail: string
  trouver(): Promise<{ chemin: string; version: string } | null>
  lancer(chemin: string, args: string[], cwd: string): Processus
  /** Vignette PNG réduite en data: URL (nativeImage). */
  vignette(png: Uint8Array): string
  ouvrirTerminal(chemin: string): void
  journal(code: string, message: string): void
  surEvenement(e: EvenementClaude): void
  surEtat(e: EtatClaude): void
  maintenant?: () => Date
}

interface Stockee extends Conversation {
  session: string | null
  /** PC où vit la session de `claude` (~/.claude) : --resume n'a de sens que là. */
  machine?: string
}

const ERREURS = {
  introuvable: { code: 'CAR-801', titre: 'Claude introuvable', detail: 'Installe Claude Code sur ce PC, puis rouvre cette fenêtre.' },
  piece: { code: 'CAR-806', titre: 'Pièce jointe refusée', detail: 'Joins un fichier de moins de 30 Mo, ou une zone plus petite.' },
  occupe: { code: 'CAR-804', titre: 'Une réponse est déjà en cours', detail: 'Attends la fin, ou arrête-la.' },
  vide: { code: 'CAR-804', titre: 'Message vide', detail: 'Écris ta question.' },
  conversation: { code: 'CAR-804', titre: 'Conversation introuvable', detail: undefined }
} satisfies Record<string, ErreurClaude>

const idValide = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f-]{36}$/.test(v)

export class ServiceClaude {
  private readonly d: DependancesClaude
  private conversations: Map<string, Stockee> | null = null
  private commande: { chemin: string; version: string } | null | undefined
  private erreur: ErreurClaude | null = null
  private besoinConnexion = false
  private aOuvrir: string | null = null
  private enCours: { conversation: string; processus: Processus; message: MessageClaude; arrete: boolean } | null = null

  constructor(d: DependancesClaude) {
    this.d = d
  }

  private maintenant(): Date {
    return this.d.maintenant?.() ?? new Date()
  }

  // ---------- Commande `claude` ----------

  private async commandeClaude(forcer = false): Promise<{ chemin: string; version: string } | null> {
    if (this.commande === undefined || forcer || this.commande === null) {
      this.commande = await this.d.trouver().catch(() => null)
      if (!this.commande) this.d.journal('CAR-801', 'Claude : commande claude introuvable sur ce PC')
    }
    return this.commande
  }

  async etat(): Promise<EtatClaude> {
    const c = await this.commandeClaude()
    return this.etatSync(c)
  }

  private etatSync(c = this.commande ?? null): EtatClaude {
    return {
      disponible: Boolean(c),
      version: c?.version ?? null,
      dossier: this.d.dossierTravail,
      erreur: c ? this.erreur : ERREURS.introuvable,
      enCours: this.enCours?.conversation ?? null,
      besoinConnexion: this.besoinConnexion,
      aOuvrir: this.aOuvrir
    }
  }

  private emettre(): void {
    this.d.surEtat(this.etatSync())
  }

  async seConnecter(): Promise<void> {
    const c = await this.commandeClaude(true)
    if (!c) return
    this.d.ouvrirTerminal(c.chemin)
    // La prochaine question dira si la connexion a marché.
    this.besoinConnexion = false
    this.erreur = null
    this.emettre()
  }

  // ---------- Conversations ----------

  private get dossierConv(): string {
    return join(this.d.dossierDonnees, 'conversations')
  }

  private charger(): Map<string, Stockee> {
    if (this.conversations) return this.conversations
    const m = new Map<string, Stockee>()
    try {
      for (const f of readdirSync(this.dossierConv)) {
        if (!f.endsWith('.json')) continue
        try {
          const o = JSON.parse(readFileSync(join(this.dossierConv, f), 'utf8')) as Stockee
          if (idValide(o.id) && Array.isArray(o.messages)) {
            // Une réponse coupée par la fermeture de Cartable n'est plus « en cours ».
            for (const msg of o.messages) if (msg.etat === 'en_cours') msg.etat = 'arrete'
            // Avant la 1.1, rien n'était synchronisé : la session est forcément d'ici.
            o.machine ??= this.d.machine
            m.set(o.id, o)
          }
        } catch {
          /* fichier abîmé : ignoré */
        }
      }
    } catch {
      /* pas encore de dossier */
    }
    return (this.conversations = m)
  }

  private enregistrer(c: Stockee): void {
    try {
      mkdirSync(this.dossierConv, { recursive: true })
      const f = join(this.dossierConv, `${c.id}.json`)
      writeFileSync(`${f}.tmp`, JSON.stringify(c), 'utf8')
      renameSync(`${f}.tmp`, f)
    } catch {
      this.d.journal('CAR-807', 'Claude : conversation non enregistrée')
    }
  }

  private publique(c: Stockee): Conversation {
    const { session: _session, machine: _machine, ...reste } = c
    void _session
    void _machine
    return reste
  }

  lister(): ResumeConversation[] {
    return [...this.charger().values()].map(({ id, titre, maj }) => ({ id, titre, maj })).sort((a, b) => b.maj.localeCompare(a.maj))
  }

  ouvrir(id: unknown): Conversation | null {
    if (!idValide(id)) return null
    this.ouverte(id)
    const c = this.charger().get(id)
    return c ? this.publique(c) : null
  }

  nouvelle(titre = 'Nouvelle conversation'): Conversation {
    const c: Stockee = { id: randomUUID(), titre, maj: this.maintenant().toISOString(), messages: [], session: null }
    this.charger().set(c.id, c)
    this.enregistrer(c)
    return this.publique(c)
  }

  supprimer(id: unknown): ResumeConversation[] {
    if (idValide(id) && this.enCours?.conversation !== id) {
      this.charger().delete(id)
      rmSync(join(this.dossierConv, `${id}.json`), { force: true })
      // Trace datée : l'autre PC supprimera aussi cette conversation (synchronisation par Nextcloud).
      const traces = this.lireTraces()
      traces[id] = this.maintenant().getTime()
      this.ecrireTraces(traces)
    }
    return this.lister()
  }

  // ---------- Synchronisation entre PC ----------

  private get fichierTraces(): string {
    return join(this.d.dossierDonnees, 'supprimees.json')
  }

  private lireTraces(): Record<string, number> {
    try {
      const o = JSON.parse(readFileSync(this.fichierTraces, 'utf8')) as Record<string, unknown>
      return Object.fromEntries(Object.entries(o).filter((e): e is [string, number] => idValide(e[0]) && typeof e[1] === 'number'))
    } catch {
      return {}
    }
  }

  private ecrireTraces(t: Record<string, number>): void {
    try {
      mkdirSync(this.d.dossierDonnees, { recursive: true })
      writeFileSync(this.fichierTraces, JSON.stringify(t), 'utf8')
    } catch {
      /* au pire, la conversation revient de l'autre PC */
    }
  }

  /** Conversations (et traces de suppression) pour la synchronisation ; la réponse en cours attend la fin. */
  elementsSynchro(): { id: string; maj: number; contenu: unknown | null }[] {
    const sortie: { id: string; maj: number; contenu: unknown | null }[] = []
    for (const c of this.charger().values()) {
      if (this.enCours?.conversation === c.id) continue
      sortie.push({ id: c.id, maj: Date.parse(c.maj) || 0, contenu: c })
    }
    for (const [id, maj] of Object.entries(this.lireTraces())) if (!this.charger().has(id)) sortie.push({ id, maj, contenu: null })
    return sortie
  }

  /** Conversation reçue de l'autre PC (null : supprimée là-bas). Jamais celle dont la réponse est en cours ici. */
  appliquerSynchro(id: string, contenu: unknown | null, maj: number): void {
    if (!idValide(id) || this.enCours?.conversation === id) return
    if (contenu === null) {
      this.charger().delete(id)
      rmSync(join(this.dossierConv, `${id}.json`), { force: true })
      const traces = this.lireTraces()
      traces[id] = maj
      this.ecrireTraces(traces)
    } else {
      const c = contenu as Stockee
      if (c?.id !== id || !Array.isArray(c.messages) || typeof c.titre !== 'string') return
      c.maj = new Date(maj).toISOString()
      c.machine ??= 'autre PC'
      for (const m of c.messages) if (m.etat === 'en_cours') m.etat = 'arrete'
      this.charger().set(id, c)
      this.enregistrer(c)
      const traces = this.lireTraces()
      if (id in traces) {
        delete traces[id]
        this.ecrireTraces(traces)
      }
    }
    this.d.surEvenement({ type: 'synchro', conversation: id })
  }

  // ---------- Pièces jointes ----------

  private preparerPieces(conversation: string, pieces: unknown): { chemins: string[]; images: string[]; fichiers: string[] } | null {
    if (!Array.isArray(pieces) || pieces.length > MAX_PIECES) return null
    const dossier = join(this.d.dossierTravail, 'pieces')
    mkdirSync(dossier, { recursive: true })
    const chemins: string[] = []
    const images: string[] = []
    const fichiers: string[] = []
    for (const [i, brut] of pieces.entries()) {
      const p = brut as PieceJointe
      if (p?.type === 'image' && p.png instanceof Uint8Array && p.png.length > 0 && p.png.length <= MAX_IMAGE) {
        const nom = `${conversation.slice(0, 8)}-${Date.now()}-${i}.png`
        const chemin = join(dossier, nom)
        writeFileSync(chemin, p.png)
        chemins.push(chemin)
        images.push(this.d.vignette(p.png))
      } else if (p?.type === 'fichier' && typeof p.chemin === 'string' && isAbsolute(p.chemin) && existsSync(p.chemin)) {
        const s = statSync(p.chemin)
        if (!s.isFile() || s.size > MAX_FICHIER) return null
        if (p.chemin.startsWith(dossier)) {
          chemins.push(p.chemin)
          fichiers.push(basename(p.chemin))
          continue
        }
        const nom = `${basename(p.chemin, extname(p.chemin)).slice(0, 80)}-${Date.now()}${extname(p.chemin)}`
        const chemin = join(dossier, nom)
        copyFileSync(p.chemin, chemin)
        chemins.push(chemin)
        fichiers.push(basename(p.chemin))
      } else return null
    }
    return { chemins, images, fichiers }
  }

  // ---------- Envoi ----------

  async envoyer(conversation: unknown, texte: unknown, pieces: unknown, mode?: unknown): Promise<Resultat> {
    if (!idValide(conversation)) return { ok: false, erreur: ERREURS.conversation }
    const c = this.charger().get(conversation)
    if (!c) return { ok: false, erreur: ERREURS.conversation }
    if (this.enCours) return { ok: false, erreur: ERREURS.occupe }
    const question = typeof texte === 'string' ? texte.trim().slice(0, MAX_TEXTE) : ''
    const nbPieces = Array.isArray(pieces) ? pieces.length : 0
    if (!question && nbPieces === 0) return { ok: false, erreur: ERREURS.vide }
    const cmd = await this.commandeClaude()
    if (!cmd) return { ok: false, erreur: ERREURS.introuvable }
    mkdirSync(this.d.dossierTravail, { recursive: true })
    let jointes: ReturnType<ServiceClaude['preparerPieces']>
    try {
      jointes = this.preparerPieces(c.id, pieces ?? [])
    } catch {
      jointes = null
    }
    if (!jointes) return { ok: false, erreur: ERREURS.piece }

    const date = this.maintenant().toISOString()
    const eleve: MessageClaude = { id: randomUUID(), role: 'eleve', texte: question, images: jointes.images, fichiers: jointes.fichiers, outils: [], etat: 'fini', erreur: null, date }
    const reponse: MessageClaude = { id: randomUUID(), role: 'claude', texte: '', images: [], fichiers: [], outils: [], etat: 'en_cours', erreur: null, date }
    c.messages.push(eleve, reponse)
    if (c.messages.length === 2 && c.titre === 'Nouvelle conversation') c.titre = (question || jointes.fichiers[0] || 'Image').replace(/\s+/g, ' ').slice(0, 60)
    c.maj = date
    this.enregistrer(c)

    // Session née sur l'autre PC (conversation synchronisée) : on redonne les échanges au lieu de --resume.
    const reprise = Boolean(c.session && idValide(c.session) && c.machine === this.d.machine)
    const invite = [
      ...(reprise ? [] : rappelEchanges(c.messages.slice(0, -2))),
      ...(mode === null ? [] : [CONSIGNES_MODE[modeValide(mode)], '']),
      question || 'Explique-moi ce que contient la pièce jointe.',
      ...(jointes.chemins.length ? ['', 'Pièces jointes (lis-les avec l’outil Read) :', ...jointes.chemins.map((p) => `- ${p}`)] : [])
    ].join('\n')
    const args = [
      '-p',
      '--output-format', 'stream-json',
      '--verbose',
      '--include-partial-messages',
      '--tools', OUTILS.join(','),
      '--allowedTools', OUTILS.join(','),
      '--permission-mode', 'dontAsk',
      '--strict-mcp-config',
      '--append-system-prompt', CONSIGNE_PROFESSEUR,
      ...(reprise ? ['--resume', c.session as string] : [])
    ]

    let proc: Processus
    try {
      proc = this.d.lancer(cmd.chemin, args, this.d.dossierTravail)
    } catch {
      reponse.etat = 'erreur'
      reponse.erreur = ERREURS.introuvable
      this.enregistrer(c)
      return { ok: false, erreur: ERREURS.introuvable }
    }
    const courant = { conversation: c.id, processus: proc, message: reponse, arrete: false }
    this.enCours = courant
    this.d.surEvenement({ type: 'debut', conversation: c.id, message: { ...eleve } })
    this.d.surEvenement({ type: 'debut', conversation: c.id, message: { ...reponse } })
    this.emettre()

    let fini = false
    let stderr = ''
    const terminer = (erreur: ErreurClaude | null, texteFinal?: string): void => {
      if (fini) return
      fini = true
      if (courant.arrete) {
        reponse.etat = 'arrete'
      } else if (erreur) {
        reponse.etat = 'erreur'
        reponse.erreur = erreur
        this.besoinConnexion = erreur.code === 'CAR-802'
        this.erreur = erreur.code === 'CAR-802' || erreur.code === 'CAR-803' ? erreur : null
        this.d.journal(erreur.code, `Claude : ${erreur.titre}`)
      } else {
        if (!reponse.texte.trim() && texteFinal) reponse.texte = texteFinal
        reponse.etat = 'fini'
        this.besoinConnexion = false
        this.erreur = null
      }
      c.maj = this.maintenant().toISOString()
      this.enregistrer(c)
      if (this.enCours === courant) this.enCours = null
      if (reponse.etat === 'erreur' && reponse.erreur) this.d.surEvenement({ type: 'erreur', conversation: c.id, message: reponse.id, erreur: reponse.erreur })
      this.d.surEvenement({ type: 'fin', conversation: c.id, message: { ...reponse } })
      this.emettre()
    }

    proc.surLigne((ligne) => {
      const lu = lireLigne(ligne)
      if (!lu || fini) return
      if (lu.type === 'session') {
        c.session = lu.id
        c.machine = this.d.machine
      } else if (lu.type === 'bloc') {
        if (reponse.texte && !reponse.texte.endsWith('\n\n')) {
          reponse.texte += '\n\n'
          this.d.surEvenement({ type: 'morceau', conversation: c.id, message: reponse.id, texte: '\n\n' })
        }
      } else if (lu.type === 'texte') {
        reponse.texte += lu.texte
        this.d.surEvenement({ type: 'morceau', conversation: c.id, message: reponse.id, texte: lu.texte })
      } else if (lu.type === 'outil') {
        reponse.outils.push(lu.outil)
        this.d.surEvenement({ type: 'outil', conversation: c.id, message: reponse.id, outil: lu.outil })
      } else if (lu.type === 'fin') {
        if (lu.session) {
          c.session = lu.session
          c.machine = this.d.machine
        }
        terminer(null, lu.texte)
      } else if (lu.type === 'erreur') {
        if (lu.session) {
          c.session = lu.session
          c.machine = this.d.machine
        }
        terminer(lu.erreur)
      }
    })
    proc.surErreur((t) => {
      stderr = (stderr + t).slice(-2000)
    })
    proc.surFin((code) => {
      if (!fini) terminer(courant.arrete || code === 0 ? null : classerErreur(stderr || `code ${code}`))
    })
    proc.ecrire(invite)
    return { ok: true }
  }

  arreter(conversation: unknown): void {
    const e = this.enCours
    if (!e || e.conversation !== conversation) return
    e.arrete = true
    this.d.journal('CAR-805', 'Claude : réponse arrêtée')
    e.processus.tuer()
  }

  /** Zone d'un PDF : nouvelle conversation, image jointe, réponse lancée tout de suite dans le mode choisi. */
  async expliquerZone(png: unknown, contexte: unknown, mode?: unknown): Promise<Resultat & { conversation?: string }> {
    if (!(png instanceof Uint8Array) || png.length > MAX_IMAGE) return { ok: false, erreur: ERREURS.piece }
    const o = (contexte ?? {}) as { document?: unknown; page?: unknown; cle?: unknown; zone?: unknown }
    const doc = typeof o.document === 'string' ? o.document.slice(0, 120) : 'mon cours'
    const page = nombre(o.page) ? Math.max(1, Math.round(o.page)) : 1
    const m = modeValide(mode)
    const verbe = m === 'resoudre' ? 'Résous ce qu’il y a dans' : m === 'exercices' ? 'Crée des exercices similaires à' : 'Explique-moi ce qu’il y a dans'
    const c = this.nouvelle(`Zone · ${doc} p. ${page}`)
    const stockee = this.charger().get(c.id) as Stockee
    if (typeof o.cle === 'string' && o.cle.length <= 300) {
      stockee.zone = { cle: o.cle, document: doc, page, zone: rectValide(o.zone), mode: m, vignette: this.d.vignette(png) }
      this.enregistrer(stockee)
    }
    const texte = `${verbe} cette zone de mon cours « ${doc} », page ${page}.`
    const r = await this.envoyer(c.id, texte, [{ type: 'image', png, nom: 'zone.png' }], m)
    return r.ok ? { ok: true, conversation: c.id } : r
  }

  /** PDF entier (fiche, quiz, plan de révision) : le PDF est joint, Claude le lit en entier. */
  async analyserPdf(octets: unknown, contexte: unknown, action: unknown): Promise<Resultat & { conversation?: string }> {
    if (!(octets instanceof Uint8Array) || octets.length === 0 || octets.length > MAX_FICHIER) return { ok: false, erreur: ERREURS.piece }
    const a = ACTIONS_DOCUMENT.find((x) => x.id === action)
    if (!a) return { ok: false, erreur: ERREURS.vide }
    const brut = (contexte as { document?: unknown } | null)?.document
    const doc = typeof brut === 'string' && brut.trim() ? brut.trim().slice(0, 120) : 'cours.pdf'
    const nom = doc.toLowerCase().endsWith('.pdf') ? doc : `${doc}.pdf`
    const dossier = join(this.d.dossierTravail, 'pieces')
    mkdirSync(dossier, { recursive: true })
    const chemin = join(dossier, `${nom.replace(/[\\/:*?"<>|]/g, '_').slice(0, 90)}`)
    writeFileSync(chemin, octets)
    const c = this.nouvelle(`${a.libelle} · ${doc}`)
    const aujourdhui = this.maintenant().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
    const r = await this.envoyer(c.id, demandeDocument(a.id as ActionDocument, doc, aujourdhui), [{ type: 'fichier', chemin }], null)
    return r.ok ? { ok: true, conversation: c.id } : r
  }

  /** Question toute faite (calculatrice) dans une nouvelle conversation. */
  async demander(texte: unknown, mode: unknown, titre: unknown): Promise<Resultat & { conversation?: string }> {
    if (typeof texte !== 'string' || !texte.trim()) return { ok: false, erreur: ERREURS.vide }
    const c = this.nouvelle(typeof titre === 'string' && titre.trim() ? titre.trim().slice(0, 60) : 'Calcul')
    const r = await this.envoyer(c.id, texte.slice(0, MAX_TEXTE), [], modeValide(mode))
    return r.ok ? { ok: true, conversation: c.id } : r
  }

  /** Recherche globale : titre ou texte des messages (sans accents ni casse), 10 conversations au plus. */
  rechercher(texte: unknown): { id: string; titre: string; extrait: string; maj: string }[] {
    if (typeof texte !== 'string' || !texte.trim()) return []
    const plat = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    const q = plat(texte.trim().slice(0, 200))
    const sortie: { id: string; titre: string; extrait: string; maj: string }[] = []
    for (const c of [...this.charger().values()].sort((a, b) => b.maj.localeCompare(a.maj))) {
      const msg = c.messages.find((m) => plat(m.texte).includes(q))
      if (!plat(c.titre).includes(q) && !msg) continue
      let extrait = ''
      if (msg) {
        const i = plat(msg.texte).indexOf(q)
        extrait = apercuDe(msg.texte.slice(Math.max(0, i - 60), i + 120))
      }
      sortie.push({ id: c.id, titre: c.titre, extrait, maj: c.maj })
      if (sortie.length >= 10) break
    }
    return sortie
  }

  /** Demande d'ouverture d'une conversation (fenêtre Claude qui s'ouvre, ou déjà ouverte). */
  montrer(id: unknown): void {
    if (!idValide(id) || !this.charger().has(id)) return
    this.aOuvrir = id
    this.d.surEvenement({ type: 'ouvrir', conversation: id })
    this.emettre()
  }

  /** La fenêtre Claude a ouvert la conversation demandée. */
  ouverte(id: string): void {
    if (this.aOuvrir === id) this.aOuvrir = null
  }

  /** Zones dont Claude a parlé pour un PDF, de la plus récente à la plus ancienne. */
  zones(cle: unknown): ZoneExpliquee[] {
    if (typeof cle !== 'string') return []
    return [...this.charger().values()]
      .filter((c) => c.zone?.cle === cle)
      .map((c) => {
        const z = c.zone as NonNullable<Stockee['zone']>
        const rep = c.messages.find((m) => m.role === 'claude')
        return { conversation: c.id, cle: z.cle, document: z.document, page: z.page, zone: z.zone, mode: z.mode, vignette: z.vignette, apercu: rep ? apercuDe(rep.texte) : '', date: c.messages[0]?.date ?? c.maj }
      })
      .sort((a, b) => b.date.localeCompare(a.date))
  }

  /** À la fermeture de Cartable : la réponse en cours est arrêtée (aucun processus orphelin). */
  fermer(): void {
    if (this.enCours) {
      this.enCours.arrete = true
      this.enCours.processus.tuer()
    }
  }
}
