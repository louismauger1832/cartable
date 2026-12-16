import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DemandeSuppression } from '../../shared/nextcloud'
import { chiffreur } from '../chiffrement/moteur'
import { ServiceNextcloud } from './service'
import { banc, code, conflit, demarrerBanc, arreterBanc, valeur } from './banc'

/** Connexion, exploration et gestion, contre un faux Nextcloud sur 127.0.0.1. Aucune adresse réelle n'est contactée. */
beforeEach(() => demarrerBanc(mkdtempSync(join(tmpdir(), 'cartable-nextcloud-'))))
afterEach(async () => {
  vi.restoreAllMocks()
  await arreterBanc()
})
const { connecter, relancer, element } = banc

describe('connexion (Login Flow v2)', () => {
  it('navigateur, attente, mot de passe d’application chiffré, jamais rendu ni journalisé', async () => {
    const { faux, dossier, journal, pages } = banc
    expect(banc.s.connexion.etat().phase).toBe('non_configure')
    const r = await banc.s.connecter(faux.base)
    expect(r).toMatchObject({ ok: true, etat: { phase: 'connecte', compte: 'Louis', version: '31.0.2', adresse: faux.base } })
    expect(pages).toEqual([`${faux.base}/index.php/login/v2/flow/abc`])
    // L'identifiant interne (chemins WebDAV) vient du serveur, pas du nom de connexion.
    expect(banc.s.connexion.compte()?.uid).toBe('louis-interne')
    const disque = readFileSync(join(dossier, 'nextcloud-connexion.chiffre')).toString('utf-8')
    for (const texte of [JSON.stringify(r), journal.join('\n'), disque]) expect(texte).not.toContain(faux.motDePasse)
    expect(journal.join('\n')).not.toContain('127.0.0.1')
    relancer()
    expect(banc.s.connexion.etat()).toMatchObject({ phase: 'connecte', compte: 'Louis' })
  })

  it('http refusé sans l’exception réservée aux tests : aucune requête', async () => {
    const livre = new ServiceNextcloud({ ...banc.dependances(), tests: undefined })
    expect(await livre.connecter(banc.faux.base)).toMatchObject({ ok: false, erreur: { code: 'adresse' } })
    expect(banc.faux.requetes).toEqual([])
  })

  it.each(['login', 'endpoint', 'server'] as const)('autre origine annoncée (%s) : refusée', async (quoi) => {
    banc.faux.annonce[quoi] = 'https://mechant.test/index.php/login/v2/poll'
    expect(await banc.s.connecter(banc.faux.base)).toMatchObject({ ok: false, erreur: { code: 'origine' }, etat: { phase: 'deconnecte' } })
    expect(banc.pages.join()).not.toContain('mechant')
    expect(banc.s.connexion.compte()).toBeNull()
  })

  it('Annuler, délai dépassé, pas un Nextcloud', async () => {
    const { faux, s, pages } = banc
    faux.attentesConnexion = 1e9
    const p = s.connecter(faux.base)
    await vi.waitFor(() => expect(pages).toHaveLength(1))
    expect(s.connexion.etat().phase).toBe('attente')
    s.connexion.annuler()
    expect(await p).toMatchObject({ ok: false, erreur: { code: 'annule' }, etat: { phase: 'deconnecte', erreur: null } })
    expect(await s.connecter(faux.base)).toMatchObject({ ok: false, erreur: { code: 'delai' } })
    expect(await s.connecter(`${faux.base}/rien`)).toMatchObject({ ok: false, erreur: { code: 'adresse' } })
  })

  it('401 : à reconnecter, et plus aucun essai répété', async () => {
    await connecter()
    const { faux, s } = banc
    faux.revoque = true
    expect(code(await s.lister(null))).toBe('reconnexion')
    expect(s.connexion.etat().phase).toBe('a_reconnecter')
    const n = faux.requetes.length
    expect(code(await s.lister(null))).toBe('reconnexion')
    expect(faux.requetes.length).toBe(n)
    faux.attentesConnexion = 0
    expect(await s.connecter(faux.base)).toMatchObject({ ok: true, etat: { phase: 'connecte' } })
    expect(code(await s.lister(null))).toBe('ok')
  })

  it('serveur injoignable puis revenu ; redirection jamais suivie', async () => {
    await connecter()
    const { faux, s } = banc
    await faux.arreter()
    expect(code(await s.lister(null))).toBe('injoignable')
    expect(s.connexion.etat().phase).toBe('injoignable')
    expect(await s.connexion.tester()).toMatchObject({ ok: false })
    await faux.ecouter()
    expect(await s.connexion.tester()).toMatchObject({ ok: true })
    expect(s.connexion.etat().phase).toBe('connecte')
    faux.pannes.push({ methode: 'PROPFIND', statut: 302 })
    expect(code(await s.lister(null))).toBe('redirection')
    expect(faux.requetes.some((r) => r.chemin.includes('ailleurs'))).toBe(false)
  })

  it('déconnexion : accès révoqué, identifiants et copies effacés, Nextcloud intact', async () => {
    banc.faux.poser('a.txt', 'abc')
    await connecter()
    const { faux, s, dossier } = banc
    await s.ajouterCopie((await element('a.txt')).id)
    await s.copies.attendre()
    expect(await s.deconnecter()).toMatchObject({ ok: true, etat: { phase: 'deconnecte', compte: null } })
    expect(faux.revoque).toBe(true)
    expect(s.copies.lister(null)).toEqual([])
    expect(existsSync(join(dossier, 'nextcloud-copies'))).toBe(false)
    expect(code(await s.lister(null))).toBe('non_connecte')
    expect(faux.contenu('a.txt')).toBe('abc')
  })

  it('déconnexion serveur éteint : tout est effacé quand même, et Louis est prévenu', async () => {
    banc.faux.poser('a.txt', 'abc')
    await connecter()
    await banc.s.ajouterCopie((await element('a.txt')).id)
    await banc.s.copies.attendre()
    await banc.faux.arreter()
    const r = await banc.s.deconnecter()
    expect(r).toMatchObject({ ok: true, erreur: { code: 'injoignable' } })
    expect(r.erreur?.detail).toContain('Sécurité')
    expect(existsSync(join(banc.dossier, 'nextcloud-copies'))).toBe(false)
    relancer()
    expect(banc.s.connexion.etat().phase).toBe('deconnecte')
    await banc.faux.ecouter()
  })

  it('chiffrement indisponible : pas de connexion, rien en clair', async () => {
    vi.spyOn(chiffreur, 'disponible').mockReturnValue(false)
    expect(await banc.s.connecter(banc.faux.base)).toMatchObject({ ok: false, erreur: { code: 'chiffrement' } })
    expect(readdirSync(banc.dossier)).toEqual([])
    expect(banc.faux.requetes).toEqual([])
  })
})

describe('rien n’est géré automatiquement (Louis, 12/12/2026)', () => {
  const patienter = (): Promise<void> => new Promise((suite) => setTimeout(suite, 100))

  it('lancement : aucune requête ; ouverture de la section et erreurs réseau : lecture seulement', async () => {
    const { faux } = banc
    faux.poser('Cours/a.txt', 'un')
    faux.poser('Cours/b.txt', 'deux')
    await connecter()
    await banc.s.ajouterCopie((await element('Cours')).id)
    await banc.s.copies.attendre()
    faux.requetes.length = 0

    relancer()
    await patienter()
    expect(faux.requetes).toEqual([])

    // Tout a changé sur le serveur pendant que Cartable était fermé.
    faux.poser('Cours/a.txt', 'un bis')
    faux.poser('Cours/c.txt', 'trois')
    faux.enlever('Cours/b.txt')
    const copies = (): string[] => readdirSync(join(banc.dossier, 'nextcloud-copies')).sort()
    const avant = copies()

    // Ouverture de la section Cloud : vérification, puis exploration.
    await banc.s.verifierCopies()
    await banc.s.lister(null)
    expect(banc.s.copies.etat().bilan).toMatchObject({ nouvellesVersions: 1, nouveaux: 1, supprimes: 1 })
    // Signalé, pas téléchargé : aucun fichier demandé, mêmes copies sur le disque.
    expect(faux.requetes.filter((r) => r.methode === 'GET' && r.chemin.includes('/dav/'))).toEqual([])
    expect(copies()).toEqual(avant)

    // Erreurs réseau pendant une vérification.
    faux.pannes.push({ methode: 'PROPFIND', couper: 'avant' })
    await banc.s.verifierCopies()
    faux.pannes.push({ methode: 'PROPFIND', statut: 500 })
    await banc.s.verifierCopies()
    await faux.arreter()
    await banc.s.verifierCopies()
    await faux.ecouter()
    await patienter()
    expect(faux.modifications()).toEqual([])

    // Erreur réseau pendant une modification : la seule demande est celle du clic, rien n'est rejoué.
    faux.pannes.push({ methode: 'MKCOL', couper: 'avant' })
    expect(code(await banc.s.creerDossier(null, 'Nouveau'))).toBe('injoignable')
    await patienter()
    await banc.s.verifierCopies()
    expect(faux.modifications()).toHaveLength(1)
    expect(faux.arbre()).not.toContain('Nouveau/')
  })

  it('un envoi coupé n’est repris ni tout seul, ni au lancement suivant', async () => {
    await connecter()
    const { faux } = banc
    const local = join(banc.dossier, 'gros.bin')
    writeFileSync(local, randomBytes(1500))
    faux.pannes.push({ methode: 'PUT', motif: /uploads/, apres: 1, couper: 'avant' })
    await banc.s.envoyer(null, async () => [local])
    await banc.s.envois.attendre()
    expect(banc.s.envois.liste()[0]).toMatchObject({ phase: 'echec', erreur: { code: 'injoignable' } })
    const n = faux.modifications().length
    await patienter()
    await banc.s.verifierCopies()
    relancer()
    await banc.s.verifierCopies()
    await banc.s.lister(null)
    expect(banc.s.envois.liste()).toEqual([])
    expect(faux.modifications()).toHaveLength(n)
    expect(faux.arbre()).toEqual([])
  })
})

describe('parcourir', () => {
  it('liste un dossier (accents, espaces, caractères spéciaux), sans chemin ni adresse pour le rendu', async () => {
    banc.faux.poser('Été 100 % #1/l’élève & <co>.pdf', '%PDF-1.4')
    banc.faux.poser('notes.txt', 'abc')
    await connecter()
    const racine = valeur(await banc.s.lister(null))
    expect(racine.ecriture).toBe(true)
    expect(racine.elements.map((e) => [e.nom, e.dossier, e.taille])).toEqual([['Été 100 % #1', true, 8], ['notes.txt', false, 3]])
    const pdf = await element('Été 100 % #1/l’élève & <co>.pdf')
    expect(pdf).toMatchObject({ pdf: true, type: 'pdf', droits: { modifier: true, supprimer: true }, dansCartable: false })
    expect(JSON.stringify(racine)).not.toMatch(/remote\.php|127\.0\.0\.1|louis-interne|etag/)
  })

  it('identifiant inconnu, chemin ou objet envoyé par le rendu : refusé sans requête', async () => {
    banc.faux.poser('a.txt', 'a')
    await connecter()
    const { s, faux } = banc
    for (const id of ['a.txt', '/a.txt', '../x', {}, 3, undefined, '00000000-0000-4000-8000-000000000000']) {
      expect(code(await s.lister(id)), String(id)).toBe('introuvable')
      expect(code(await s.renommer(id, 'b')), String(id)).toBe('introuvable')
      expect(code(await s.demanderSuppression(id)), String(id)).toBe('introuvable')
      expect(code(await s.supprimer(id)), String(id)).toBe('jeton')
    }
    expect(faux.requetes).toEqual([])
  })

  it('réponse du serveur qui sort du dossier demandé : refusée en entier', async () => {
    await connecter()
    const une = (h: string): string =>
      `<d:response><d:href>${h}</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`
    const compte = '/cloud/remote.php/dav/files/louis-interne/'
    for (const href of ['/cloud/remote.php/dav/files/autre/x/', `${compte}a/b/`, `${compte}%2E%2E%2Fx/`, `https://mechant.test${compte}x/`, '/x']) {
      vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(`<d:multistatus xmlns:d="DAV:">${une(compte)}${une(href)}</d:multistatus>`, { status: 207 }))
      expect(code(await banc.s.lister(null)), href).toBe('reponse')
    }
  })

  it('ouvre un PDF dans le lecteur, refuse le reste', async () => {
    banc.faux.poser('a.pdf', '%PDF-1.4 bonjour')
    banc.faux.poser('virus.exe', 'MZ')
    await connecter()
    const { s, lecteur, faux } = banc
    expect(code(await s.ouvrir((await element('a.pdf')).id))).toBe('ok')
    const [octets, infos] = lecteur.ouvrir.mock.calls[0]
    expect(Buffer.from(octets).toString()).toBe('%PDF-1.4 bonjour')
    expect(infos).toMatchObject({ nom: 'a.pdf', ticket: 7, cle: expect.stringMatching(/^nextcloud:[0-9a-f]{12}:\d+$/) })
    expect(code(await s.ouvrir((await element('virus.exe')).id))).toBe('interdit')
    faux.pannes.push({ methode: 'GET', motif: /a\.pdf/, statut: 404 })
    expect(code(await s.ouvrir((await element('a.pdf')).id))).toBe('introuvable')
    expect(lecteur.echec).toHaveBeenCalledTimes(1)
  })

  it('« Enregistrer sous… » : fichier complet, ou rien', async () => {
    banc.faux.poser('a.txt', 'contenu')
    await connecter()
    const a = await element('a.txt')
    expect(valeur(await banc.s.enregistrer(a.id))).toBe(false)
    banc.destination = join(banc.dossier, 'sortie.txt')
    writeFileSync(banc.destination, 'ancien')
    banc.faux.pannes.push({ methode: 'GET', motif: /a\.txt/, couper: 'apres' })
    expect(code(await banc.s.enregistrer(a.id))).toBe('injoignable')
    expect(readFileSync(banc.destination, 'utf-8')).toBe('ancien')
    expect(valeur(await banc.s.enregistrer(a.id))).toBe(true)
    expect(readFileSync(banc.destination, 'utf-8')).toBe('contenu')
    expect(readdirSync(banc.dossier).filter((f) => f.includes('partiel'))).toEqual([])
  })

  it('« Ouvrir dans le Nextcloud » : adresse construite par le principal', async () => {
    banc.faux.poser('a.txt', 'a')
    await connecter()
    banc.pages.length = 0
    banc.s.ouvrirDansNavigateur((await element('a.txt')).id)
    banc.s.ouvrirDansNavigateur('https://mechant.test')
    expect(banc.pages).toEqual([expect.stringMatching(/^http:\/\/127\.0\.0\.1:\d+\/cloud\/index\.php\/f\/\d+$/)])
  })
})

describe('créer, renommer, déplacer', () => {
  beforeEach(async () => {
    banc.faux.poser('a.txt', 'A')
    banc.faux.poser('b.txt', 'B')
    banc.faux.poser('D/a.txt', 'autre')
    banc.faux.poser('D/S/x.txt', 'x')
    await connecter()
  })

  it('nouveau dossier ; nom déjà pris : rien n’est touché', async () => {
    const { s, faux } = banc
    expect(code(await s.creerDossier((await element('D')).id, 'Neuf'))).toBe('ok')
    expect(faux.arbre()).toContain('D/Neuf/')
    expect(code(await s.creerDossier(null, 'D'))).toBe('conflit')
    expect(faux.contenu('D/a.txt')).toBe('autre')
    expect(code(await s.creerDossier(null, '../x'))).toBe('nom')
  })

  it('renomme avec ses gardes', async () => {
    const { s, faux } = banc
    expect(valeur(await s.renommer((await element('a.txt')).id, 'c.txt'))).toEqual({ type: 'fait' })
    expect(faux.contenu('c.txt')).toBe('A')
    const move = faux.requetes.find((r) => r.methode === 'MOVE')
    expect(move?.entetes).toMatchObject({ overwrite: 'F', 'if-match': expect.stringMatching(/^"/) })
  })

  it('dossier renommé et déplacé (Nextcloud ne compare pas la version d’un dossier)', async () => {
    const { s, faux } = banc
    expect(valeur(await s.renommer((await element('D')).id, 'E'))).toEqual({ type: 'fait' })
    expect(valeur(await s.deplacer((await element('E/S')).id, null))).toEqual({ type: 'fait' })
    expect(faux.arbre()).toEqual(['E/', 'E/a.txt', 'S/', 'S/x.txt', 'a.txt', 'b.txt'])
  })

  it('nom pris : question, puis garder les deux', async () => {
    const { s, faux } = banc
    const c = conflit(await s.deplacer((await element('a.txt')).id, (await element('D')).id))
    expect(c).toMatchObject({ nom: 'a.txt', remplacable: true, nomLibre: 'a (2).txt' })
    expect(faux.modifications()).toEqual([])
    expect(valeur(await s.resoudreConflit(c.jeton, 'garder'))).toEqual({ type: 'fait' })
    expect([faux.contenu('D/a.txt'), faux.contenu('D/a (2).txt')]).toEqual(['autre', 'A'])
    expect(code(await s.resoudreConflit(c.jeton, 'garder'))).toBe('jeton')
  })

  it('nom pris : remplacer seulement la version vue', async () => {
    const { s, faux } = banc
    const c = conflit(await s.renommer((await element('a.txt')).id, 'b.txt'))
    expect(valeur(await s.resoudreConflit(c.jeton, 'remplacer'))).toEqual({ type: 'fait' })
    expect(faux.contenu('b.txt')).toBe('A')
    faux.poser('a.txt', 'A2')
    const c2 = conflit(await s.renommer((await element('a.txt')).id, 'b.txt'))
    faux.poser('b.txt', 'changé ailleurs')
    expect(code(await s.resoudreConflit(c2.jeton, 'remplacer'))).toBe('modifie')
    expect([faux.contenu('a.txt'), faux.contenu('b.txt')]).toEqual(['A2', 'changé ailleurs'])
  })

  it('un dossier ne remplace jamais rien, et n’est jamais remplacé', async () => {
    const { s, faux } = banc
    faux.poser('S', 'fichier nommé S')
    const c = conflit(await s.deplacer((await element('D/S')).id, null))
    expect(c.remplacable).toBe(false)
    expect(code(await s.resoudreConflit(c.jeton, 'remplacer'))).toBe('interdit')
    expect(faux.contenu('S')).toBe('fichier nommé S')
    expect(conflit(await s.renommer((await element('a.txt')).id, 'D')).remplacable).toBe(false)
    expect(faux.contenu('D/a.txt')).toBe('autre')
  })

  it('nom pris entre la question et l’action : le serveur refuse, Cartable redemande', async () => {
    const { s, faux } = banc
    const a = await element('a.txt')
    faux.pannes.push({ methode: 'MOVE', faire: () => faux.poser('c.txt', 'apparu') })
    expect(conflit(await s.renommer(a.id, 'c.txt'))).toMatchObject({ nom: 'c.txt' })
    expect([faux.contenu('a.txt'), faux.contenu('c.txt')]).toEqual(['A', 'apparu'])
  })

  it('élément changé depuis l’affichage : rien n’est fait', async () => {
    const { s, faux } = banc
    const a = await element('a.txt')
    const d = await element('D')
    faux.poser('a.txt', 'A modifié')
    faux.poser('D/nouveau.txt', 'n')
    expect(code(await s.renommer(a.id, 'z.txt'))).toBe('modifie')
    expect(code(await s.renommer(d.id, 'Z'))).toBe('modifie')
    expect(faux.modifications()).toEqual([])
  })

  it('changé à l’instant même de l’action : c’est le serveur qui refuse (412)', async () => {
    const { s, faux } = banc
    const a = await element('a.txt')
    faux.pannes.push({ methode: 'MOVE', faire: () => faux.poser('a.txt', 'A modifié') })
    expect(code(await s.renommer(a.id, 'z.txt'))).toBe('modifie')
    expect(faux.contenu('a.txt')).toBe('A modifié')
  })

  it('un dossier ne va pas dans lui-même', async () => {
    expect(code(await banc.s.deplacer((await element('D')).id, (await element('D/S')).id))).toBe('interdit')
    expect(banc.faux.modifications()).toEqual([])
  })

  it.each([
    [404, 'introuvable'],
    [423, 'verrouille'],
    [403, 'interdit'],
    [507, 'plein'],
    [503, 'maintenance'],
    [200, 'reponse'],
    [500, 'http']
  ])('statut %i : %s, rien n’est rejoué', async (statut, attendu) => {
    const a = await element('a.txt')
    banc.faux.pannes.push({ methode: 'MOVE', statut, fois: 9 })
    expect(code(await banc.s.renommer(a.id, 'z.txt'))).toBe(attendu)
    expect(banc.faux.modifications()).toHaveLength(1)
    expect(banc.faux.contenu('a.txt')).toBe('A')
  })
})

describe('suppression', () => {
  beforeEach(async () => {
    banc.faux.poser('a.txt', 'AAA')
    banc.faux.poser('D/x.txt', 'x')
    await connecter()
  })
  const demander = async (chemin: string): Promise<DemandeSuppression> => valeur(await banc.s.demanderSuppression((await element(chemin)).id))

  it('sans jeton valide : aucun DELETE', async () => {
    const id = (await element('a.txt')).id
    for (const jeton of [undefined, '', id, 'x', null, {}]) expect(code(await banc.s.supprimer(jeton))).toBe('jeton')
    expect(banc.faux.modifications()).toEqual([])
  })

  it('avec le jeton : version exacte demandée, une seule fois', async () => {
    const { s, faux } = banc
    const d = await demander('a.txt')
    expect(d).toMatchObject({ nom: 'a.txt', dossier: false, taille: 3, filets: { corbeille: true, versions: true } })
    expect(faux.modifications()).toEqual([])
    expect(code(await s.supprimer(d.jeton))).toBe('ok')
    expect(faux.arbre()).toEqual(['D/', 'D/x.txt'])
    expect(faux.requetes.find((r) => r.methode === 'DELETE')?.entetes['if-match']).toMatch(/^"/)
    faux.poser('a.txt', 'revenu')
    expect(code(await s.supprimer(d.jeton))).toBe('jeton')
    expect(faux.contenu('a.txt')).toBe('revenu')
  })

  it('dossier : taille annoncée, supprimé après vérification de sa version', async () => {
    const d = await demander('D')
    expect(d).toMatchObject({ dossier: true, taille: 1 })
    expect(code(await banc.s.supprimer(d.jeton))).toBe('ok')
    expect(banc.faux.arbre()).toEqual(['a.txt'])
  })

  it('changé entre l’affichage, la confirmation et la suppression : refusé à chaque étape', async () => {
    const { s, faux } = banc
    const vu = await element('a.txt')
    faux.poser('a.txt', 'B')
    expect(code(await s.demanderSuppression(vu.id))).toBe('modifie')
    const d = await demander('a.txt')
    faux.poser('a.txt', 'C')
    expect(code(await s.supprimer(d.jeton))).toBe('modifie')
    const dossierVu = await demander('D')
    faux.poser('D/important.txt', 'ajouté ailleurs')
    expect(code(await s.supprimer(dossierVu.jeton))).toBe('modifie')
    const d3 = await demander('a.txt')
    faux.pannes.push({ methode: 'DELETE', faire: () => faux.poser('a.txt', 'D') })
    expect(code(await s.supprimer(d3.jeton))).toBe('modifie')
    expect(faux.arbre()).toEqual(['D/', 'D/important.txt', 'D/x.txt', 'a.txt'])
  })

  it('corbeille non détectée : on ne la promet pas', async () => {
    const { s, faux } = banc
    faux.corbeille = false
    expect((await demander('a.txt')).filets).toEqual({ corbeille: false, versions: true })
    faux.versions = false
    expect((await demander('a.txt')).filets).toEqual({ corbeille: false, versions: false })
    faux.corbeille = true
    faux.versions = true
    const id = (await element('a.txt')).id
    faux.pannes.push({ methode: 'GET', motif: /capabilities/, statut: 500 })
    expect(valeur(await s.demanderSuppression(id)).filets).toEqual({ corbeille: false, versions: false })
  })

  it('verrouillé, réseau coupé : rien n’est rejoué', async () => {
    const { s, faux } = banc
    const d = await demander('a.txt')
    faux.pannes.push({ methode: 'DELETE', statut: 423 })
    expect(code(await s.supprimer(d.jeton))).toBe('verrouille')
    const d2 = await demander('a.txt')
    faux.pannes.push({ methode: 'DELETE', couper: 'avant' })
    expect(code(await s.supprimer(d2.jeton))).toBe('injoignable')
    expect(faux.modifications()).toHaveLength(2)
    expect(faux.contenu('a.txt')).toBe('AAA')
  })

  it('la racine du compte ne peut être ni supprimée, ni déplacée, ni remplacée', async () => {
    const client = banc.s.connexion.client()
    const racine = await client.infos([])
    const vu = { chemin: [], dossier: true, etag: racine.etag }
    const interdit = { code: 'interdit' }
    await expect(client.supprimer(vu)).rejects.toMatchObject(interdit)
    await expect(client.deplacer(vu, ['x'])).rejects.toMatchObject(interdit)
    await expect(client.deplacer({ chemin: ['a.txt'], dossier: false, etag: '"x"' }, [])).rejects.toMatchObject(interdit)
    await expect(client.creerDossier([])).rejects.toMatchObject(interdit)
    await expect(client.envoyer([], Buffer.from('x'), { type: 'nouveau' }, 0)).rejects.toMatchObject(interdit)
    expect(banc.faux.modifications()).toEqual([])
  })
})
