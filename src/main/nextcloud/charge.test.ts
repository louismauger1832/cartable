import { mkdtempSync, writeFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { arreterBanc, banc, code, demarrerBanc, valeur } from './banc'

/** Serveur de Louis : 8 processus PHP au plus. Cartable n'en occupe jamais plus de 3, même quand tout se passe en même temps. */
beforeEach(() => demarrerBanc(mkdtempSync(join(tmpdir(), 'cartable-charge-'))))
afterEach(arreterBanc)

it('navigation + vérification + téléchargement + envoi par morceaux + PDF : 3 requêtes à la fois au plus', async () => {
  const { faux } = banc
  for (let i = 0; i < 6; i++) faux.poser(`Cours/${i}.txt`, `v1 ${i}`)
  for (let i = 0; i < 4; i++) faux.poser(`Autre/D${i}/x.txt`, 'x')
  faux.poser('a.pdf', '%PDF-1.4 a')
  await banc.connecter()
  const s = banc.s
  valeur(await s.ajouterCopie((await banc.element('Cours')).id))
  await s.copies.attendre()
  for (let i = 0; i < 6; i++) faux.poser(`Cours/${i}.txt`, `v2 ${i}`)
  const ids = Object.fromEntries(valeur(await s.lister(null)).elements.map((e) => [e.nom, e.id]))
  const autre = valeur(await s.lister(ids.Autre)).elements.map((e) => e.id)

  faux.latenceMs = 40
  faux.maxSimultanees = faux.enCours
  const gros = join(banc.dossier, 'gros.bin')
  writeFileSync(gros, randomBytes(4000))
  await Promise.all([
    s.envoyer(null, async () => [gros]),
    s.mettreAJourCopie(null),
    s.verifierCopies(),
    s.ouvrir(ids['a.pdf']),
    ...autre.map((id) => s.lister(id)),
    s.lister(null),
    s.lister(ids.Cours)
  ])
  await s.envois.attendre()
  await s.copies.attendre()
  expect(faux.maxSimultanees).toBeGreaterThan(1)
  expect(faux.maxSimultanees).toBeLessThanOrEqual(3)
  // Tout a fini, une seule fois chacun.
  expect(s.envois.liste()[0].phase).toBe('termine')
  expect(faux.requetes.filter((r) => r.methode === 'MOVE')).toHaveLength(1)
  expect(code(await s.lister(null))).toBe('ok')
}, 20_000)
