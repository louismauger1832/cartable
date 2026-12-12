import type { DonneesCours, Devoir, Support, Theme } from '../../shared/cours'
import {
  analyserClasses,
  analyserDevoirs,
  analyserProfesseurs,
  analyserSupports,
  analyserThemes,
  indexerRendus,
  type ClasseBrute,
  type DevoirBrut,
  type ProfesseurBrut,
  type RenduBrut,
  type SupportBrut,
  type ThemeBrut
} from './analyse'
import { attribuerCouleurs, couleurDe } from './couleurs'

/**
 * Récupération complète de Classroom (testée avec un faux client) : classes actives de l'élève, puis pour chaque
 * classe ses thèmes, devoirs, supports de cours et rendus (`userId=me`), pages suivies jusqu'au bout.
 * Une catégorie qui échoue pour une classe garde les données précédentes (cache) et produit un avertissement ;
 * seule la liste des classes est indispensable.
 * Professeurs : `courses.teachers.list` seulement (jamais la liste des élèves), limité à l'identifiant et au nom.
 */

export const API_CLASSROOM = 'https://classroom.googleapis.com/v1'
/** Garde-fou contre une pagination sans fin. */
const PAGES_MAX = 30
/** Requêtes simultanées vers Google (quota par utilisateur). */
const PARALLELE_MAX = 4

export type RequeteJson = <T>(url: string) => Promise<T>

export interface ResultatRecuperation {
  donnees: DonneesCours
  couleurs: Record<string, number>
  avertissements: string[]
}

/** Pause avant le nouvel essai après un 429 (premier lancement : ~25 requêtes partent presque ensemble). */
export const PAUSE_QUOTA_MS = 1500
const pauseReelle = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

function estQuota(e: unknown): boolean {
  return !!e && typeof e === 'object' && (e as { code?: unknown }).code === 'quota'
}

/** Une requête, avec un seul nouvel essai après une courte pause si Google répond « trop de requêtes » (429). */
export async function avecReessaiQuota<T>(f: () => Promise<T>, pause: (ms: number) => Promise<void> = pauseReelle): Promise<T> {
  try {
    return await f()
  } catch (e) {
    if (!estQuota(e)) throw e
    await pause(PAUSE_QUOTA_MS)
    return f()
  }
}

/** Lit toutes les pages d'une liste Classroom (`pageToken` / `nextPageToken`). */
export async function listerTout<T>(
  requete: RequeteJson,
  url: string,
  cle: string,
  pause?: (ms: number) => Promise<void>
): Promise<T[]> {
  const elements: T[] = []
  let jeton: string | undefined
  for (let page = 0; page < PAGES_MAX; page++) {
    const u = new URL(url)
    if (jeton) u.searchParams.set('pageToken', jeton)
    const r = await avecReessaiQuota(() => requete<Record<string, unknown>>(u.href), pause)
    const liste = r?.[cle]
    if (Array.isArray(liste)) elements.push(...(liste as T[]))
    const suivant = r?.['nextPageToken']
    if (typeof suivant !== 'string' || !suivant) break
    jeton = suivant
  }
  return elements
}

/** Exécute les tâches avec au plus `limite` en même temps, dans l'ordre. */
export async function enParallele<T>(taches: ReadonlyArray<() => Promise<T>>, limite: number): Promise<PromiseSettledResult<T>[]> {
  const resultats: PromiseSettledResult<T>[] = new Array(taches.length)
  let suivante = 0
  const ouvrier = async (): Promise<void> => {
    while (suivante < taches.length) {
      const i = suivante++
      try {
        resultats[i] = { status: 'fulfilled', value: await taches[i]() }
      } catch (e) {
        resultats[i] = { status: 'rejected', reason: e }
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limite, taches.length) }, ouvrier))
  return resultats
}

function messageErreur(e: unknown): string {
  if (e && typeof e === 'object' && 'titre' in e && typeof (e as { titre: unknown }).titre === 'string') return (e as { titre: string }).titre
  return e instanceof Error ? e.message : String(e)
}

/** Réponse réduite au strict nécessaire : ni adresse, ni photo. */
const CHAMPS_PROFESSEURS = 'nextPageToken,teachers(userId,profile(name))'

/** Accès refusé (portée décochée, blocage du lycée) : pas de nom. Les autres échecs sont passagers. */
function accesRefuse(e: unknown): boolean {
  const code = e && typeof e === 'object' ? (e as { code?: unknown }).code : undefined
  return code === 'portee' || code === 'permission' || code === 'api_bloquee_admin'
}

const LIBELLES = {
  themes: 'rubriques',
  devoirs: 'travaux et devoirs',
  supports: 'supports de cours',
  rendus: 'état des rendus'
} as const

export async function recupererCours(
  requete: RequeteJson,
  precedent: { donnees: DonneesCours | null; couleurs: Record<string, number> }
): Promise<ResultatRecuperation> {
  const enc = encodeURIComponent
  const classesBrutes = await listerTout<ClasseBrute>(
    requete,
    `${API_CLASSROOM}/courses?courseStates=ACTIVE&studentId=me&pageSize=100`,
    'courses'
  )
  // Couleurs : classes actives seulement (une classe archivée ne doit pas prendre une couleur).
  const ids = classesBrutes
    .filter((c) => typeof c?.id === 'string' && c.id && (c.courseState === undefined || c.courseState === 'ACTIVE'))
    .map((c) => c.id as string)
  const couleurs = attribuerCouleurs(ids, precedent.couleurs)
  const matieres = analyserClasses(classesBrutes, (id) => couleurDe(couleurs[id] ?? 0))

  const avertissements: string[] = []
  const ancien = precedent.donnees
  const devoirs: Devoir[] = []
  const supports: Support[] = []
  const themes: Theme[] = []

  // 4 listes par classe, toutes classes confondues dans la même file (au plus PARALLELE_MAX à la fois).
  const taches: Array<() => Promise<unknown[]>> = []
  for (const m of matieres) {
    const base = `${API_CLASSROOM}/courses/${enc(m.id)}`
    taches.push(
      () => listerTout<ThemeBrut>(requete, `${base}/topics?pageSize=100`, 'topic'),
      () => listerTout<DevoirBrut>(requete, `${base}/courseWork?pageSize=100`, 'courseWork'),
      () => listerTout<SupportBrut>(requete, `${base}/courseWorkMaterials?pageSize=100`, 'courseWorkMaterial'),
      () => listerTout<RenduBrut>(requete, `${base}/courseWork/-/studentSubmissions?userId=me&pageSize=100`, 'studentSubmissions')
    )
  }
  // Après les listes indispensables, dans la même file : le nom des professeurs.
  const nbListes = taches.length
  for (const m of matieres) {
    const url = `${API_CLASSROOM}/courses/${enc(m.id)}/teachers?pageSize=100&fields=${enc(CHAMPS_PROFESSEURS)}`
    taches.push(() => listerTout<ProfesseurBrut>(requete, url, 'teachers'))
  }
  const tous = await enParallele(taches, PARALLELE_MAX)
  const resultats = tous.slice(0, nbListes)
  const proprietaires = new Map(classesBrutes.map((c) => [c?.id, c?.ownerId]))

  // Si absolument tout a échoué (réseau coupé en cours de route, jeton révoqué…), c'est une erreur globale.
  if (resultats.length > 0 && resultats.every((r) => r.status === 'rejected')) {
    throw (resultats[0] as PromiseRejectedResult).reason
  }

  matieres.forEach((m, i) => {
    // Facultatif : un échec ne produit ni erreur ni avertissement. Panne passagère → noms déjà connus.
    const rProfs = tous[nbListes + i]
    if (rProfs.status === 'fulfilled') m.professeurs = analyserProfesseurs(rProfs.value, proprietaires.get(m.id))
    else if (!accesRefuse(rProfs.reason)) m.professeurs = ancien?.matieres.find((x) => x.id === m.id)?.professeurs ?? []

    const [rThemes, rDevoirs, rSupports, rRendus] = resultats.slice(i * 4, i * 4 + 4)
    const echec = (r: PromiseSettledResult<unknown[]> | undefined, quoi: keyof typeof LIBELLES): boolean => {
      if (r?.status !== 'rejected') return false
      avertissements.push(`${m.nom} : ${LIBELLES[quoi]} pas à jour (${messageErreur(r.reason)})`)
      return true
    }

    if (echec(rThemes, 'themes')) themes.push(...(ancien?.themes.filter((t) => t.matiereId === m.id) ?? []))
    else themes.push(...analyserThemes((rThemes as PromiseFulfilledResult<unknown[]>).value, m.id))

    const rendusEchec = echec(rRendus, 'rendus')
    if (echec(rDevoirs, 'devoirs')) {
      devoirs.push(...(ancien?.devoirs.filter((d) => d.matiereId === m.id) ?? []))
    } else {
      let rendus = indexerRendus(rendusEchec ? [] : (rRendus as PromiseFulfilledResult<unknown[]>).value)
      if (rendusEchec && ancien) {
        // Rendus inaccessibles : on reprend l'état connu de chaque devoir.
        rendus = new Map(ancien.devoirs.filter((d) => d.matiereId === m.id && d.rendu).map((d) => [d.id, d.rendu!]))
      }
      devoirs.push(...analyserDevoirs((rDevoirs as PromiseFulfilledResult<unknown[]>).value, m.id, rendus))
    }

    if (echec(rSupports, 'supports')) supports.push(...(ancien?.supports.filter((s) => s.matiereId === m.id) ?? []))
    else supports.push(...analyserSupports((rSupports as PromiseFulfilledResult<unknown[]>).value, m.id))
  })

  return { donnees: { matieres, devoirs, supports, themes }, couleurs, avertissements }
}
