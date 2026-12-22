import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Actualite } from '../../shared/actualites'
import { ouvrir, sceller } from '../chiffrement'
import { chiffreur } from '../chiffrement/moteur'
import { DUREE_MAX_MS, MAX_ACTUALITES, ServiceActualites, lireActualite } from './service'

let dossier: string
let chemin: string
const T0 = Date.parse('2026-12-20T12:00:00Z')

beforeEach(() => {
  dossier = mkdtempSync(join(tmpdir(), 'cartable-actualites-'))
  chemin = join(dossier, 'actualites.chiffre')
})
afterEach(() => {
  vi.restoreAllMocks()
  rmSync(dossier, { recursive: true, force: true })
})

const actu = (id: string, heuresAvant = 1, autre: Partial<Actualite> = {}): Omit<Actualite, 'lue'> => ({
  id,
  type: 'note',
  source: 'ecoledirecte',
  titre: `Nouvelle note en Mathématiques : 15,5/20 (${id})`,
  detail: null,
  date: new Date(T0 - heuresAvant * 3600_000).toISOString(),
  cible: { outil: 'ecole-directe' },
  ...autre
})

const creer = (o: { maintenant?: number; surChangement?: (l: Actualite[]) => void; signaler?: (c: string, m: string) => void } = {}): ServiceActualites =>
  new ServiceActualites({ chemin, maintenant: () => o.maintenant ?? T0, surChangement: o.surChangement, signaler: o.signaler })

describe('service des actualités', () => {
  it('ajoute, trie les plus récentes d’abord, non lues ; un id connu n’est jamais rajouté', () => {
    const changements: Actualite[][] = []
    const s = creer({ surChangement: (l) => changements.push(l) })
    expect(s.ajouter([actu('a', 5), actu('b', 1)])).toBe(2)
    expect(s.lister().map((a) => a.id)).toEqual(['b', 'a'])
    expect(s.lister().every((a) => !a.lue)).toBe(true)
    expect(changements).toHaveLength(1)
    expect(s.ajouter([actu('a', 5), { ...actu('b', 1), lue: true } as unknown as Actualite])).toBe(0)
    expect(changements).toHaveLength(1)
  })

  it('refuse ce qui est mal formé', () => {
    const s = creer()
    expect(s.ajouter([null, { id: 'x' }, { ...actu('y'), type: 'pub' }, { ...actu('z'), date: 'hier' }, { ...actu('w'), cible: { page: 'inconnue' } }])).toBe(0)
    expect(lireActualite({ ...actu('m'), cible: { page: 'agenda', idMail: 'abc"<' } })?.cible).toEqual({ page: 'agenda' })
    expect(lireActualite({ ...actu('m'), source: 'gmail' })).toBeNull()
    expect(lireActualite({ ...actu('m'), type: 'prof_absent' })).toBeNull()
  })

  it('60 au plus et 30 jours au plus', () => {
    const s = creer()
    s.ajouter(Array.from({ length: 70 }, (_, i) => actu(`n${i}`, i)))
    const l = s.lister()
    expect(l).toHaveLength(MAX_ACTUALITES)
    expect(l[0]!.id).toBe('n0')
    s.ajouter([actu('vieille', DUREE_MAX_MS / 3600_000 + 1)])
    expect(s.lister().some((a) => a.id === 'vieille')).toBe(false)
    // Sortie de la liste (coupée à 60) : elle ne revient pas comme nouvelle.
    expect(s.ajouter([actu('n65', 65)])).toBe(0)
  })

  it('marquer lues : celles données, puis toutes', () => {
    const s = creer()
    s.ajouter([actu('a'), actu('b', 2), actu('c', 3)])
    expect(s.marquerLues(['b', 42]).filter((a) => a.lue).map((a) => a.id)).toEqual(['b'])
    expect(s.marquerLues('pas une liste').filter((a) => a.lue)).toHaveLength(1)
    expect(s.marquerLues().every((a) => a.lue)).toBe(true)
  })

  it('fichier chiffré : relu au lancement, rien en clair sur le disque', () => {
    const s = creer()
    s.ajouter([actu('a', 1, { titre: 'Nouvelle note en Mathématiques : 15,5/20', cible: { outil: 'ecole-directe' } })])
    s.marquerLues(['a'])
    expect(readFileSync(chemin).toString('utf-8')).not.toMatch(/Math/)
    const relu = creer()
    expect(relu.lister()).toEqual([expect.objectContaining({ id: 'a', lue: true, titre: 'Nouvelle note en Mathématiques : 15,5/20' })])
    expect(relu.ajouter([actu('a')])).toBe(0)
  })

  it('retirer une source (déconnexion) : ses actualités partent, elles pourront revenir', () => {
    const s = creer()
    s.ajouter([actu('ed'), actu('ed2', 2, { type: 'edt' })])
    s.retirerSource('ecoledirecte')
    expect(s.lister()).toEqual([])
    expect(creer().lister()).toEqual([])
    expect(s.ajouter([actu('ed2', 2, { type: 'edt' })])).toBe(1)
  })

  it('retirer une source oublie aussi les ids déjà sortis de la liste (autre compte)', () => {
    const s = creer()
    s.ajouter(Array.from({ length: 65 }, (_, i) => actu(`n${i}`, i)))
    // n64 est sorti de la liste (coupure à 60) mais reste connu : pas rajouté.
    expect(s.ajouter([actu('n64', 64)])).toBe(0)
    s.retirerSource('ecoledirecte')
    // Après la déconnexion, même relu depuis le fichier, la même note d'un autre compte n'est plus ignorée.
    expect(creer().ajouter([actu('n64', 1)])).toBe(1)
  })

  it('relit l’ancienne forme des ids connus (simples chaînes)', () => {
    const s = creer()
    s.ajouter([actu('a')])
    const brut = JSON.parse(ouvrir(readFileSync(chemin))) as Record<string, unknown>
    writeFileSync(chemin, sceller(JSON.stringify({ ...brut, liste: [], connus: ['a', 'b'] })))
    const relu = creer()
    expect(relu.ajouter([actu('b')])).toBe(0)
    relu.retirerSource('ecoledirecte')
    expect(relu.ajouter([actu('b')])).toBe(1)
  })

  it('fichier illisible : CAR-651, liste vide ; chiffrement indisponible : CAR-650, en mémoire, rien d’écrit', () => {
    writeFileSync(chemin, 'abîmé')
    const codes: string[] = []
    const s = creer({ signaler: (c) => codes.push(c) })
    expect(s.lister()).toEqual([])
    expect(codes).toEqual(['CAR-651'])
    rmSync(chemin)
    vi.spyOn(chiffreur, 'disponible').mockReturnValue(false)
    s.ajouter([actu('a')])
    s.ajouter([actu('b')])
    expect(s.lister()).toHaveLength(2)
    expect(codes).toEqual(['CAR-651', 'CAR-650'])
    expect(existsSync(chemin)).toBe(false)
    expect(existsSync(`${chemin}.tmp`)).toBe(false)
  })
})
