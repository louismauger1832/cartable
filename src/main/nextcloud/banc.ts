/** Banc d'essai du Cloud : service complet relié à un faux Nextcloud (tests seulement, jamais importé par le code livré). */
import { rmSync } from 'node:fs'
import { expect, vi, type Mock } from 'vitest'
import type { ConflitNom, ElementCloud, Reponse, ResultatDeplacement } from '../../shared/nextcloud'
import { FauxNextcloud } from './faux'
import { ServiceNextcloud, type DependancesService } from './service'

/** Lecteur PDF simulé. */
const lecteur: {
  annoncer: Mock<() => number>
  ouvrir: Mock<(octets: Uint8Array, infos: { nom: string; cle?: string; ticket: number }) => Promise<void>>
  echec: Mock<(e: unknown, ticket: number) => void>
} = { annoncer: vi.fn(() => 7), ouvrir: vi.fn(async () => undefined), echec: vi.fn() }

export const banc = {
  faux: null as unknown as FauxNextcloud,
  s: null as unknown as ServiceNextcloud,
  dossier: '',
  /** Pages ouvertes dans le « navigateur ». */
  pages: [] as string[],
  journal: [] as string[],
  /** Réponse de la boîte « Enregistrer sous… ». */
  destination: null as string | null,
  /** Octets libres sur le disque. */
  libre: 1e12,
  lecteur,

  dependances(): DependancesService {
    return {
      dossier: banc.dossier,
      journal: { info: (m) => void banc.journal.push(m), warn: (m) => void banc.journal.push(m) },
      recuperer: (url, init) => fetch(url, init),
      ouvrirNavigateur: async (url) => void banc.pages.push(url),
      surTailnet: () => true,
      placeLibre: async () => banc.libre,
      lecteur,
      demanderDestination: async () => banc.destination,
      surEtat: () => undefined,
      surCopies: () => undefined,
      surEnvois: () => undefined,
      tests: {
        connexion: { adresse: { httpLocalPourTests: true }, intervalleMs: 5, delaiConnexionMs: 2000, silenceMaxMs: 300, attenteRelectureMs: 30 },
        copies: { seuilAvertissement: 5000, limite: 20_000 },
        envois: { seuilMorceaux: 1000, tailleMorceau: 400 }
      }
    }
  },

  async connecter(): Promise<void> {
    expect(await banc.s.connecter(banc.faux.base)).toMatchObject({ ok: true, etat: { phase: 'connecte' } })
    banc.faux.requetes.length = 0
  },

  /** Appli relancée : tout est relu depuis le disque. */
  relancer(): void {
    banc.s = new ServiceNextcloud(banc.dependances())
  },

  /** Élément servi par l'explorateur, atteint dossier par dossier comme le ferait Louis. */
  async element(chemin: string): Promise<ElementCloud> {
    let parent: string | null = null
    let trouve: ElementCloud | undefined
    for (const nom of chemin.split('/')) {
      trouve = valeur(await banc.s.lister(parent)).elements.find((x) => x.nom === nom)
      if (!trouve) throw new Error(`absent : ${nom}`)
      parent = trouve.id
    }
    return trouve as ElementCloud
  }
}

export async function demarrerBanc(dossier: string): Promise<void> {
  vi.clearAllMocks()
  Object.assign(banc, { faux: await FauxNextcloud.demarrer(), dossier, pages: [], journal: [], destination: null, libre: 1e12 })
  banc.relancer()
}

export async function arreterBanc(): Promise<void> {
  await banc.s.envois.toutArreter()
  await banc.s.copies.attendre()
  await banc.faux.arreter()
  rmSync(banc.dossier, { recursive: true, force: true })
}

export function valeur<T>(r: Reponse<T>): T {
  if (!r.ok) throw new Error(`${r.erreur.code} : ${r.erreur.titre}`)
  return r.valeur
}

export function code(r: Reponse<unknown>): string {
  return r.ok ? 'ok' : r.erreur.code
}

export function conflit(r: Reponse<ResultatDeplacement>): ConflitNom {
  const v = valeur(r)
  if (v.type !== 'conflit') throw new Error('pas de conflit')
  return v.conflit
}
