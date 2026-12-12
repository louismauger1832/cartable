/**
 * Cloud (Nextcloud), J3c : réunit connexion, exploration, envois et copies hors ligne. Sans Electron (tout est injecté), donc
 * testé en entier contre un faux Nextcloud.
 *
 * Règle de Louis (12/12/2026) : « c'est moi qui gère, rien n'est géré automatiquement ». Créer ce service ne fait aucune
 * requête, `verifierCopies` et `lister` ne font que lire ; tout le reste répond à un clic précis et n'est jamais rejoué.
 */
import { createWriteStream } from 'node:fs'
import { rename, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import {
  compteEnregistre,
  type DemandeSuppression,
  type ElementCloud,
  type EtatCopies,
  type EtatEnvoi,
  type EtatNextcloud,
  type ListeCloud,
  type Reponse,
  type ResultatConnexion,
  type ResultatDeplacement,
  type ResultatTelechargement
} from '../../shared/nextcloud'
import { EXT } from '../chiffrement'
import { TAILLE_MAX_PDF } from '../google/flux'
import { memeChemin, nomLibre, validerNom } from './chemins'
import type { ClientNextcloud, Infos } from './client'
import { ConnexionNextcloud, type DependancesConnexion, type Journal } from './connexion'
import { CopiesHorsLigne, type DependancesCopies } from './copies'
import { Envois, type DependancesEnvois } from './envois'
import { ErreurNextcloud, versErreur } from './erreurs'
import { Jetons, Registre } from './registre'
import { typeFichier } from './types'

/** Lecteur PDF commun (google/pdf.ts), injecté. */
export interface Lecteur {
  annoncer(): number
  ouvrir(octets: Uint8Array, infos: { nom: string; cle?: string; ticket: number }): Promise<unknown>
  echec(e: unknown, ticket: number): void
}

export interface DependancesService {
  /** Dossier userData. */
  dossier: string
  journal: Journal
  recuperer: DependancesConnexion['recuperer']
  ouvrirNavigateur(url: string): Promise<void>
  surTailnet(): boolean
  placeLibre: DependancesCopies['placeLibre']
  lecteur: Lecteur
  /** Boîte « Enregistrer sous… » : chemin choisi, ou null. */
  demanderDestination(nom: string): Promise<string | null>
  surEtat(etat: EtatNextcloud): void
  surCopies(etat: EtatCopies): void
  surEnvois(envois: EtatEnvoi[]): void
  /** Réglages réservés aux tests. */
  tests?: {
    connexion?: Partial<DependancesConnexion>
    copies?: Partial<DependancesCopies>
    envois?: Partial<DependancesEnvois>
  }
}

interface Conflit {
  vu: Infos
  vers: string[]
  existant: Infos
  nomLibre: string
}

export class ServiceNextcloud {
  readonly connexion: ConnexionNextcloud
  readonly copies: CopiesHorsLigne
  readonly envois: Envois
  private readonly d: DependancesService
  private readonly registre = new Registre()
  private readonly conflits = new Jetons<Conflit>()
  private readonly suppressions = new Jetons<Infos>()
  /** Augmente à chaque déconnexion : ce qui finit après n'est ni affiché ni servi. */
  private generation = 0

  constructor(d: DependancesService) {
    this.d = d
    this.connexion = new ConnexionNextcloud({
      fichier: join(d.dossier, `nextcloud-connexion${EXT}`),
      recuperer: d.recuperer,
      ouvrirNavigateur: d.ouvrirNavigateur,
      surTailnet: d.surTailnet,
      journal: d.journal,
      ...d.tests?.connexion
    })
    this.copies = new CopiesHorsLigne({
      dossier: join(d.dossier, 'nextcloud-copies'),
      journal: d.journal,
      surChangement: d.surCopies,
      placeLibre: d.placeLibre,
      ...d.tests?.copies
    })
    this.envois = new Envois({ journal: d.journal, surChangement: d.surEnvois, ...d.tests?.envois })
    let compte = this.connexion.compte()
    this.copies.compteChange(compte)
    this.connexion.surChangement((etat) => {
      if (this.connexion.compte() !== compte) {
        compte = this.connexion.compte()
        this.registre.vider()
        this.copies.compteChange(compte)
      }
      d.surEtat(etat)
    })
  }

  /** Transforme toute erreur en réponse lisible. */
  private async essayer<T>(quoi: string, f: () => Promise<T>): Promise<Reponse<T>> {
    try {
      return { ok: true, valeur: await f() }
    } catch (e) {
      const erreur = versErreur(e)
      if (erreur.code !== 'annule') this.d.journal.warn(`Nextcloud : ${quoi} impossible (${erreur.message}${erreur.code === 'inconnue' ? `, ${e instanceof Error ? e.name : 'erreur'}` : ''})`)
      return { ok: false, erreur: erreur.affichee() }
    }
  }

  // ---------- Connexion ----------

  async connecter(adresse: unknown): Promise<ResultatConnexion> {
    const r = await this.essayer('connexion', () => this.connexion.connecter(adresse))
    return r.ok ? { ok: true, etat: this.connexion.etat() } : { ok: false, etat: this.connexion.etat(), erreur: r.erreur }
  }

  /** Révoque l'accès, puis efface identifiants ET copies de ce PC, même si le serveur ne répond pas. */
  async deconnecter(): Promise<ResultatConnexion> {
    this.generation++
    this.conflits.vider()
    this.suppressions.vider()
    await this.envois.toutArreter()
    const revoque = await this.connexion.deconnecter()
    this.registre.vider()
    const efface = await this.essayer('effacement des copies', () => this.copies.toutEffacer())
    const etat = this.connexion.etat()
    if (!efface.ok) {
      return { ok: false, etat, erreur: { code: 'disque', titre: 'Déconnecté, mais des copies restent sur ce PC', detail: 'Elles sont chiffrées. Ferme Cartable, relance-le, puis réessaie.' } }
    }
    if (revoque) return { ok: true, etat }
    return {
      ok: true,
      etat,
      erreur: {
        code: 'injoignable',
        titre: 'Déconnecté de ce PC, mais l’accès n’a pas pu être révoqué',
        detail: 'Ton Nextcloud n’a pas répondu. Révoque « Cartable » toi-même : Nextcloud → Paramètres → Sécurité → Appareils et sessions.'
      }
    }
  }

  // ---------- Parcourir ----------

  private trouver(id: unknown): Infos {
    const infos = this.registre.trouver(id)
    if (!infos) throw new ErreurNextcloud('introuvable', { titre: 'Élément inconnu', detail: 'Actualise la liste, puis réessaie.' })
    return infos
  }

  private cheminDossier(id: unknown): string[] {
    if (id === null) return []
    const infos = this.trouver(id)
    if (!infos.dossier) throw new ErreurNextcloud('introuvable')
    return infos.chemin
  }

  lister(id: unknown): Promise<Reponse<ListeCloud>> {
    return this.essayer('liste', async () => {
      const generation = this.generation
      const { dossier, enfants } = await this.connexion.client().lister(this.cheminDossier(id))
      if (generation !== this.generation) throw new ErreurNextcloud('non_connecte')
      const permis = (i: Infos, lettres: RegExp): boolean => i.permissions === null || lettres.test(i.permissions)
      const elements = enfants.map((i): ElementCloud => {
        const type = typeFichier(i)
        return {
          id: this.registre.noter(i), nom: i.nom, dossier: i.dossier, type, taille: i.taille, modifie: i.modifie, pdf: type === 'pdf',
          droits: { modifier: permis(i, /[NV]/), supprimer: permis(i, /D/) },
          dansCartable: this.copies.contient(i.chemin)
        }
      })
      return { elements, ecriture: permis(dossier, /[CK]/) }
    })
  }

  ouvrirDansNavigateur(id: unknown): void {
    const infos = this.registre.trouver(id)
    if (infos) this.ouvrirPage(infos.fileId)
  }

  ouvrirCopieDansNavigateur(id: unknown): void {
    const fileId = this.copies.fileId(id)
    if (fileId) this.ouvrirPage(fileId)
  }

  private ouvrirPage(fileId: string | null): void {
    try {
      void this.d.ouvrirNavigateur(this.connexion.client(true).urlNavigateur(fileId)).catch(() => undefined)
    } catch {
      /* déconnecté entre-temps */
    }
  }

  // ---------- Ouvrir et enregistrer (Nextcloud ou copie) ----------

  private distant(id: unknown): { nom: string; taille: number | null; fileId: string | null; pdf: boolean; flux: () => AsyncIterable<Uint8Array> } {
    const i = this.trouver(id)
    if (i.dossier) throw new ErreurNextcloud('introuvable')
    const client = this.connexion.client()
    return { nom: i.nom, taille: i.taille, fileId: i.fileId, pdf: typeFichier(i) === 'pdf', flux: () => client.telecharger(i.chemin) }
  }

  private copie(id: unknown): ReturnType<ServiceNextcloud['distant']> {
    const c = this.copies.lire(id)
    return { ...c, pdf: typeFichier({ ...c, dossier: false }) === 'pdf' }
  }

  ouvrir(id: unknown): Promise<Reponse<null>> {
    return this.essayer('ouverture', () => this.ouvrirPdf(this.distant(id)))
  }

  ouvrirCopie(id: unknown): Promise<Reponse<null>> {
    return this.essayer('ouverture de la copie', async () => this.ouvrirPdf(this.copie(id)))
  }

  private async ouvrirPdf(f: ReturnType<ServiceNextcloud['distant']>): Promise<null> {
    if (!f.pdf) throw new ErreurNextcloud('interdit', { titre: 'Ce fichier ne s’ouvre pas dans Cartable', detail: 'Utilise « Enregistrer sous… » ou « Ouvrir dans le Nextcloud ».' })
    const tropGros = new ErreurNextcloud('trop_gros', { titre: 'PDF trop gros pour le lecteur', detail: `Plus de ${TAILLE_MAX_PDF / 1024 ** 2} Mo : utilise « Enregistrer sous… ».` })
    if ((f.taille ?? 0) > TAILLE_MAX_PDF) throw tropGros
    const generation = this.generation
    const ticket = this.d.lecteur.annoncer()
    let octets: Buffer
    try {
      const morceaux: Uint8Array[] = []
      let total = 0
      for await (const m of f.flux()) {
        total += m.byteLength
        if (total > TAILLE_MAX_PDF) throw tropGros
        morceaux.push(m)
      }
      if (generation !== this.generation) throw new ErreurNextcloud('non_connecte')
      octets = Buffer.concat(morceaux, total)
    } catch (e) {
      this.d.lecteur.echec(e, ticket)
      throw e
    }
    try {
      await this.d.lecteur.ouvrir(octets, { nom: f.nom, cle: f.fileId ? `nextcloud:${f.fileId}` : undefined, ticket })
    } catch (e) {
      // Remplacée par une ouverture plus récente, ou message déjà affiché par le lecteur.
      this.d.journal.warn(`Nextcloud : PDF non affiché (${e instanceof Error ? e.name : 'erreur'})`)
    }
    return null
  }

  enregistrer(id: unknown): Promise<Reponse<boolean>> {
    return this.essayer('enregistrement', async () => this.enregistrerSous(this.distant(id)))
  }

  enregistrerCopie(id: unknown): Promise<Reponse<boolean>> {
    return this.essayer('enregistrement de la copie', async () => this.enregistrerSous(this.copie(id)))
  }

  /** Écrit à côté puis renomme : un téléchargement coupé ne laisse jamais un fichier à moitié écrit sous le bon nom. */
  private async enregistrerSous(f: ReturnType<ServiceNextcloud['distant']>): Promise<boolean> {
    const chemin = await this.d.demanderDestination(f.nom)
    if (!chemin) return false
    const provisoire = `${chemin}.cartable-partiel`
    let recu = 0
    const compter = async function* (): AsyncGenerator<Uint8Array> {
      for await (const m of f.flux()) {
        recu += m.byteLength
        yield m
      }
    }
    try {
      // `wx` : ne remplace jamais un fichier du PC qui porterait déjà ce nom provisoire.
      await pipeline(compter(), createWriteStream(provisoire, { flags: 'wx' }))
      if (f.taille !== null && recu !== f.taille) throw new ErreurNextcloud('modifie', { titre: 'Le fichier a changé pendant le téléchargement' })
      await rename(provisoire, chemin)
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') await rm(provisoire, { force: true }).catch(() => undefined)
      throw e
    }
    return true
  }

  // ---------- Gérer (chaque action vient d'un clic) ----------

  creerDossier(parent: unknown, saisie: unknown): Promise<Reponse<null>> {
    return this.essayer('création du dossier', async () => {
      await this.connexion.client().creerDossier([...this.cheminDossier(parent), validerNom(saisie)])
      return null
    })
  }

  renommer(id: unknown, saisie: unknown): Promise<Reponse<ResultatDeplacement>> {
    return this.essayer('renommage', async () => {
      const vu = this.trouver(id)
      return this.deplacerVers(vu, [...vu.chemin.slice(0, -1), validerNom(saisie)])
    })
  }

  deplacer(id: unknown, versDossier: unknown): Promise<Reponse<ResultatDeplacement>> {
    return this.essayer('déplacement', async () => {
      const vu = this.trouver(id)
      return this.deplacerVers(vu, [...this.cheminDossier(versDossier), vu.nom])
    })
  }

  private async deplacerVers(vu: Infos, vers: string[]): Promise<ResultatDeplacement> {
    if (memeChemin(vu.chemin, vers)) return { type: 'fait' }
    const client = this.connexion.client()
    const existant = await client.infosOuNull(vers)
    if (existant) return this.poserConflit(client, vu, vers, existant)
    try {
      await client.deplacer(vu, vers, { type: 'nouveau' })
    } catch (e) {
      // Nom pris juste entre les deux : le serveur a refusé, la question est posée.
      const apparu = e instanceof ErreurNextcloud && e.code === 'conflit' ? await client.infosOuNull(vers) : null
      if (!apparu) throw e
      return this.poserConflit(client, vu, vers, apparu)
    }
    return this.apresDeplacement(vu, vers)
  }

  private async poserConflit(client: ClientNextcloud, vu: Infos, vers: string[], existant: Infos): Promise<ResultatDeplacement> {
    const nom = vers[vers.length - 1]
    const { enfants } = await client.lister(vers.slice(0, -1))
    const libre = nomLibre(nom, enfants.map((i) => i.nom), vu.dossier)
    const jeton = this.conflits.creer({ vu, vers, existant, nomLibre: libre })
    return {
      type: 'conflit',
      conflit: {
        jeton, nom, dossier: vu.dossier,
        remplacable: !vu.dossier && !existant.dossier && existant.etag !== null,
        existant: { dossier: existant.dossier, taille: existant.taille, modifie: existant.modifie },
        nomLibre: libre
      }
    }
  }

  resoudreConflit(jeton: unknown, choix: unknown): Promise<Reponse<ResultatDeplacement>> {
    return this.essayer('résolution du conflit', async () => {
      const c = this.conflits.prendre(jeton)
      if (!c) throw new ErreurNextcloud('jeton')
      if (choix === 'garder') return this.deplacerVers(c.vu, [...c.vers.slice(0, -1), c.nomLibre])
      if (choix !== 'remplacer' || c.vu.dossier || c.existant.dossier || !c.existant.etag) throw new ErreurNextcloud('interdit')
      await this.connexion.client().deplacer(c.vu, c.vers, { type: 'remplacer', etag: c.existant.etag })
      return this.apresDeplacement(c.vu, c.vers)
    })
  }

  private async apresDeplacement(vu: Infos, vers: string[]): Promise<ResultatDeplacement> {
    this.registre.oublier(vu.chemin)
    this.registre.oublier(vers)
    await this.copies.suivreDeplacement(vu.chemin, vers).catch((e: unknown) => this.d.journal.warn(`Nextcloud : copies non suivies (${versErreur(e).message})`))
    return { type: 'fait' }
  }

  /** Première étape d'une suppression : rien n'est supprimé. Le jeton est lié au chemin et à la version affichée à Louis. */
  demanderSuppression(id: unknown): Promise<Reponse<DemandeSuppression>> {
    return this.essayer('préparation de la suppression', async () => {
      const vu = this.trouver(id)
      const client = this.connexion.client()
      const actuel = await client.exigerInchange(vu)
      const corbeille = await client.capacites().then(
        (c) => c.corbeille,
        () => false
      )
      return { jeton: this.suppressions.creer(vu), nom: vu.nom, dossier: vu.dossier, taille: actuel.taille, corbeille }
    })
  }

  supprimer(jeton: unknown): Promise<Reponse<null>> {
    return this.essayer('suppression', async () => {
      const vu = this.suppressions.prendre(jeton)
      if (!vu) throw new ErreurNextcloud('jeton')
      await this.connexion.client().supprimer(vu)
      this.registre.oublier(vu.chemin)
      this.d.journal.info(`Nextcloud : un ${vu.dossier ? 'dossier' : 'fichier'} supprimé à la demande de Louis`)
      return null
    })
  }

  // ---------- Envois ----------

  /** `choisir` renvoie les chemins du PC (boîte de dialogue, dépôt) ; vide : rien à faire. */
  envoyer(dossier: unknown, choisir: () => Promise<string[]>): Promise<Reponse<boolean>> {
    return this.essayer('envoi', async () => {
      const vers = this.cheminDossier(dossier)
      this.connexion.client() // connecté ?
      const sources = await choisir()
      if (sources.length === 0) return false
      this.envois.lancer(() => this.connexion.client(), vers, sources)
      return true
    })
  }

  // ---------- Copies hors ligne ----------

  /** Lecture seule, à l'ouverture de la section Cloud et sur « Actualiser ». */
  async verifierCopies(): Promise<void> {
    if (compteEnregistre(this.connexion.etat().phase)) await this.copies.verifier(() => this.connexion.client())
  }

  ajouterCopie(id: unknown, jeton?: unknown): Promise<Reponse<ResultatTelechargement>> {
    return this.essayer('ajout', async () => this.copies.ajouter(this.connexion.client(), this.trouver(id), jeton))
  }

  mettreAJourCopie(id: unknown, jeton?: unknown): Promise<Reponse<ResultatTelechargement>> {
    return this.essayer('mise à jour', async () => {
      if (id !== null && typeof id !== 'string') throw new ErreurNextcloud('introuvable')
      return this.copies.mettreAJour(this.connexion.client(), id, jeton)
    })
  }

  retirerCopie(id: unknown): Promise<Reponse<null>> {
    return this.essayer('retrait', async () => {
      await this.copies.retirer(id)
      return null
    })
  }

  recommencerCopies(): Promise<Reponse<null>> {
    return this.essayer('remise à zéro des copies', async () => {
      await this.copies.recommencer()
      return null
    })
  }
}
