import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import type { ElementCopie } from '../../shared/nextcloud'
import { sceller } from '../chiffrement'
import { arreterBanc, banc, code, demarrerBanc, valeur } from './banc'

/** Copies hors ligne contre un faux Nextcloud (avertissement abaissé à 5 000 octets, limite à 20 000). */
const { element, relancer } = banc
const copies = (): string => join(banc.dossier, 'nextcloud-copies')
const blocs = (): string[] => readdirSync(copies()).filter((f) => /^[0-9a-f-]{36}\.chiffre$/.test(f))
const telecharges = (): number => banc.faux.requetes.filter((r) => r.methode === 'GET' && r.chemin.includes('/dav/')).length

const ajouter = async (chemin: string): Promise<void> => {
  expect(valeur(await banc.s.ajouterCopie((await element(chemin)).id))).toEqual({ type: 'lance' })
  await banc.s.copies.attendre()
}
const mettreAJour = async (id: string | null): Promise<void> => {
  valeur(await banc.s.mettreAJourCopie(id))
  await banc.s.copies.attendre()
}
const copie = (...noms: string[]): ElementCopie => {
  let liste = banc.s.copies.lister(null)
  let e: ElementCopie | undefined
  for (const nom of noms) {
    e = liste?.find((x) => x.nom === nom)
    liste = e?.dossier ? banc.s.copies.lister(e.id) : null
  }
  if (!e) throw new Error(`copie absente : ${noms.join('/')}`)
  return e
}
const lire = async (...noms: string[]): Promise<string> => {
  banc.destination = join(banc.dossier, 'lecture.txt')
  rmSync(banc.destination, { force: true })
  valeur(await banc.s.enregistrerCopie(copie(...noms).id))
  return readFileSync(banc.destination, 'utf-8')
}

beforeEach(async () => {
  await demarrerBanc(mkdtempSync(join(tmpdir(), 'cartable-copies-')))
  banc.faux.poser('Cours/Maths/secret Dupont.txt', 'Contrôle de M. Dupont')
  banc.faux.poser('Cours/a.pdf', '%PDF-1.4 a')
  banc.faux.poser('seul.txt', 'seul')
  await banc.connecter()
})
afterEach(arreterBanc)

it('ajoutées, chiffrées, lisibles serveur éteint et après relance', async () => {
  await ajouter('Cours')
  await ajouter('seul.txt')
  expect(banc.s.copies.etat()).toMatchObject({ stockage: 'ok', elements: 5, bilan: { absents: 0 }, tache: null, erreur: null })
  for (const f of readdirSync(copies())) {
    expect(f).toMatch(/^(?:[0-9a-f-]{36}|index|cle)\.chiffre$/)
    const brut = readFileSync(join(copies(), f)).toString('utf-8')
    for (const texte of ['Dupont', 'Maths', 'PDF', 'seul']) expect(brut).not.toContain(texte)
  }
  await banc.faux.arreter()
  relancer()
  expect(await lire('Cours', 'Maths', 'secret Dupont.txt')).toBe('Contrôle de M. Dupont')
  expect(code(await banc.s.ouvrirCopie(copie('Cours', 'a.pdf').id))).toBe('ok')
  expect(banc.lecteur.ouvrir).toHaveBeenCalled()
  // Serveur injoignable : la vérification ne change rien.
  await banc.s.verifierCopies()
  expect(banc.s.copies.etat()).toMatchObject({ elements: 5, bilan: { supprimes: 0, nouvellesVersions: 0 }, verification: { erreur: { code: 'injoignable' } } })
  await banc.faux.ecouter()
})

it('déjà ajouté : marqué dans l’explorateur, refusé une deuxième fois', async () => {
  await ajouter('Cours')
  expect((await element('Cours/a.pdf')).dansCartable).toBe(true)
  expect((await element('seul.txt')).dansCartable).toBe(false)
  expect(code(await banc.s.ajouterCopie((await element('Cours/a.pdf')).id))).toBe('conflit')
})

it('mise à jour : signalée d’abord, téléchargée au clic, un élément ou tout', async () => {
  const { faux } = banc
  await ajouter('Cours')
  await ajouter('seul.txt')
  faux.poser('seul.txt', 'seul v2')
  faux.poser('Cours/Maths/secret Dupont.txt', 'v2')
  faux.poser('Cours/neuf/n.txt', 'neuf')
  await banc.s.verifierCopies()
  expect(banc.s.copies.etat().bilan).toEqual({ nouvellesVersions: 2, nouveaux: 1, supprimes: 0, absents: 0, illisibles: 0 })
  expect(copie('seul.txt').etat).toBe('nouvelle-version')
  expect(await lire('seul.txt')).toBe('seul')

  await mettreAJour(copie('seul.txt').id)
  expect(await lire('seul.txt')).toBe('seul v2')
  expect(await lire('Cours', 'Maths', 'secret Dupont.txt')).toBe('Contrôle de M. Dupont')

  await mettreAJour(null)
  expect(await lire('Cours', 'Maths', 'secret Dupont.txt')).toBe('v2')
  expect(await lire('Cours', 'neuf', 'n.txt')).toBe('neuf')
  // Anciennes versions effacées : un fichier chiffré par copie.
  expect(blocs()).toHaveLength(4)
  expect(valeur(await banc.s.mettreAJourCopie(null))).toEqual({ type: 'rien' })
  await banc.s.copies.attendre()
  expect(faux.modifications()).toEqual([])
})

it('supprimé du Nextcloud : la copie reste et se lit, même après « Tout mettre à jour » ; Louis la retire', async () => {
  const { faux } = banc
  await ajouter('Cours')
  await ajouter('seul.txt')
  faux.enlever('Cours/a.pdf')
  faux.enlever('seul.txt')
  await banc.s.verifierCopies()
  expect(banc.s.copies.etat().bilan.supprimes).toBe(2)
  await mettreAJour(null)
  expect(copie('seul.txt').etat).toBe('supprime')
  expect(copie('Cours', 'a.pdf').etat).toBe('supprime')
  expect(await lire('seul.txt')).toBe('seul')
  expect(blocs()).toHaveLength(3)
  faux.requetes.length = 0
  expect(code(await banc.s.retirerCopie(copie('Cours', 'a.pdf').id))).toBe('ok')
  expect(code(await banc.s.retirerCopie(copie('seul.txt').id))).toBe('ok')
  expect(blocs()).toHaveLength(1)
  expect(faux.requetes).toEqual([])
})

it('« Retirer de Cartable » ne touche pas au Nextcloud', async () => {
  const { faux } = banc
  await ajouter('Cours')
  const avant = faux.arbre()
  faux.requetes.length = 0
  expect(code(await banc.s.retirerCopie(copie('Cours', 'Maths').id))).toBe('interdit')
  expect(code(await banc.s.retirerCopie(copie('Cours').id))).toBe('ok')
  expect(blocs()).toEqual([])
  expect(faux.requetes).toEqual([])
  expect(faux.arbre()).toEqual(avant)
})

it('téléchargement coupé : ce qui est arrivé reste, le reste attend un clic', async () => {
  const { faux } = banc
  await ajouter('seul.txt')
  faux.poser('seul.txt', 'seul v2')
  faux.pannes.push({ methode: 'GET', couper: 'apres' })
  await mettreAJour(null)
  expect(banc.s.copies.etat().erreur).toMatchObject({ code: 'injoignable' })
  expect(copie('seul.txt').etat).toBe('nouvelle-version')
  expect(await lire('seul.txt')).toBe('seul')

  const cours = (await element('Cours')).id
  faux.pannes.push({ methode: 'GET', motif: /a\.pdf/, couper: 'avant' })
  valeur(await banc.s.ajouterCopie(cours))
  await banc.s.copies.attendre()
  expect(copie('Cours').bilan.absents).toBe(1)
  relancer()
  const n = telecharges()
  await banc.s.verifierCopies()
  expect(copie('Cours').bilan.absents).toBe(1)
  expect(telecharges()).toBe(n)
  await mettreAJour(copie('Cours').id)
  expect(copie('Cours').bilan.absents).toBe(0)
  expect(readdirSync(copies()).some((f) => f.endsWith('.tmp'))).toBe(false)
})

it('plus de 500 Mo (seuil abaissé) : confirmation ; plus de 5 Go ou disque plein : refus, copies intactes', async () => {
  await ajouter('seul.txt')
  banc.faux.poser('moyen.bin', Buffer.alloc(6000))
  banc.faux.poser('enorme.bin', Buffer.alloc(21_000))
  const id = (await element('moyen.bin')).id
  const demander = async (jeton?: string): Promise<string> => {
    const r = valeur(await banc.s.ajouterCopie(id, jeton))
    expect(r).toMatchObject({ type: 'a-confirmer', taille: 6000 })
    return r.type === 'a-confirmer' ? r.jeton : ''
  }
  const jeton = await demander()
  expect(banc.s.copies.etat()).toMatchObject({ elements: 1, tache: null })
  expect(code(await banc.s.ajouterCopie((await element('enorme.bin')).id))).toBe('trop_gros')
  banc.libre = 1000
  expect(code(await banc.s.ajouterCopie(id, jeton))).toBe('place')
  banc.libre = 1e12
  expect(await lire('seul.txt')).toBe('seul')
  expect(blocs()).toHaveLength(1)
  // Un jeton déjà présenté ne vaut plus rien.
  const suivant = await demander(jeton)
  expect(valeur(await banc.s.ajouterCopie(id, suivant))).toEqual({ type: 'lance' })
  await banc.s.copies.attendre()
  expect(copie('moyen.bin').etat).toBe('a-jour')
})

it('clé illisible : signalée, rien n’est effacé, « Télécharger à nouveau » au clic', async () => {
  await ajouter('Cours')
  const anciens = blocs()
  writeFileSync(join(copies(), 'cle.chiffre'), 'abîmée')
  relancer()
  expect(banc.s.copies.etat()).toMatchObject({ stockage: 'cle-illisible', bilan: { illisibles: 2 } })
  await banc.s.verifierCopies()
  expect(blocs()).toEqual(anciens)
  expect(code(await banc.s.enregistrerCopie(copie('Cours', 'a.pdf').id))).toBe('disque')
  await mettreAJour(null)
  expect(banc.s.copies.etat()).toMatchObject({ stockage: 'ok', bilan: { illisibles: 0 } })
  expect(await lire('Cours', 'Maths', 'secret Dupont.txt')).toBe('Contrôle de M. Dupont')
  expect(readdirSync(copies()).some((f) => f.startsWith('cle.chiffre.illisible-'))).toBe(true)
})

it('liste illisible : rien n’est effacé ni réécrit tant que Louis ne choisit pas de recommencer', async () => {
  await ajouter('Cours')
  const index = join(copies(), 'index.chiffre')
  for (const contenu of [Buffer.from('abîmé'), sceller('{"version":1,"compte":null,"verification":null,"racines":[{"chemin":[".."]}]}')]) {
    writeFileSync(index, contenu)
    relancer()
    expect(banc.s.copies.etat().stockage).toBe('index-illisible')
    await banc.s.verifierCopies()
    expect(code(await banc.s.ajouterCopie((await element('seul.txt')).id))).toBe('disque')
    expect(readFileSync(index).equals(contenu)).toBe(true)
    expect(blocs()).toHaveLength(2)
  }
  expect(code(await banc.s.recommencerCopies())).toBe('ok')
  await ajouter('seul.txt')
  expect(code(await banc.s.recommencerCopies())).toBe('interdit')
})

it('copie abîmée sur le disque : signalée à l’ouverture, gardée, retéléchargeable', async () => {
  await ajouter('seul.txt')
  const bloc = join(copies(), blocs()[0])
  const octets = readFileSync(bloc)
  octets[octets.length - 1] ^= 1
  writeFileSync(bloc, octets)
  banc.destination = join(banc.dossier, 'x.txt')
  expect(code(await banc.s.enregistrerCopie(copie('seul.txt').id))).toBe('disque')
  expect(existsSync(banc.destination)).toBe(false)
  expect(copie('seul.txt').etat).toBe('illisible')
  expect(existsSync(bloc)).toBe(true)
  await mettreAJour(copie('seul.txt').id)
  expect(await lire('seul.txt')).toBe('seul')
})

it('renommé depuis Cartable : la copie suit, sans nouveau téléchargement', async () => {
  await ajouter('Cours')
  const n = telecharges()
  valeur(await banc.s.renommer((await element('Cours')).id, 'Lycée'))
  valeur(await banc.s.renommer((await element('Lycée/a.pdf')).id, 'b.pdf'))
  await banc.s.verifierCopies()
  expect(copie('Lycée').bilan).toMatchObject({ supprimes: 0, nouveaux: 0, nouvellesVersions: 0 })
  expect(copie('Lycée', 'b.pdf').etat).toBe('a-jour')
  expect(telecharges()).toBe(n)
})

it('annuler un téléchargement ; une seule tâche à la fois', async () => {
  const { faux, s } = banc
  for (let i = 0; i < 5; i++) faux.poser(`Lot/${i}.txt`, 'x')
  const lot = (await element('Lot')).id
  const seul = (await element('seul.txt')).id
  faux.pannes.push({ methode: 'GET', motif: /2\.txt/, faire: () => s.copies.annuler() })
  valeur(await s.ajouterCopie(lot))
  expect(copie('Lot').enCours).toBe(true)
  expect(code(await s.ajouterCopie(seul))).toBe('occupe')
  expect(code(await s.retirerCopie(copie('Lot').id))).toBe('occupe')
  await s.copies.attendre()
  expect(copie('Lot')).toMatchObject({ copies: 2, enCours: false, bilan: { absents: 3 } })
  expect(s.copies.etat().erreur).toBeNull()
})

it('autre compte : les anciennes copies se lisent, mais ne sont ni vérifiées ni mélangées', async () => {
  await ajouter('seul.txt')
  const { faux } = banc
  writeFileSync(join(banc.dossier, 'nextcloud-connexion.chiffre'), sceller(JSON.stringify({ adresse: faux.base, version: null, compte: { ...faux.compte, uid: 'autre' } })))
  relancer()
  expect(banc.s.copies.etat().autreCompte).toBe(true)
  faux.requetes.length = 0
  await banc.s.verifierCopies()
  expect(faux.requetes).toEqual([])
  expect(await lire('seul.txt')).toBe('seul')
  expect(code(await banc.s.mettreAJourCopie(null))).toBe('interdit')
})
