import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { EvenementClaude } from '../../shared/claude'
import { ServiceClaude, type Processus } from './service'

const L = (o: unknown): string => JSON.stringify(o)

function fauxProcessus() {
  const p = {
    entree: '',
    args: [] as string[],
    tue: false,
    ligne: (_: string): void => undefined,
    fin: (_: number | null): void => undefined,
    proc: null as unknown as Processus
  }
  p.proc = {
    ecrire: (t) => (p.entree = t),
    surLigne: (f) => (p.ligne = f),
    surErreur: () => undefined,
    surFin: (f) => (p.fin = f),
    tuer: () => {
      p.tue = true
      p.fin(1)
    }
  }
  return p
}

const dossiers: string[] = []
afterEach(() => {
  for (const d of dossiers.splice(0)) rmSync(d, { recursive: true, force: true })
})

function service() {
  const d = mkdtempSync(join(tmpdir(), 'cartable-claude-'))
  dossiers.push(d)
  const evenements: EvenementClaude[] = []
  const lances: ReturnType<typeof fauxProcessus>[] = []
  const s = new ServiceClaude({
    dossierDonnees: join(d, 'donnees'),
    dossierTravail: join(d, 'travail'),
    trouver: async () => ({ chemin: 'claude.exe', version: '2.1.0' }),
    lancer: (_c, args) => {
      const p = fauxProcessus()
      p.args = args
      lances.push(p)
      return p.proc
    },
    vignette: () => 'data:image/png;base64,AA==',
    ouvrirTerminal: () => undefined,
    journal: () => undefined,
    surEvenement: (e) => evenements.push(e),
    surEtat: () => undefined
  })
  return { s, evenements, lances, dossier: d }
}

describe('Claude professeur', () => {
  it('réponse en continu, enregistrée, puis reprise de la session au message suivant', async () => {
    const { s, evenements, lances } = service()
    const c = s.nouvelle()
    expect(await s.envoyer(c.id, 'Explique le masque /24', [])).toEqual({ ok: true })
    const p = lances[0]
    expect(p.entree).toContain('Explique le masque /24')
    expect(p.args).toContain('--append-system-prompt')
    expect(p.args.join(' ')).toContain('Read,Glob,Grep,WebSearch,WebFetch')
    expect(p.args).not.toContain('--resume')
    p.ligne(L({ type: 'system', subtype: 'init', session_id: '11111111-1111-1111-1111-111111111111' }))
    p.ligne(L({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Un masque ' } } }))
    p.ligne(L({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: '/24…' } } }))
    p.ligne(L({ type: 'result', subtype: 'success', is_error: false, result: 'Un masque /24…', session_id: '11111111-1111-1111-1111-111111111111' }))
    const conv = s.ouvrir(c.id)!
    expect(conv.titre).toBe('Explique le masque /24')
    expect(conv.messages.map((m) => [m.role, m.texte, m.etat])).toEqual([
      ['eleve', 'Explique le masque /24', 'fini'],
      ['claude', 'Un masque /24…', 'fini']
    ])
    expect(evenements.filter((e) => e.type === 'morceau')).toHaveLength(2)
    expect((await s.etat()).enCours).toBeNull()

    await s.envoyer(c.id, 'Et un /26 ?', [])
    expect(lances[1].args).toContain('--resume')
    expect(lances[1].args).toContain('11111111-1111-1111-1111-111111111111')
  })

  it('arrêt : processus tué, message « arrêté »', async () => {
    const { s, lances } = service()
    const c = s.nouvelle()
    await s.envoyer(c.id, 'Bonjour', [])
    expect((await s.envoyer(c.id, 'Encore', [])).ok).toBe(false)
    s.arreter(c.id)
    expect(lances[0].tue).toBe(true)
    expect(s.ouvrir(c.id)!.messages[1].etat).toBe('arrete')
  })

  it('session expirée : CAR-802 et besoin de connexion', async () => {
    const { s, lances } = service()
    const c = s.nouvelle()
    await s.envoyer(c.id, 'Bonjour', [])
    lances[0].ligne(L({ type: 'result', subtype: 'success', is_error: true, result: 'Failed to authenticate: login reached its time limit' }))
    expect(s.ouvrir(c.id)!.messages[1]).toMatchObject({ etat: 'erreur', erreur: { code: 'CAR-802' } })
    expect(await s.etat()).toMatchObject({ besoinConnexion: true, erreur: { code: 'CAR-802' } })
  })

  it('zone de PDF : nouvelle conversation, image copiée et citée à Claude', async () => {
    const { s, lances } = service()
    const r = await s.expliquerZone(new Uint8Array([137, 80, 78, 71]), { document: 'Cours3_IPv4.pdf', page: 4 })
    expect(r.ok).toBe(true)
    expect(lances[0].entree).toContain('« Cours3_IPv4.pdf », page 4')
    expect(lances[0].entree).toMatch(/pieces[\\/].+\.png/)
    expect(s.lister()[0].titre).toBe('Zone · Cours3_IPv4.pdf p. 4')
  })

  it('pièce refusée (chemin relatif) ; identifiant de conversation invalide', async () => {
    const { s } = service()
    const c = s.nouvelle()
    expect(await s.envoyer(c.id, 'x', [{ type: 'fichier', chemin: 'relatif.pdf' }])).toMatchObject({ ok: false, erreur: { code: 'CAR-806' } })
    expect(await s.envoyer('../../etc', 'x', [])).toMatchObject({ ok: false })
    expect(s.ouvrir('pas-un-id')).toBeNull()
  })
})
