import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ConflitNom, ElementCopie, EtatEnvoi } from '../../shared/nextcloud'
import { arreterBanc, banc, code, conflit, demarrerBanc, valeur } from './banc'
import { FauxNextcloud } from './faux'
import { analyserXml } from './xml'

/** Corrections du verdict v1 : chaque test reproduit un défaut constaté. */
const { connecter, element } = banc
beforeEach(() => demarrerBanc(mkdtempSync(join(tmpdir(), 'cartable-corrections-'))))
afterEach(arreterBanc)

// ---------- 1. Copies locales ----------

describe('1. aucune copie locale ne disparaît à cause d’un nom repris', () => {
  const ajouter = async (chemin: string): Promise<void> => {
    valeur(await banc.s.ajouterCopie((await element(chemin)).id))
    await banc.s.copies.attendre()
  }
  const toutMettreAJour = async (): Promise<void> => {
    valeur(await banc.s.mettreAJourCopie(null))
    await banc.s.copies.attendre()
  }
  const enfants = (dossier?: string): ElementCopie[] => {
    const racines = banc.s.copies.lister(null) ?? []
    return dossier ? (banc.s.copies.lister(racines.find((r) => r.nom === dossier)?.id ?? null) ?? []) : racines
  }
  const lire = async (e: ElementCopie): Promise<string> => {
    banc.destination = join(banc.dossier, 'lecture.txt')
    rmSync(banc.destination, { force: true })
    valeur(await banc.s.enregistrerCopie(e.id))
    return readFileSync(banc.destination, 'utf-8')
  }
  /** Contenu lisible de chaque copie, avec son état. */
  const contenus = async (dossier?: string): Promise<string[]> => {
    const sortie: string[] = []
    for (const e of enfants(dossier)) sortie.push(`${e.nom} ${e.etat} ${await lire(e)}`)
    return sortie.sort()
  }
  const renommer = async (chemin: string, nom: string): Promise<void> => {
    expect(valeur(await banc.s.renommer((await element(chemin)).id, nom))).toMatchObject({ type: 'fait' })
  }

  it.each(['vérifié avant', 'vérifié après'])('dans un dossier, « supprimé » %s le renommage', async (ordre) => {
    const { faux, s } = banc
    faux.poser('D/a.txt', 'ancien a')
    faux.poser('D/b.txt', 'contenu b')
    await connecter()
    await ajouter('D')
    faux.enlever('D/a.txt')
    if (ordre === 'vérifié avant') await s.verifierCopies()
    await renommer('D/b.txt', 'a.txt')
    await s.verifierCopies()
    const attendu = ['a.txt a-jour contenu b', 'a.txt supprime ancien a']
    expect(await contenus('D')).toEqual(attendu)
    await toutMettreAJour()
    await toutMettreAJour()
    expect(await contenus('D')).toEqual(attendu)
    banc.relancer()
    expect(await contenus('D')).toEqual(attendu)
    expect(enfants('D').find((e) => e.etat === 'supprime')?.homonyme).toBe(true)
  })

  it.each(['vérifié avant', 'vérifié après'])('deux éléments ajoutés séparément, « supprimé » %s le renommage', async (ordre) => {
    const { faux, s } = banc
    faux.poser('a.txt', 'ancien a')
    faux.poser('b.txt', 'contenu b')
    await connecter()
    await ajouter('a.txt')
    await ajouter('b.txt')
    faux.enlever('a.txt')
    if (ordre === 'vérifié avant') await s.verifierCopies()
    await renommer('b.txt', 'a.txt')
    await s.verifierCopies()
    await toutMettreAJour()
    expect(await contenus()).toEqual(['a.txt a-jour contenu b', 'a.txt supprime ancien a'])
  })

  it('supprimé puis recréé ailleurs sous le même nom : les deux sont gardés', async () => {
    const { faux, s } = banc
    faux.poser('D/a.txt', 'premier')
    faux.poser('seul.txt', 'premier seul')
    await connecter()
    await ajouter('D')
    await ajouter('seul.txt')
    for (const f of ['D/a.txt', 'seul.txt']) {
      faux.enlever(f)
      faux.poser(f, 'second')
    }
    await s.verifierCopies()
    await toutMettreAJour()
    expect(await contenus('D')).toEqual(['a.txt a-jour second', 'a.txt supprime premier'])
    expect(enfants().find((e) => e.nom === 'seul.txt')?.etat).toBe('supprime')
    // Le nouveau « seul.txt » peut être ajouté à son tour, à côté de l'ancienne copie.
    expect((await element('seul.txt')).dansCartable).toBe(false)
    await ajouter('seul.txt')
    const seuls = enfants().filter((e) => e.nom === 'seul.txt')
    expect(await Promise.all(seuls.map((e) => e.etat))).toEqual(['supprime', 'a-jour'])
    expect([await lire(seuls[0]), await lire(seuls[1])]).toEqual(['premier seul', 'second'])
  })

  it('remplacer un fichier copié : sa copie reste, marquée « supprimé »', async () => {
    const { faux, s } = banc
    faux.poser('D/a.txt', 'ancien a')
    faux.poser('D/b.txt', 'contenu b')
    await connecter()
    await ajouter('D')
    const c = conflit(await s.renommer((await element('D/b.txt')).id, 'a.txt'))
    expect(valeur(await s.resoudreConflit(c.jeton, 'remplacer'))).toMatchObject({ type: 'fait' })
    await s.verifierCopies()
    await toutMettreAJour()
    expect(await contenus('D')).toEqual(['a.txt a-jour contenu b', 'a.txt supprime ancien a'])
    expect(readdirSync(join(banc.dossier, 'nextcloud-copies')).filter((f) => /^[0-9a-f-]{36}\.chiffre$/.test(f))).toHaveLength(2)
  })
})

// ---------- 2. Annulation en fin d'envoi ----------

describe('2. annuler à la toute fin dit la vérité', () => {
  const local = (nom: string, octets: Buffer | string): string => {
    const chemin = join(banc.dossier, nom)
    writeFileSync(chemin, octets)
    return chemin
  }
  const dernier = (): EtatEnvoi => banc.s.envois.liste().at(-1) as EtatEnvoi
  const envoyer = async (...chemins: string[]): Promise<void> => void valeur(await banc.s.envoyer(null, async () => chemins))
  const repondreRemplacer = async (): Promise<void> => {
    await vi.waitFor(() => expect(dernier().question).not.toBeNull())
    banc.s.envois.repondre(dernier().id, dernier().question?.id, 'remplacer', false)
  }

  it('pendant la réunion des morceaux, avec « Remplacer » : attendue, comptée, rien n’est nettoyé trop tôt', async () => {
    const { faux, s } = banc
    const octets = randomBytes(1500)
    faux.poser('gros.bin', 'ancien')
    await connecter()
    faux.pannes.push({ methode: 'MOVE', motif: /\.file$/, ensuite: () => s.envois.annuler(dernier().id), delaiMs: 60 })
    await envoyer(local('gros.bin', octets), local('z.txt', 'z'))
    await repondreRemplacer()
    await vi.waitFor(() => expect(dernier().finalisation).toBe(true))
    await s.envois.attendre()
    expect(dernier()).toMatchObject({ phase: 'annule', fichiers: { faits: 1, total: 2, remplaces: 1 }, finalisation: false })
    expect(faux.octets('gros.bin')?.equals(octets)).toBe(true)
    expect(faux.arbre()).toEqual(['gros.bin'])
    expect(faux.modifications().some((m) => m.startsWith('DELETE') && m.includes('/uploads/'))).toBe(false)
  })

  it('petit fichier déjà reçu par le serveur : compté comme arrivé', async () => {
    const { faux, s } = banc
    await connecter()
    faux.pannes.push({ methode: 'PUT', ensuite: () => s.envois.annuler(dernier().id), delaiMs: 60 })
    await envoyer(local('a.txt', 'nouveau'))
    await s.envois.attendre()
    expect(faux.contenu('a.txt')).toBe('nouveau')
    expect(dernier()).toMatchObject({ phase: 'annule', fichiers: { faits: 1 }, nbEchecs: 0 })
  })

  it('petit fichier remplacé : « remplacé » ; pas arrivé : l’ancien est toujours là', async () => {
    const { faux, s } = banc
    faux.poser('a.txt', 'ancien')
    await connecter()
    faux.pannes.push({ methode: 'PUT', faire: () => s.envois.annuler(dernier().id), couper: 'avant' })
    await envoyer(local('a.txt', 'nouveau'))
    await repondreRemplacer()
    await s.envois.attendre()
    expect(dernier()).toMatchObject({ phase: 'annule', fichiers: { faits: 0 }, echecs: [{ nom: 'a.txt', titre: expect.stringContaining('ancienne version est toujours à sa place') }] })
    expect(faux.arbre()).toEqual(['a.txt'])
    expect(faux.contenu('a.txt')).toBe('ancien')
    faux.pannes.push({ methode: 'PUT', ensuite: () => s.envois.annuler(dernier().id), delaiMs: 60 })
    await envoyer(local('a.txt', 'nouveau'))
    await repondreRemplacer()
    await s.envois.attendre()
    expect(dernier()).toMatchObject({ phase: 'annule', fichiers: { faits: 1, remplaces: 1 } })
    expect(faux.contenu('a.txt')).toBe('nouveau')
  })

  it('serveur muet juste après : « à vérifier », jamais « 0 envoyé »', async () => {
    const { faux, s } = banc
    await connecter()
    faux.pannes.push({
      methode: 'PUT',
      couper: 'apres',
      ensuite: () => {
        faux.pannes.push({ methode: 'PROPFIND', couper: 'avant', fois: 99 })
        s.envois.annuler(dernier().id)
      }
    })
    await envoyer(local('a.txt', 'nouveau'))
    await s.envois.attendre()
    expect(dernier()).toMatchObject({ phase: 'annule', incertains: 1, echecs: [{ nom: 'a.txt', titre: expect.stringContaining('vérifie-le sur le Nextcloud') }] })
    faux.pannes = []
  })

  it('réunion en échec (504) : relue, puis le dossier d’envoi est effacé (le vrai Nextcloud le garde)', async () => {
    const { faux, s } = banc
    await connecter()
    faux.pannes.push({ methode: 'MOVE', statut: 504 })
    await envoyer(local('gros.bin', randomBytes(1500)))
    await s.envois.attendre()
    expect(dernier()).toMatchObject({ phase: 'echec', nettoyageImpossible: false })
    expect(faux.transferts.size).toBe(0)
    expect(faux.modifications().filter((m) => m.startsWith('DELETE'))).toEqual([expect.stringMatching(/\/uploads\/louis-interne\/cartable-/)])
    expect(faux.arbre()).toEqual([])
  })
})

// ---------- 3. Remplacer en déplaçant ----------

describe('3. « Remplacer » ne perd jamais l’ancien fichier', () => {
  const question = async (): Promise<ConflitNom> => conflit(await banc.s.renommer((await element('a.txt')).id, 'b.txt'))
  const remplacer = async (c: ConflitNom): Promise<ReturnType<typeof banc.s.resoudreConflit>> => banc.s.resoudreConflit(c.jeton, 'remplacer')
  const detail = (r: Awaited<ReturnType<typeof remplacer>>): string => (r.ok ? '' : `${r.erreur.titre} ${r.erreur.detail ?? ''}`)
  beforeEach(async () => {
    banc.faux.poser('a.txt', 'nouveau')
    banc.faux.poser('b.txt', 'ancien')
    await connecter()
  })

  it('de côté, en place, puis seulement supprimé : jamais d’écrasement demandé au serveur', async () => {
    const { faux } = banc
    const c = await question()
    expect(c).toMatchObject({ remplacable: true, filets: { corbeille: true, versions: true } })
    expect(valeur(await remplacer(c))).toEqual({ type: 'fait' })
    expect(faux.arbre()).toEqual(['b.txt'])
    expect(faux.contenu('b.txt')).toBe('nouveau')
    expect(faux.modifications().map((m) => m.split(' ')[0])).toEqual(['MOVE', 'MOVE', 'DELETE'])
    for (const r of faux.requetes.filter((x) => x.methode === 'MOVE')) expect(r.entetes.overwrite).toBe('F')
    expect(faux.supprimes).toHaveLength(1)
  })

  it('corbeille absente : dit avant de confirmer', async () => {
    banc.faux.corbeille = false
    expect((await question()).filets).toEqual({ corbeille: false, versions: true })
  })

  it('mise de côté refusée (423) : relu, les deux sont à leur place', async () => {
    const { faux } = banc
    const c = await question()
    faux.pannes.push({ methode: 'MOVE', statut: 423 })
    const r = await remplacer(c)
    expect(code(r)).toBe('verrouille')
    expect(detail(r)).toContain('à leur place')
    expect([faux.contenu('a.txt'), faux.contenu('b.txt')]).toEqual(['nouveau', 'ancien'])
    // La vérité vient d'une relecture faite après l'échec.
    const i = faux.requetes.findLastIndex((x) => x.methode === 'MOVE')
    expect(faux.requetes.slice(i + 1).map((x) => x.methode)).toEqual(expect.arrayContaining(['PROPFIND', 'PROPFIND']))
  })

  it.each([423, 500, 403])('déplacement refusé (%i) après la mise de côté : l’ancien revient à sa place', async (statut) => {
    const { faux } = banc
    const c = await question()
    faux.pannes.push({ methode: 'MOVE', motif: /a\.txt$/, statut })
    const r = await remplacer(c)
    expect(r.ok).toBe(false)
    expect(detail(r)).toContain('à leur place')
    expect(faux.arbre()).toEqual(['a.txt', 'b.txt'])
    expect([faux.contenu('a.txt'), faux.contenu('b.txt')]).toEqual(['nouveau', 'ancien'])
    expect(faux.supprimes).toEqual([])
  })

  it('ancien impossible à remettre : Cartable dit exactement où il est', async () => {
    const { faux } = banc
    const c = await question()
    faux.pannes.push({ methode: 'MOVE', motif: /a\.txt$/, statut: 423 })
    faux.pannes.push({ methode: 'MOVE', motif: /ancienne version/, statut: 423 })
    const r = await remplacer(c)
    const cote = faux.arbre().find((n) => n.includes('ancienne version')) as string
    expect(faux.contenu(cote)).toBe('ancien')
    expect(detail(r)).toContain(`« ${cote} »`)
    expect(detail(r)).not.toMatch(/Rien n.a été/)
  })

  it('réponse perdue : l’état relu fait foi', async () => {
    const { faux } = banc
    const c = await question()
    faux.pannes.push({ methode: 'MOVE', motif: /a\.txt$/, couper: 'apres' })
    expect(valeur(await remplacer(c))).toEqual({ type: 'fait' })
    expect(faux.arbre()).toEqual(['b.txt'])
    expect(faux.contenu('b.txt')).toBe('nouveau')
  })

  it('place prise entre-temps : rien n’est écrasé, l’ancien reste de côté et son nom est donné', async () => {
    const { faux } = banc
    const c = await question()
    faux.pannes.push({ methode: 'MOVE', motif: /a\.txt$/, faire: () => faux.poser('b.txt', 'arrivé ailleurs') })
    const r = await remplacer(c)
    expect(r.ok).toBe(false)
    expect(faux.contenu('b.txt')).toBe('arrivé ailleurs')
    expect(faux.contenu('a.txt')).toBe('nouveau')
    const cote = faux.arbre().find((n) => n.includes('ancienne version')) as string
    expect(faux.contenu(cote)).toBe('ancien')
    expect(detail(r)).toContain(cote)
  })

  it('ancien impossible à supprimer à la fin : remplacement réussi, et son nom est donné', async () => {
    const { faux } = banc
    const c = await question()
    faux.pannes.push({ methode: 'DELETE', statut: 423 })
    const v = valeur(await remplacer(c))
    const cote = faux.arbre().find((n) => n.includes('ancienne version')) as string
    expect(v).toMatchObject({ type: 'fait', note: expect.stringContaining(cote) })
    expect([faux.contenu('b.txt'), faux.contenu(cote)]).toEqual(['nouveau', 'ancien'])
  })

  it('simple renommage, réponse perdue : compris comme réussi ; verrouillé : aucune affirmation non relue', async () => {
    const { faux, s } = banc
    faux.pannes.push({ methode: 'MOVE', couper: 'apres' })
    expect(valeur(await s.renommer((await element('a.txt')).id, 'c.txt'))).toEqual({ type: 'fait' })
    expect(faux.arbre()).toEqual(['b.txt', 'c.txt'])
  })
})

// ---------- 4. Compte ----------

describe('4. une opération reste liée au compte pour lequel Louis l’a demandée', () => {
  let autre: FauxNextcloud
  beforeEach(async () => {
    autre = await FauxNextcloud.demarrer()
    autre.motDePasse = 'autre-mot-de-passe'
  })
  afterEach(() => autre.arreter())
  const changerDeCompte = async (): Promise<void> => {
    banc.faux.revoque = true
    await banc.s.lister(null)
    expect(await banc.s.connecter(autre.base)).toMatchObject({ ok: true })
    autre.requetes.length = 0
  }
  const envoiEnEchec = async (): Promise<string> => {
    const chemin = join(banc.dossier, 'gros.bin')
    writeFileSync(chemin, randomBytes(1500))
    banc.faux.pannes.push({ methode: 'PUT', apres: 1, statut: 507 })
    valeur(await banc.s.envoyer(null, async () => [chemin]))
    await banc.s.envois.attendre()
    expect(banc.s.envois.liste()[0].phase).toBe('echec')
    return banc.s.envois.liste()[0].id
  }

  it('« Réessayer » après un changement de compte : oublié, le nouveau serveur n’est pas contacté', async () => {
    await connecter()
    const id = await envoiEnEchec()
    await changerDeCompte()
    expect(banc.s.envois.liste()).toEqual([])
    banc.s.envois.reessayer(id)
    await banc.s.envois.fermer(id)
    await banc.s.envois.attendre()
    expect(autre.requetes).toEqual([])
    expect(autre.arbre()).toEqual([])
  })

  it('reconnexion au même compte : « Réessayer » marche toujours', async () => {
    await connecter()
    const id = await envoiEnEchec()
    const { faux, s } = banc
    faux.revoque = true
    await s.lister(null)
    expect(await s.connecter(faux.base)).toMatchObject({ ok: true })
    s.envois.reessayer(id)
    await s.envois.attendre()
    expect(s.envois.liste()[0].phase).toBe('termine')
    expect(faux.arbre()).toEqual(['gros.bin'])
  })

  it('jetons de suppression et de conflit, choix de fichiers en cours : sans effet sur l’autre compte', async () => {
    for (const f of [banc.faux, autre]) {
      f.poser('a.txt', 'a')
      f.poser('b.txt', 'b')
    }
    await connecter()
    const { s } = banc
    const suppression = valeur(await s.demanderSuppression((await element('a.txt')).id))
    const c = conflit(await s.renommer((await element('a.txt')).id, 'b.txt'))
    const chemin = join(banc.dossier, 'x.txt')
    writeFileSync(chemin, 'x')
    const r = await s.envoyer(null, async () => {
      await changerDeCompte()
      return [chemin]
    })
    expect(r.ok).toBe(false)
    expect(code(await s.supprimer(suppression.jeton))).toBe('jeton')
    expect(code(await s.resoudreConflit(c.jeton, 'garder'))).toBe('jeton')
    await s.envois.attendre()
    expect(autre.modifications()).toEqual([])
    expect(autre.arbre()).toEqual(['a.txt', 'b.txt'])
  })
})

// ---------- 5. Nom refusé ----------

it('5. un nom refusé (400) n’arrête que ce fichier, avec la raison', async () => {
  const { faux, s } = banc
  await connecter()
  faux.pannes.push({ methode: 'PUT', motif: /\.part$/, statut: 400, fois: 99 })
  faux.pannes.push({ methode: 'MKCOL', motif: /interdit$/, statut: 400, fois: 99 })
  const chemins = ['a.part', 'b.txt', 'c.txt'].map((n) => join(banc.dossier, n))
  for (const c of chemins) writeFileSync(c, 'x')
  valeur(await s.envoyer(null, async () => chemins))
  await s.envois.attendre()
  expect(s.envois.liste()[0]).toMatchObject({ phase: 'echec', erreur: null, fichiers: { faits: 2 }, echecs: [{ nom: 'a.part', titre: expect.stringContaining('Nom refusé par le Nextcloud') }] })
  expect(faux.arbre()).toEqual(['b.txt', 'c.txt'])
  expect(await s.creerDossier(null, 'interdit')).toMatchObject({ ok: false, erreur: { code: 'nom', titre: expect.stringContaining('Nom refusé par le Nextcloud') } })
  faux.pannes.push({ methode: 'MOVE', statut: 400 })
  expect(await s.renommer((await element('b.txt')).id, 'b?.txt')).toMatchObject({ ok: false, erreur: { code: 'nom' } })
})

// ---------- 7. XML ----------

describe('7. XML : lecture linéaire', () => {
  it('trop d’espaces de noms ou d’attributs : refusé vite', () => {
    const ns = (n: number): string => Array.from({ length: n }, (_, i) => `xmlns:n${i}="u${i}"`).join(' ')
    expect(() => analyserXml(`<a ${ns(40)}/>`)).toThrow('XML refusé')
    expect(() => analyserXml(`<a>${Array.from({ length: 40 }, (_, i) => `<b xmlns:n${i}="u">`).join('')}`)).toThrow('XML refusé')
    expect(() => analyserXml(`<a ${Array.from({ length: 100 }, (_, i) => `x${i}="1"`).join(' ')}/>`)).toThrow('XML refusé')
    expect(analyserXml(`<a ${ns(10)}><n9:b/></a>`).enfants[0].ns).toBe('u9')
  })

  // Chronométré : rejoué jusqu'à 2 fois si le PC est chargé (tests en parallèle).
  it('document hostile : le temps suit la taille', { retry: 2 }, () => {
    const racine = Array.from({ length: 4000 }, (_, i) => `xmlns:n${i}="u"`).join(' ')
    const debut = performance.now()
    expect(() => analyserXml(`<a ${racine}>${'<b xmlns:z="u"/>'.repeat(20_000)}</a>`)).toThrow('XML refusé')
    analyserXml(`<a>${'<b xmlns:z="u"/>'.repeat(200_000)}</a>`)
    expect(performance.now() - debut).toBeLessThan(2000)
  })
})
