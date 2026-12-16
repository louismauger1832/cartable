import { mkdirSync, mkdtempSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { ChoixConflit, EtatEnvoi } from '../../shared/nextcloud'
import { arreterBanc, banc, code, demarrerBanc, valeur } from './banc'

/** Envois du PC vers un faux Nextcloud (seuil des morceaux abaissé à 1 000 octets, morceaux de 400). */
let pc: string
beforeEach(async () => {
  await demarrerBanc(mkdtempSync(join(tmpdir(), 'cartable-envois-')))
  pc = join(banc.dossier, 'pc')
  mkdirSync(join(pc, 'Projet', 'sous', 'vide'), { recursive: true })
  writeFileSync(join(pc, 'a.txt'), 'local A')
  writeFileSync(join(pc, 'Projet', 'été.txt'), 'E')
  writeFileSync(join(pc, 'Projet', 'sous', 'b.txt'), '')
  await banc.connecter()
})
afterEach(arreterBanc)

const envoyer = async (...noms: string[]): Promise<void> => {
  expect(valeur(await banc.s.envoyer(null, async () => noms.map((n) => join(pc, n))))).toBe(true)
}
const fin = (): Promise<void> => banc.s.envois.attendre()
const dernier = (): EtatEnvoi => banc.s.envois.liste().at(-1) as EtatEnvoi
const repondre = async (choix: ChoixConflit, pourTous = false): Promise<void> => {
  await vi.waitFor(() => expect(dernier().question).not.toBeNull())
  banc.s.envois.repondre(dernier().id, dernier().question?.id, choix, pourTous)
}

it('fichiers et dossiers, sans jamais pouvoir écraser', async () => {
  const { faux } = banc
  const date = new Date('2026-03-04T05:06:07Z')
  utimesSync(join(pc, 'a.txt'), date, date)
  await envoyer('a.txt', 'Projet')
  await fin()
  expect(dernier()).toMatchObject({ phase: 'termine', fichiers: { faits: 3, total: 3, ignores: 0 }, octets: { faits: 8, total: 8 } })
  expect(faux.arbre()).toEqual(['Projet/', 'Projet/sous/', 'Projet/sous/b.txt', 'Projet/sous/vide/', 'Projet/été.txt', 'a.txt'])
  expect(faux.contenu('a.txt')).toBe('local A')
  for (const r of faux.requetes.filter((x) => x.methode === 'PUT')) expect(r.entetes['if-none-match']).toBe('*')
  expect(faux.requetes.find((r) => r.chemin.endsWith('/a.txt'))?.entetes['x-oc-mtime']).toBe(String(date.getTime() / 1000))
  // Aucun chemin du PC ne revient au rendu.
  expect(JSON.stringify(dernier())).not.toContain('cartable-envois-')
})

it('gros fichier par morceaux, réunis à la fin', async () => {
  const { faux } = banc
  const octets = randomBytes(1501)
  writeFileSync(join(pc, 'gros.bin'), octets)
  await envoyer('gros.bin')
  await fin()
  expect(faux.octets('gros.bin')?.equals(octets)).toBe(true)
  expect(faux.requetes.filter((r) => r.methode === 'PUT').map((r) => r.chemin.split('/').at(-1))).toEqual(['00001', '00002', '00003', '00004'])
  expect(faux.requetes.find((r) => r.methode === 'MOVE')?.entetes.overwrite).toBe('F')
  expect(faux.transferts.size).toBe(0)
})

it('nom pris : question posée, garder les deux / remplacer / ignorer', async () => {
  const { faux } = banc
  faux.poser('a.txt', 'distant')
  await envoyer('a.txt')
  await vi.waitFor(() => expect(dernier().phase).toBe('conflit'))
  expect(dernier().question).toMatchObject({ nom: 'a.txt', choix: ['garder', 'remplacer', 'ignorer'], nomLibre: 'a (2).txt' })
  // Sans réponse (ou avec une réponse qui n'est pas pour cette question), rien ne part.
  banc.s.envois.repondre(dernier().id, 'autre', 'remplacer', true)
  banc.s.envois.repondre(dernier().id, dernier().question?.id, 'fusionner', true)
  await new Promise((suite) => setTimeout(suite, 50))
  expect(faux.modifications()).toEqual([])
  await repondre('ignorer')
  await fin()
  expect(dernier()).toMatchObject({ phase: 'termine', fichiers: { faits: 0, ignores: 1 } })
  expect(faux.contenu('a.txt')).toBe('distant')

  await envoyer('a.txt')
  await repondre('garder')
  await fin()
  expect([faux.contenu('a.txt'), faux.contenu('a (2).txt')]).toEqual(['distant', 'local A'])

  await envoyer('a.txt')
  await repondre('remplacer')
  await fin()
  expect(faux.contenu('a.txt')).toBe('local A')
  // Jamais écrasé : l'ancien est mis de côté, le nouveau arrive sur une place libre, puis l'ancien va à la corbeille.
  expect(faux.requetes.filter((r) => r.methode === 'PUT').at(-1)?.entetes['if-none-match']).toBe('*')
  expect(faux.supprimes).toEqual(['a (ancienne version).txt'])
  expect(faux.arbre()).toEqual(['a (2).txt', 'a.txt'])
})

it('question d’envoi : filets du serveur et façon de remplacer transmis au rendu', async () => {
  const { faux } = banc
  faux.corbeille = false
  faux.versions = false
  faux.poser('a.txt', 'distant')
  await envoyer('a.txt')
  await vi.waitFor(() => expect(dernier().question).not.toBeNull())
  expect(dernier().question).toMatchObject({ filets: { corbeille: false, versions: false }, miseDeCote: true })
  await repondre('ignorer')
  await fin()
  // Sans droit de renommer l'ancien : pas de mise de côté, et la question le dit.
  faux.permissionsFichier = 'RGDW'
  await envoyer('a.txt')
  await vi.waitFor(() => expect(dernier().question).not.toBeNull())
  expect(dernier().question).toMatchObject({ miseDeCote: false, choix: ['garder', 'remplacer', 'ignorer'] })
  await repondre('remplacer')
  await fin()
  expect(faux.contenu('a.txt')).toBe('local A')
  expect(faux.requetes.filter((r) => r.methode === 'PUT').at(-1)?.entetes['if-match']).toMatch(/^"/)
})

it.each(['a.txt', 'gros.bin'])('remplacer %s : s’il a changé depuis la question, on redemande', async (nom) => {
  const { faux } = banc
  writeFileSync(join(pc, 'gros.bin'), randomBytes(1200))
  faux.poser(nom, 'vu')
  // Le fichier change sur le serveur juste avant la mise de côté : le serveur la refuse (412).
  faux.pannes.push({ methode: 'MOVE', faire: () => faux.poser(nom, 'changé ailleurs') })
  await envoyer(nom)
  await repondre('remplacer', true)
  await vi.waitFor(() => expect(faux.contenu(nom)).toBe('changé ailleurs'))
  // Même avec « pour les suivants », la nouvelle version n'est pas remplacée sans question.
  await repondre('garder')
  await fin()
  expect(dernier().phase).toBe('termine')
  expect(faux.contenu(nom)).toBe('changé ailleurs')
  expect(faux.arbre()).toEqual([nom === 'a.txt' ? 'a (2).txt' : 'gros (2).bin', nom])
  expect(faux.transferts.size).toBe(0)
})

it('gros fichier remplacé : morceaux d’abord, puis mise de côté, réunion sur une place libre, ancien à la corbeille', async () => {
  const { faux } = banc
  const octets = randomBytes(1200)
  writeFileSync(join(pc, 'gros.bin'), octets)
  faux.poser('gros.bin', 'vu')
  await envoyer('gros.bin')
  await repondre('remplacer')
  await fin()
  expect(faux.octets('gros.bin')?.equals(octets)).toBe(true)
  expect(faux.modifications().map((m) => m.split(' ')[0])).toEqual(['MKCOL', 'PUT', 'PUT', 'PUT', 'MOVE', 'MOVE', 'DELETE'])
  for (const r of faux.requetes.filter((x) => x.methode === 'MOVE')) expect(r.entetes.overwrite).toBe('F')
  expect(faux.supprimes).toEqual(['gros (ancienne version).bin'])
})

it('dossier existant : fusionner, et « pareil pour les suivants » seulement pour cet envoi', async () => {
  const { faux } = banc
  faux.poser('Projet/été.txt', 'distant')
  faux.poser('Projet/sous/b.txt', 'distant b')
  faux.poser('Projet/autre.txt', 'à garder')
  await envoyer('Projet')
  await repondre('fusionner', true)
  await vi.waitFor(() => expect(dernier().question?.dossier).toBe(false))
  await repondre('garder', true)
  await fin()
  expect(faux.arbre()).toEqual([
    'Projet/', 'Projet/autre.txt', 'Projet/sous/', 'Projet/sous/b (2).txt', 'Projet/sous/b.txt', 'Projet/sous/vide/', 'Projet/été (2).txt', 'Projet/été.txt'
  ])
  expect(faux.contenu('Projet/été.txt')).toBe('distant')
  // Nouvel envoi : la question revient.
  await envoyer('Projet')
  await repondre('ignorer')
  await fin()
  expect(dernier()).toMatchObject({ phase: 'termine', fichiers: { faits: 0, ignores: 2 } })
})

it('coupure en plein envoi : échec affiché, « Réessayer » repart proprement', async () => {
  const { faux } = banc
  const octets = randomBytes(1500)
  writeFileSync(join(pc, 'gros.bin'), octets)
  faux.pannes.push({ methode: 'PUT', apres: 2, couper: 'avant' })
  await envoyer('gros.bin', 'a.txt')
  await fin()
  expect(dernier()).toMatchObject({ phase: 'echec', erreur: { code: 'injoignable' }, nbEchecs: 2 })
  expect(faux.arbre()).toEqual([])
  expect(faux.transferts.size).toBe(1)
  banc.s.envois.reessayer(dernier().id)
  await fin()
  expect(dernier()).toMatchObject({ phase: 'termine', fichiers: { faits: 2 } })
  expect(faux.octets('gros.bin')?.equals(octets)).toBe(true)
  expect(faux.transferts.size).toBe(0)
})

it('réponse perdue après un envoi réussi : relu sur le serveur, compté comme envoyé', async () => {
  banc.faux.pannes.push({ methode: 'PUT', couper: 'apres' })
  await envoyer('a.txt')
  await fin()
  expect(dernier()).toMatchObject({ phase: 'termine', fichiers: { faits: 1 } })
  expect(banc.faux.modifications()).toHaveLength(1)
})

it('réponse perdue et relecture impossible : « à vérifier », puis « Réessayer » pose la question', async () => {
  const { faux } = banc
  faux.pannes.push({ methode: 'PUT', couper: 'apres', ensuite: () => void faux.pannes.push({ methode: 'PROPFIND', couper: 'avant' }) })
  await envoyer('a.txt')
  await fin()
  expect(dernier()).toMatchObject({ phase: 'echec', incertains: 1 })
  banc.s.envois.reessayer(dernier().id)
  await repondre('ignorer')
  await fin()
  expect(banc.faux.arbre()).toEqual(['a.txt'])
})

it('annuler : le dossier d’envoi temporaire est effacé, rien n’apparaît', async () => {
  const { faux } = banc
  writeFileSync(join(pc, 'gros.bin'), randomBytes(1500))
  faux.pannes.push({ methode: 'PUT', apres: 1, faire: () => banc.s.envois.annuler(dernier().id) })
  await envoyer('gros.bin', 'a.txt')
  await fin()
  expect(dernier()).toMatchObject({ phase: 'annule', nettoyageImpossible: false })
  expect(faux.transferts.size).toBe(0)
  expect(faux.arbre()).toEqual([])
  const effaces = faux.requetes.filter((r) => r.methode === 'DELETE').map((r) => r.chemin)
  expect(effaces).toEqual([expect.stringMatching(/\/uploads\/louis-interne\/cartable-[0-9a-f-]{36}$/)])
})

it('annuler pendant une question', async () => {
  banc.faux.poser('a.txt', 'distant')
  await envoyer('a.txt')
  await vi.waitFor(() => expect(dernier().phase).toBe('conflit'))
  banc.s.envois.annuler(dernier().id)
  await fin()
  expect(dernier().phase).toBe('annule')
  expect(banc.faux.modifications()).toEqual([])
})

it('verrouillé : les autres fichiers passent ; plus de place : tout s’arrête', async () => {
  const { faux } = banc
  faux.pannes.push({ methode: 'PUT', motif: /a\.txt/, statut: 423 })
  await envoyer('a.txt', 'Projet')
  await fin()
  expect(dernier()).toMatchObject({
    phase: 'echec', erreur: null, nbEchecs: 1, fichiers: { faits: 2 }, echecs: [{ nom: 'a.txt', titre: expect.stringContaining('verrouillé') }]
  })
  faux.enlever('Projet')
  faux.requetes.length = 0
  faux.pannes.push({ methode: 'PUT', statut: 507 })
  await envoyer('a.txt', 'Projet')
  await fin()
  expect(dernier()).toMatchObject({ phase: 'echec', erreur: { code: 'plein' } })
  expect(faux.modifications()).toHaveLength(1)
})

it('liens non suivis, chemins relatifs refusés, rien choisi : rien d’envoyé', async () => {
  symlinkSync(join(pc, 'Projet', 'sous'), join(pc, 'lien'), 'junction')
  await envoyer('lien', 'a.txt')
  await fin()
  expect(dernier()).toMatchObject({ phase: 'termine', liensIgnores: 1 })
  expect(banc.faux.arbre()).toEqual(['a.txt'])
  expect(code(await banc.s.envoyer(null, async () => ['a.txt', '../x']))).toBe('disque')
  expect(valeur(await banc.s.envoyer(null, async () => []))).toBe(false)
})
