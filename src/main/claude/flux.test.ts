import { describe, expect, it } from 'vitest'
import { classerErreur, lireLigne } from './flux'

const L = (o: unknown): string => JSON.stringify(o)

describe('flux de claude -p', () => {
  it('session, texte, outils, fin', () => {
    expect(lireLigne(L({ type: 'system', subtype: 'init', session_id: 'abc' }))).toEqual({ type: 'session', id: 'abc' })
    expect(lireLigne(L({ type: 'stream_event', event: { type: 'content_block_start', content_block: { type: 'text' } } }))).toEqual({ type: 'bloc' })
    expect(lireLigne(L({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Bon' } } }))).toEqual({ type: 'texte', texte: 'Bon' })
    expect(lireLigne(L({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Read', input: { file_path: 'C:\\Users\\x\\Cours 3.pdf' } }] } }))).toEqual({
      type: 'outil',
      outil: { libelle: 'Lecture d’un fichier', detail: 'Cours 3.pdf' }
    })
    expect(lireLigne(L({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'WebFetch', input: { url: 'https://fr.wikipedia.org/wiki/IPv4' } }] } }))).toMatchObject({
      outil: { detail: 'fr.wikipedia.org' }
    })
    expect(lireLigne(L({ type: 'result', subtype: 'success', is_error: false, result: 'Fini', session_id: 'abc' }))).toEqual({ type: 'fin', texte: 'Fini', session: 'abc' })
  })

  it('erreurs : connexion expirée, limite, autre ; lignes illisibles ignorées', () => {
    const r = lireLigne(L({ type: 'result', subtype: 'success', is_error: true, result: 'Failed to authenticate: this login reached its time limit', session_id: 's' }))
    expect(r).toMatchObject({ type: 'erreur', erreur: { code: 'CAR-802' } })
    expect(classerErreur('Claude usage limit reached').code).toBe('CAR-803')
    expect(classerErreur('boom').code).toBe('CAR-804')
    expect(lireLigne('pas du json')).toBeNull()
    expect(lireLigne(L({ type: 'system', subtype: 'status' }))).toBeNull()
  })
})
