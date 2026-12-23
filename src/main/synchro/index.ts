import { app } from 'electron'
import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import log from '../journal'
import { fenetresCachees } from '../mode'
import { sourceEcoleDirecte } from '../ecoledirecte'
import { nextcloudPourSynchro } from '../nextcloud'
import type { ClientNextcloud } from '../nextcloud/client'
import { choixDevoirs } from '../cours/choix'
import { sourceServeur } from '../serveur'
import { sourceWolfram } from '../wolfram'
import { brouiller, debrouiller, decider, noterAppliques, noterLocaux, type Distant, type Local } from './fusion'
import { comparer, lireNomFichier, nomFichier, type Collection } from './elements'
import { ecrireSurlignagesRecus, listerSurlignages } from '../google/pdf'
import { sourceConversations } from '../claude'

const DOSSIER_ELEMENTS = [...['.cartable-synchro'], 'elements']

function collections(): Collection[] {
  const liste: Collection[] = [{ nom: 'surlignages', lister: () => listerSurlignages(), appliquer: (_id, contenu, maj) => ecrireSurlignagesRecus(contenu, maj) }]
  const conv = sourceConversations()
  if (conv) liste.push({ nom: 'conversations', lister: () => conv.lister(), appliquer: (id, contenu, maj) => conv.appliquer(id, contenu, maj) })
  return liste
}

/**
 * Surlignages et conversations : un fichier brouillé par élément, daté comme l'élément (voir elements.ts). On ne lit
 * que ce qui est plus récent là-bas, on n'envoie que ce qui est plus récent ici.
 */
/** Empreinte des dates locales : change dès qu'un surlignage ou une conversation est ajouté, modifié ou supprimé. */
async function signatureElements(): Promise<string> {
  const parts: string[] = []
  for (const c of collections()) for (const e of await c.lister()) parts.push(`${c.nom}-${e.id}:${e.maj}`)
  return parts.sort().join(' ')
}
let signatureSynchro = ''

async function synchroniserElements(client: ClientNextcloud): Promise<void> {
  const compte = client.compte
  let distants: { nom: string; collection: string; id: string; maj: number }[] = []
  const dossier = await client.infosOuNull(DOSSIER_ELEMENTS)
  if (dossier) {
    const { enfants } = await client.lister(DOSSIER_ELEMENTS)
    distants = enfants.flatMap((i) => {
      const n = lireNomFichier(i.nom)
      const maj = i.modifie ? Date.parse(i.modifie) : NaN
      return n && Number.isFinite(maj) ? [{ nom: i.nom, ...n, maj }] : []
    })
  }
  let dossierPret = Boolean(dossier)
  for (const col of collections()) {
    const locaux = await col.lister()
    const d = comparer(locaux, distants.filter((x) => x.collection === col.nom))
    for (const id of d.recevoir) {
      try {
        const morceaux: Uint8Array[] = []
        for await (const m of client.telecharger([...DOSSIER_ELEMENTS, nomFichier(col.nom, id)])) morceaux.push(m)
        const o = debrouiller(new Uint8Array(Buffer.concat(morceaux)), compte)?.element
        if (o) await col.appliquer(id, o.valeur ?? null, o.maj)
      } catch {
        /* élément illisible : nouvel essai au prochain cycle */
      }
    }
    for (const id of d.envoyer) {
      const e = locaux.find((x) => x.id === id)
      if (!e) continue
      if (!dossierPret) {
        if (!(await client.infosOuNull(DOSSIER))) await client.creerDossier(DOSSIER)
        await client.creerDossier(DOSSIER_ELEMENTS)
        dossierPret = true
      }
      const existant = distants.find((x) => x.collection === col.nom && x.id === id)
      const info = existant ? await client.infosOuNull([...DOSSIER_ELEMENTS, existant.nom]) : null
      await client.envoyer(
        [...DOSSIER_ELEMENTS, nomFichier(col.nom, id)],
        brouiller({ element: { valeur: e.contenu, maj: e.maj } }, compte),
        info?.etag ? { type: 'remplacer', etag: info.etag } : { type: 'nouveau' },
        Math.floor(e.maj / 1000)
      )
    }
    if (d.recevoir.length || d.envoyer.length) log.info(`Synchro : ${col.nom} (${d.recevoir.length} reçus, ${d.envoyer.length} envoyés)`)
  }
}

/**
 * Synchronisation des connecteurs entre les PC de Louis (0.6.5) par son Nextcloud : clé Wolfram, identifiants
 * École Directe (avec l'appareil et les clés de double authentification, pour ne pas reposer la question), adresse et
 * jeton du serveur. Nextcloud lui-même reste à connecter sur chaque PC (c'est lui qui transporte le reste).
 * Fichier : `/.cartable-synchro/connecteurs.bin` (brouillé, voir fusion.ts). Rien dans le dépôt ni sur GitHub.
 * Rythme : au démarrage, à la connexion de Nextcloud, toutes les 5 minutes, et dans la minute qui suit un changement
 * fait sur ce PC (vérification locale, sans réseau, chaque minute).
 */

const DOSSIER = ['.cartable-synchro']
const FICHIER = [...DOSSIER, 'connecteurs.bin']
const CYCLE_MS = 5 * 60_000
const VERIF_LOCALE_MS = 60_000

interface Source {
  lire(): unknown
  appliquer(v: unknown): void | Promise<void>
}

function sources(): Record<string, Source> {
  const s: Record<string, Source> = {
    serveur: sourceServeur(),
    // Devoirs choisis comme « à rendre » : liste vide = rien de choisi (null), pour que l'autre PC la remplisse.
    devoirs: { lire: () => (choixDevoirs.lire().length ? choixDevoirs.lire() : null), appliquer: (v) => void choixDevoirs.remplacer(v) }
  }
  const w = sourceWolfram()
  if (w) s.wolfram = w
  const ed = sourceEcoleDirecte()
  if (ed) s.ecoledirecte = ed
  return s
}

const fichierLocal = (): string => join(app.getPath('userData'), 'synchro-connecteurs.json')

function lireLocal(): Local {
  try {
    const o = JSON.parse(readFileSync(fichierLocal(), 'utf8')) as Local
    return o && typeof o === 'object' ? o : {}
  } catch {
    return {}
  }
}

function ecrireLocal(l: Local): void {
  const f = fichierLocal()
  writeFileSync(`${f}.tmp`, JSON.stringify(l), 'utf8')
  renameSync(`${f}.tmp`, f)
}

async function lireTout(client: ClientNextcloud): Promise<Uint8Array> {
  const morceaux: Uint8Array[] = []
  for await (const m of client.telecharger(FICHIER)) morceaux.push(m)
  return new Uint8Array(Buffer.concat(morceaux))
}

let enCours = false
let derniereErreur = ''

async function cycle(): Promise<void> {
  if (enCours) return
  const nc = nextcloudPourSynchro()
  if (!nc || !nc.compte()) {
    if (derniereErreur !== 'sans-nextcloud') log.info('Synchro des connecteurs : Nextcloud non connecté sur ce PC, rien à faire')
    derniereErreur = 'sans-nextcloud'
    return
  }
  enCours = true
  try {
    const client = nc.client().fond()
    const compte = client.compte
    const src = sources()
    const valeurs = (): Record<string, unknown> => Object.fromEntries(Object.entries(src).map(([n, s]) => [n, s.lire() ?? null]))

    let local = noterLocaux(lireLocal(), valeurs(), Date.now())
    const infos = await client.infosOuNull(FICHIER)
    let distant: Distant = {}
    if (infos) distant = debrouiller(await lireTout(client), compte) ?? {}

    const d = decider(local, valeurs(), distant)
    const noms = Object.keys(d.appliquer)
    for (const nom of noms) {
      try {
        await src[nom].appliquer(d.appliquer[nom])
        log.info(`Synchro : ${nom} reçu de l’autre PC`)
      } catch {
        log.warn(`Synchro : ${nom} reçu mais non appliqué`)
      }
    }
    if (noms.length > 0) local = noterAppliques(local, distant, valeurs(), noms)
    ecrireLocal(local)

    if (d.envoyer) {
      if (!(await client.infosOuNull(DOSSIER))) await client.creerDossier(DOSSIER)
      const octets = brouiller(d.envoyer, compte)
      // Version vue au début : si l'autre PC a écrit entre-temps, refus (412) et nouvel essai au prochain cycle.
      await client.envoyer(FICHIER, octets, infos?.etag ? { type: 'remplacer', etag: infos.etag } : { type: 'nouveau' }, Math.floor(Date.now() / 1000))
      log.info(`Synchro : envoyé (${Object.keys(d.envoyer).join(', ')})`)
    }
    const avant = await signatureElements()
    await synchroniserElements(client)
    signatureSynchro = avant
    derniereErreur = ''
  } catch (e) {
    const texte = e instanceof Error ? `${e.name}: ${(e as { code?: string }).code ?? ''}` : 'inconnue'
    // Une seule ligne par sorte d'erreur : pas de journal rempli quand Nextcloud est injoignable.
    if (texte !== derniereErreur) log.warn(`Synchro : échec (${texte}), nouvel essai plus tard`)
    derniereErreur = texte
  } finally {
    enCours = false
  }
}

let demarre = false

export function demarrerSynchro(): void {
  if (demarre) return
  demarre = true
  setTimeout(() => void cycle(), fenetresCachees() ? 1_000 : 8_000)
  setInterval(() => void cycle(), CYCLE_MS)
  // Changement fait sur ce PC : vérifié localement chaque minute, envoyé sans attendre le cycle.
  setInterval(() => {
    const l = lireLocal()
    const src = sources()
    const valeurs = Object.fromEntries(Object.entries(src).map(([n, s]) => [n, s.lire() ?? null]))
    const n = noterLocaux(l, valeurs, Date.now())
    if (Object.keys(n).some((k) => n[k].empreinte !== l[k]?.empreinte)) void cycle()
    else void signatureElements().then((s) => (s !== signatureSynchro ? cycle() : undefined)).catch(() => undefined)
  }, VERIF_LOCALE_MS)
  nextcloudPourSynchro()?.surChangement((etat) => {
    if (etat.phase === 'connecte') void cycle()
  })
}
