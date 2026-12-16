/**
 * « Remplacer » sans jamais perdre l'ancien fichier (testé contre un faux serveur). Sert au renommage, au déplacement ET à l'envoi
 * depuis le PC. WebDAV sait écraser, mais l'ancien contenu disparaît alors sans passer par la corbeille. Ici :
 *   1. l'ancien est mis de côté sous un nom libre, dans le même dossier ;
 *   2. le nouveau prend sa place ;
 *   3. l'ancien est supprimé (corbeille du Nextcloud si elle est active).
 * Chaque étape porte `Overwrite: F` (ou `If-None-Match: *`) et la version attendue. Après un échec, les emplacements sont relus,
 * l'un après l'autre (le serveur de Louis est faible) : l'ancien est remis en place si c'est sans risque, sinon Louis apprend où
 * il se trouve. Rien n'est affirmé sans cette relecture.
 */
import { avecSuffixe, nomLibre, type Chemin } from './chemins'
import type { ClientNextcloud, Infos } from './client'
import { ErreurNextcloud, versErreur } from './erreurs'

/** Même élément, d'après son numéro Nextcloud (gardé quand il est renommé ou déplacé). */
export function est(i: Infos | null, attendu: Infos): boolean {
  return i !== null && i.fileId !== null && i.fileId === attendu.fileId
}

/** La mise de côté est possible : numéro et version connus, et droit de renommer. */
export function miseDeCotePossible(ancien: Infos): boolean {
  return !ancien.dossier && ancien.fileId !== null && ancien.etag !== null && (ancien.permissions === null || /[NV]/.test(ancien.permissions))
}

export interface Nouveau {
  /** Nom à afficher. */
  nom: string
  /** Met le nouveau à la place libérée, sans pouvoir écraser (déplacement `Overwrite: F`, envoi `If-None-Match: *`). */
  poser(): Promise<void>
  /** Ce qui est à cette place est bien le nouveau. */
  estIci(i: Infos | null): boolean
  /** Renommage ou déplacement : l'élément d'origine, qui doit rester où il est tant qu'il n'a pas pris la place. */
  source?: Infos
}

/**
 * Remplace `ancien` (à `vers`) par `nouveau`. Renvoie une précision à afficher après une réussite (ancien resté de côté), ou null.
 * Échec avant toute modification : l'erreur garde son statut (un 412 fait reposer la question). Après : plus de statut, et le
 * détail dit où est chaque fichier.
 */
export async function remplacerEnMettantDeCote(client: ClientNextcloud, ancien: Infos, vers: Chemin, nouveau: Nouveau): Promise<string | null> {
  if (!miseDeCotePossible(ancien)) throw new ErreurNextcloud('interdit')
  await client.exigerInchange(ancien)
  const dossier = vers.slice(0, -1)
  const nom = vers[vers.length - 1]
  const pris = (await client.lister(dossier)).enfants.map((i) => i.nom)
  const voulu = avecSuffixe(nom, ' (ancienne version)')
  const nomCote = pris.some((n) => n.toLowerCase() === voulu.toLowerCase()) ? nomLibre(voulu, pris) : voulu
  const cote = [...dossier, nomCote]
  const ou = `dans le même dossier, sous le nom « ${nomCote} »`
  const { source } = nouveau

  interface Constat {
    source: Infos | null | undefined
    place: Infos | null
    cote: Infos | null
  }
  /** Relit les emplacements, une requête à la fois. Null si le serveur ne répond pas. */
  const relire = async (e: ErreurNextcloud): Promise<Constat | null> => {
    await client.laisserFinir(e)
    try {
      const place = await client.infosOuNull(vers)
      const misDeCote = await client.infosOuNull(cote)
      return { source: source ? await client.infosOuNull(source.chemin) : undefined, place, cote: misDeCote }
    } catch {
      return null
    }
  }
  const sourceIntacte = (c: Constat): boolean => !source || est(c.source ?? null, source)
  const raconter = (c: Constat | null): string => {
    if (!c) return `Cartable n’a pas pu vérifier la suite. Regarde sur ton Nextcloud : l’ancien « ${nom} » est peut-être ${ou}.`
    if (sourceIntacte(c) && est(c.place, ancien) && !c.cote) return source ? 'Vérifié : les deux fichiers sont à leur place.' : 'Vérifié : l’ancienne version est toujours à sa place.'
    const autre = c.place && !est(c.place, ancien) && !nouveau.estIci(c.place)
    return [
      est(c.cote, ancien) ? `L’ancien « ${nom} » se trouve ${ou}.` : est(c.place, ancien) ? `L’ancien « ${nom} » est à sa place.` : `L’ancien « ${nom} » est introuvable : regarde sur ton Nextcloud.`,
      nouveau.estIci(c.place)
        ? `« ${nouveau.nom} » est en place.`
        : source
          ? est(c.source ?? null, source)
            ? `« ${nouveau.nom} » n’a pas bougé.`
            : `« ${nouveau.nom} » est introuvable : vérifie sur ton Nextcloud.`
          : `La nouvelle version n’est pas arrivée.`,
      autre ? `Un autre fichier « ${nom} » est arrivé entre-temps : il n’a pas été touché.` : ''
    ]
      .filter(Boolean)
      .join(' ')
  }
  // Avant toute modification : le statut est gardé. Après : le détail compte plus que le code.
  const echec = (e: ErreurNextcloud, detail: string, avantModification = false): ErreurNextcloud =>
    new ErreurNextcloud(e.code, { titre: e.titre, statut: avantModification ? e.statut : undefined, detail })

  // 1. L'ancien de côté.
  try {
    await client.deplacer(ancien, cote)
  } catch (err) {
    const e = versErreur(err)
    const c = await relire(e)
    const intact = c !== null && est(c.place, ancien) && !c.cote && sourceIntacte(c)
    // Fait malgré l'erreur (réponse perdue) : on continue. Sinon on s'arrête là.
    if (!c || !est(c.cote, ancien) || c.place || !sourceIntacte(c)) throw echec(e, raconter(c), intact)
  }

  // 2. Le nouveau à sa place.
  try {
    await nouveau.poser()
  } catch (err) {
    const e = versErreur(err)
    const c = await relire(e)
    if (!c || !nouveau.estIci(c.place)) {
      // Place libre et ancien retrouvé : il revient, toujours sans pouvoir écraser quoi que ce soit.
      if (c?.cote && est(c.cote, ancien) && !c.place && sourceIntacte(c)) await client.deplacer(c.cote, vers).catch(() => undefined)
      throw echec(e, raconter(await relire(e)))
    }
  }

  // 3. L'ancien supprimé (corbeille si elle existe) : seulement s'il n'a pas changé pendant ce temps.
  try {
    const actuel = await client.infos(cote)
    if (!est(actuel, ancien) || actuel.taille !== ancien.taille || actuel.modifie !== ancien.modifie) throw new ErreurNextcloud('modifie')
    await client.supprimer(actuel)
    return null
  } catch (err) {
    await client.laisserFinir(versErreur(err))
    const reste = await client.infosOuNull(cote).catch(() => undefined)
    if (reste === null) return null
    return `L’ancien fichier n’a pas pu être supprimé : il est ${reste ? '' : 'peut-être encore '}${ou}.`
  }
}

/** « Remplacer » en renommant ou en déplaçant `vu` sur `ancien`. */
export function remplacerEnDeplacant(client: ClientNextcloud, vu: Infos, vers: Chemin, ancien: Infos): Promise<string | null> {
  if (vu.dossier || !vu.fileId) throw new ErreurNextcloud('interdit')
  return (async () => {
    // Les deux sont toujours ceux que Louis a vus : rien n'a encore été touché.
    await client.exigerInchange(vu)
    return remplacerEnMettantDeCote(client, ancien, vers, { nom: vu.nom, source: vu, poser: () => client.deplacer(vu, vers), estIci: (i) => est(i, vu) })
  })()
}
