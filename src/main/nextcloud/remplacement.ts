/**
 * « Remplacer » en renommant ou en déplaçant (testé contre un faux serveur). WebDAV sait écraser, mais le serveur supprime alors
 * l'ancien fichier AVANT de déplacer le nouveau : un échec entre les deux fait disparaître l'ancien. Ici :
 *   1. l'ancien est mis de côté sous un nom libre, dans le même dossier ;
 *   2. le nouveau prend sa place ;
 *   3. l'ancien est supprimé (corbeille du Nextcloud si elle est active).
 * Chaque étape porte `Overwrite: F` et la version attendue. Après un échec, les trois emplacements sont relus : l'ancien est
 * remis en place si c'est sans risque, sinon Louis apprend où il se trouve. Rien n'est affirmé sans cette relecture.
 */
import { avecSuffixe, nomLibre, type Chemin } from './chemins'
import type { ClientNextcloud, Infos } from './client'
import { ErreurNextcloud, versErreur } from './erreurs'

interface Constat {
  source: Infos | null
  place: Infos | null
  cote: Infos | null
}

/** Même élément, d'après son numéro Nextcloud (gardé quand il est renommé ou déplacé). */
export function est(i: Infos | null, attendu: Infos): boolean {
  return i !== null && i.fileId !== null && i.fileId === attendu.fileId
}

/** Renvoie une précision à afficher après un remplacement réussi (ancien fichier resté de côté), ou null. */
export async function remplacerEnDeplacant(client: ClientNextcloud, vu: Infos, vers: Chemin, ancien: Infos): Promise<string | null> {
  if (vu.dossier || ancien.dossier || !vu.fileId || !ancien.fileId) throw new ErreurNextcloud('interdit')
  // Les deux sont toujours ceux que Louis a vus : rien n'a encore été touché.
  await client.exigerInchange(vu)
  await client.exigerInchange(ancien)
  const dossier = vers.slice(0, -1)
  const nom = vers[vers.length - 1]
  const pris = (await client.lister(dossier)).enfants.map((i) => i.nom)
  const voulu = avecSuffixe(nom, ' (ancienne version)')
  const nomCote = pris.some((n) => n.toLowerCase() === voulu.toLowerCase()) ? nomLibre(voulu, pris) : voulu
  const cote = [...dossier, nomCote]
  const ou = `dans le même dossier, sous le nom « ${nomCote} »`

  const relire = async (e: ErreurNextcloud): Promise<Constat | null> => {
    await client.laisserFinir(e)
    try {
      const [source, place, misDeCote] = await Promise.all([client.infosOuNull(vu.chemin), client.infosOuNull(vers), client.infosOuNull(cote)])
      return { source, place, cote: misDeCote }
    } catch {
      return null
    }
  }
  const echec = (e: ErreurNextcloud, detail: string): ErreurNextcloud => new ErreurNextcloud(e.code, { titre: e.titre, statut: e.statut, detail })
  const intacts = 'Vérifié : les deux fichiers sont à leur place.'
  const raconter = (c: Constat | null): string => {
    if (!c) return `Cartable n’a pas pu vérifier la suite. Regarde sur ton Nextcloud : l’ancien « ${nom} » est peut-être ${ou}.`
    if (est(c.source, vu) && est(c.place, ancien)) return intacts
    return [
      est(c.cote, ancien) ? `L’ancien « ${nom} » se trouve ${ou}.` : est(c.place, ancien) ? `L’ancien « ${nom} » est à sa place.` : `L’ancien « ${nom} » est introuvable : regarde la corbeille de ton Nextcloud.`,
      est(c.source, vu) ? `« ${vu.nom} » n’a pas bougé.` : est(c.place, vu) ? `« ${vu.nom} » a pris sa place.` : `« ${vu.nom} » est introuvable : regarde sur ton Nextcloud.`,
      c.place && !est(c.place, ancien) && !est(c.place, vu) ? `Un autre fichier « ${nom} » est arrivé entre-temps : il n’a pas été touché.` : ''
    ]
      .filter(Boolean)
      .join(' ')
  }

  // 1. L'ancien de côté.
  try {
    await client.deplacer(ancien, cote)
  } catch (err) {
    const e = versErreur(err)
    const c = await relire(e)
    // Fait malgré l'erreur (réponse perdue) : on continue. Sinon on s'arrête là.
    if (!c || !est(c.cote, ancien) || c.place || !est(c.source, vu)) throw echec(e, raconter(c))
  }

  // 2. Le nouveau à sa place.
  try {
    await client.deplacer(vu, vers)
  } catch (err) {
    const e = versErreur(err)
    const c = await relire(e)
    if (!c || !est(c.place, vu)) {
      // Place libre et ancien retrouvé : il revient, toujours sans pouvoir écraser quoi que ce soit.
      if (c?.cote && est(c.cote, ancien) && !c.place && est(c.source, vu)) await client.deplacer(c.cote, vers).catch(() => undefined)
      throw echec(e, raconter(await relire(e)))
    }
  }

  // 3. L'ancien à la corbeille : seulement s'il n'a pas changé pendant ce temps.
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
