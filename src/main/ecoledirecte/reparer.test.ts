import { describe, expect, it } from 'vitest'
import { Client } from '@blockshub/blocksdirecte'
import { reparerModules } from './client'

const compte = { id: 1, typeCompte: 'E', modules: [{ code: 'NOTES' }, { code: 'EDT' }] }

function client(): Client {
  const c = new Client({ username: 'x', password: 'y' } as never)
  const cr = (c as unknown as { credentials: Record<string, unknown> }).credentials
  cr.accounts = [compte]
  cr.selectedAccounts = 0
  cr.token = 'jeton'
  return c
}

describe('correctif de @blockshub/blocksdirecte', () => {
  it('sans correctif, la bibliothèque boucle (RangeError) : le correctif reste nécessaire', () => {
    const m = (client() as unknown as { marks: { getSelectedAccount(): unknown } }).marks
    expect(() => m.getSelectedAccount()).toThrow(RangeError)
  })
  it('avec correctif : le compte est rendu pour une rubrique ouverte', () => {
    const c = reparerModules(client()) as unknown as Record<string, { getSelectedAccount(): unknown }>
    expect(c.marks.getSelectedAccount()).toBe(compte)
    expect(c.timetable.getSelectedAccount()).toBe(compte)
  })
  it('avec correctif : rubrique fermée → UnsupportedModule (CAR-620), pas de boucle', () => {
    const c = reparerModules(client()) as unknown as Record<string, { getSelectedAccount(): unknown }>
    expect(() => c.schoollife.getSelectedAccount()).toThrow(expect.objectContaining({ name: 'UnsupportedModule' }))
  })
})
