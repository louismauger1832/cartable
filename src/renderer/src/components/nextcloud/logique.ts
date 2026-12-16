/** Cloud, côté rendu : phrases et tri (logique pure, testée). */
import { aTelecharger, type Filets, type Bilan, type EtatCopie, type EtatEnvoi, type TacheCopies } from '../../../../shared/nextcloud'
import { formaterTaille } from '../drive/logique'

const noms = new Intl.Collator('fr', { numeric: true, sensitivity: 'base' })

/** Dossiers d'abord, puis par nom (« TP 2 » avant « TP 10 »). */
export function trier<T extends { nom: string; dossier: boolean }>(elements: readonly T[]): T[] {
  return [...elements].sort((a, b) => Number(b.dossier) - Number(a.dossier) || noms.compare(a.nom, b.nom))
}

/** Texte imposé quand rien ne permet de récupérer l'ancien fichier (le serveur de Louis n'a aucune sauvegarde). */
export const DEFINITIF = 'Définitif : ton Nextcloud n’a ni corbeille ni versions, et il n’existe aucune sauvegarde.'

/**
 * Ce que devient l'ancien fichier, dit AVANT l'action. `corbeille` : supprimé (suppression, ou « Remplacer » qui met l'ancien de
 * côté puis le supprime) ; `ecrase` : écrasé par un envoi, seules les versions du fichier le gardent.
 */
export function sortAncien(filets: Filets, voie: 'corbeille' | 'ecrase'): { definitif: boolean; texte: string } {
  if (!filets.corbeille && !filets.versions) return { definitif: true, texte: DEFINITIF }
  if (voie === 'corbeille') {
    return filets.corbeille
      ? { definitif: false, texte: 'L’ancien ira normalement dans la corbeille de ton Nextcloud, qui ne le garde qu’un temps limité (et pas s’il est trop gros pour elle).' }
      : { definitif: true, texte: 'Définitif : ton Nextcloud n’a pas de corbeille, et il n’existe aucune sauvegarde.' }
  }
  return filets.versions
    ? { definitif: false, texte: 'L’ancienne version restera normalement dans les versions du fichier, pour un temps limité.' }
    : { definitif: true, texte: 'Définitif : l’ancienne version est écrasée sans passer par la corbeille, ton Nextcloud n’a pas de versions, et il n’existe aucune sauvegarde.' }
}

const pl = (n: number, un: string, plusieurs: string): string => `${n} ${n > 1 ? plusieurs : un}`

/** « 2 nouvelles versions, 1 nouvel élément » ; vide s'il n'y a rien à télécharger. */
export function phraseATelecharger(b: Bilan): string {
  return [
    b.nouvellesVersions && pl(b.nouvellesVersions, 'nouvelle version', 'nouvelles versions'),
    b.nouveaux && pl(b.nouveaux, 'nouvel élément', 'nouveaux éléments'),
    b.absents && pl(b.absents, 'fichier non téléchargé', 'fichiers non téléchargés'),
    b.illisibles && pl(b.illisibles, 'copie illisible', 'copies illisibles')
  ]
    .filter(Boolean)
    .join(', ')
}

export interface Etiquette {
  texte: string
  ton: 'ok' | 'attente' | 'alerte'
  titre?: string
}

const ETATS: Record<EtatCopie, Etiquette> = {
  'a-jour': { texte: 'Hors ligne', ton: 'ok', titre: 'Lisible sans connexion' },
  'nouvelle-version': { texte: 'Nouvelle version', ton: 'attente', titre: 'Ta copie est l’ancienne version : choisis « Mettre à jour » pour la remplacer' },
  supprime: { texte: 'Supprimé du Nextcloud', ton: 'alerte', titre: 'Ta copie est gardée sur ce PC' },
  absent: { texte: 'Pas téléchargé', ton: 'attente', titre: 'Choisis « Télécharger » pour l’avoir hors ligne' },
  illisible: { texte: 'Copie illisible', ton: 'alerte', titre: 'Choisis « Télécharger à nouveau »' }
}

/** Étiquette d'une ligne de « Mes fichiers » ; un dossier résume tout son contenu. */
export function etiquette(e: { dossier: boolean; etat: EtatCopie; bilan: Bilan; enCours: boolean; homonyme: boolean }): Etiquette {
  if (e.enCours) return { texte: 'Mise à jour en cours…', ton: 'attente' }
  if (e.homonyme) {
    return { texte: 'Ancien : supprimé du Nextcloud', ton: 'alerte', titre: 'Un autre élément porte maintenant ce nom sur ton Nextcloud. Cette copie est celle de l’ancien : elle est gardée sur ce PC.' }
  }
  if (!e.dossier || e.etat === 'supprime') return ETATS[e.etat]
  const attente = phraseATelecharger(e.bilan)
  if (attente) return { texte: attente, ton: e.bilan.illisibles ? 'alerte' : 'attente' }
  const { supprimes } = e.bilan
  if (supprimes) {
    return { texte: pl(supprimes, 'élément supprimé du Nextcloud', 'éléments supprimés du Nextcloud'), ton: 'alerte', titre: 'Tes copies sont gardées sur ce PC' }
  }
  return ETATS['a-jour']
}

/** Libellé du bouton de mise à jour, ou null s'il n'y a rien à télécharger. */
export function actionMiseAJour(e: { etat: EtatCopie; bilan: Bilan }): string | null {
  const n = aTelecharger(e.bilan)
  if (e.etat === 'supprime' || n === 0) return null
  if (e.bilan.illisibles === n) return 'Télécharger à nouveau'
  return e.bilan.absents === n ? 'Télécharger' : 'Mettre à jour'
}

/** Avancement entre 0 et 1 : en octets, ou en fichiers quand ils sont tous vides. */
export function fraction(faits: number, total: number, octets: number, octetsTotal: number): number {
  const f = octetsTotal > 0 ? octets / octetsTotal : total > 0 ? faits / total : 0
  return Math.min(1, Math.max(0, f))
}

export function phraseTache(t: TacheCopies): string {
  if (t.analyse) return 'Lecture de la liste des fichiers…'
  return `${t.faits} sur ${t.total} · ${formaterTaille(t.octets)} sur ${formaterTaille(t.octetsTotal)}`
}

export function phraseEnvoi(e: EtatEnvoi): string {
  const { faits, total, ignores, remplaces } = e.fichiers
  const envoyes = pl(faits, 'fichier envoyé', 'fichiers envoyés')
  const suite = [remplaces && `${pl(remplaces, 'a remplacé', 'ont remplacé')} l’ancien`, ignores && pl(ignores, 'ignoré', 'ignorés'), e.liensIgnores && pl(e.liensIgnores, 'lien non suivi', 'liens non suivis')].filter(Boolean).join(', ')
  const fin = suite ? ` (${suite})` : ''
  switch (e.phase) {
    case 'attente':
      return 'En attente de l’envoi précédent'
    case 'preparation':
      return 'Lecture des fichiers…'
    case 'conflit':
      return 'En pause : ta réponse est attendue'
    case 'envoi':
      if (e.finalisation) return 'Finalisation : ton Nextcloud met le fichier en place, cette étape ne se coupe pas…'
      return `${faits} sur ${total} · ${formaterTaille(e.octets.faits)} sur ${formaterTaille(e.octets.total)}`
    case 'termine':
      return total === 0 && !suite ? 'Envoyé' : `${envoyes}${fin}`
    case 'annule':
      if (faits === 0) return e.incertains ? 'Annulé, mais un fichier était en cours : vérifie ci-dessous' : `Annulé, aucun fichier envoyé${fin}`
      return `Annulé, ${pl(faits, 'fichier était déjà arrivé', 'fichiers étaient déjà arrivés')}${fin}`
    case 'echec':
      return e.nbEchecs > 0 ? `${pl(e.nbEchecs, 'élément non envoyé', 'éléments non envoyés')}, ${envoyes}${fin}` : 'Rien n’a été envoyé'
  }
}
