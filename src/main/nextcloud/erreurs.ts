/** Erreurs du Nextcloud : un code, un message lisible (tutoiement). Jamais d'adresse, de chemin ni de mot de passe dedans. */
import type { CodeErreurNextcloud, ErreurNextcloudAffichee } from '../../shared/nextcloud'
import { codeNextcloud } from '../../shared/codes'
import { signalerCode } from '../codes'

const MESSAGES: Record<CodeErreurNextcloud, { titre: string; detail?: string }> = {
  adresse: { titre: 'Adresse refusée' },
  non_connecte: { titre: 'Nextcloud n’est pas connecté', detail: 'Connecte-le dans Paramètres → Connecteurs.' },
  reconnexion: { titre: 'Reconnecte ton Nextcloud', detail: 'Le mot de passe d’application de Cartable n’est plus accepté (Paramètres → Connecteurs).' },
  injoignable: { titre: 'Ton Nextcloud ne répond pas', detail: 'Serveur éteint, ou connexion coupée.' },
  certificat: { titre: 'Certificat https refusé', detail: 'Windows ne reconnaît pas le certificat de ton Nextcloud : Cartable n’envoie rien.' },
  redirection: { titre: 'Ton Nextcloud renvoie vers une autre adresse', detail: 'Cartable ne suit pas les redirections : saisis l’adresse finale.' },
  origine: {
    titre: 'Ton Nextcloud annonce une autre adresse que celle saisie',
    detail: 'Saisis l’adresse exacte, ou corrige « overwriteprotocol » et « overwritehost » dans la configuration du Nextcloud.'
  },
  maintenance: { titre: 'Ton Nextcloud est en maintenance', detail: 'Réessaie plus tard.' },
  interdit: { titre: 'Le Nextcloud refuse cette action', detail: 'Droits insuffisants, ou nom interdit.' },
  introuvable: { titre: 'Élément introuvable sur le Nextcloud', detail: 'Il a peut-être été déplacé ou supprimé. Actualise la liste.' },
  conflit: { titre: 'Ce nom est déjà pris' },
  modifie: { titre: 'Cet élément a changé sur le Nextcloud', detail: 'Rien n’a été fait. Actualise la liste, puis recommence si tu veux toujours.' },
  verrouille: { titre: 'Élément verrouillé sur le Nextcloud', detail: 'Il est en cours d’utilisation. Réessaie plus tard.' },
  plein: { titre: 'Plus de place sur ton Nextcloud', detail: 'Libère de l’espace, puis réessaie.' },
  trop_de_demandes: { titre: 'Trop de demandes au Nextcloud', detail: 'Attends un peu avant de réessayer.' },
  trop_gros: { titre: 'Fichier trop gros' },
  place: { titre: 'Plus assez de place sur ce PC' },
  occupe: { titre: 'Un téléchargement est déjà en cours', detail: 'Attends la fin, ou annule-le.' },
  nom: { titre: 'Nom refusé' },
  jeton: { titre: 'Confirmation expirée', detail: 'Rien n’a été fait. Recommence l’action.' },
  reponse: { titre: 'Réponse inattendue du Nextcloud', detail: 'Dans le doute, Cartable s’arrête là. Actualise la liste pour voir l’état réel.' },
  chiffrement: { titre: 'Chiffrement Windows indisponible', detail: 'Cartable n’écrit rien en clair : rien n’a été enregistré.' },
  disque: { titre: 'Lecture ou écriture impossible sur ce PC' },
  delai: { titre: 'Pas de retour du navigateur', detail: 'La connexion n’a pas été autorisée dans les 5 minutes.' },
  annule: { titre: 'Annulé' },
  http: { titre: 'Le Nextcloud a répondu par une erreur' },
  inconnue: { titre: 'Une erreur est survenue' }
}

export class ErreurNextcloud extends Error {
  readonly code: CodeErreurNextcloud
  readonly titre: string
  readonly detail: string | undefined
  readonly statut: number | undefined

  constructor(code: CodeErreurNextcloud, plus: { titre?: string; detail?: string; statut?: number } = {}) {
    // Message technique, pour le journal : le code et le statut seulement.
    super(plus.statut ? `${code} (${plus.statut})` : code)
    this.name = 'ErreurNextcloud'
    this.code = code
    this.titre = plus.titre ?? MESSAGES[code].titre
    this.detail = plus.detail ?? MESSAGES[code].detail
    this.statut = plus.statut
  }

  /** Erreur montrée à l'écran : écrite au journal avec son code `CAR-3xx` (sans doublon rapproché, J5c). */
  affichee(): ErreurNextcloudAffichee {
    signalerCode(codeNextcloud(this.code), `Nextcloud : ${this.titre} (${this.message})`)
    return this.detail ? { code: this.code, titre: this.titre, detail: this.detail } : { code: this.code, titre: this.titre }
  }
}

/** Erreur système (fichier du PC) → message lisible. */
function erreurDisque(code: string): ErreurNextcloud | null {
  if (code === 'ENOSPC') return new ErreurNextcloud('place')
  if (code === 'ENOENT') return new ErreurNextcloud('disque', { titre: 'Fichier introuvable sur ce PC', detail: 'Il a été déplacé, renommé ou supprimé.' })
  if (code === 'EACCES' || code === 'EPERM') return new ErreurNextcloud('disque', { titre: 'Windows refuse l’accès à ce fichier' })
  if (code === 'EBUSY') return new ErreurNextcloud('disque', { titre: 'Fichier utilisé par un autre programme' })
  return /^E[A-Z]+$/.test(code) ? new ErreurNextcloud('disque') : null
}

export function versErreur(e: unknown): ErreurNextcloud {
  if (e instanceof ErreurNextcloud) return e
  if (e instanceof Error && e.name === 'ChiffrementIndisponible') return new ErreurNextcloud('chiffrement')
  const code = (e as NodeJS.ErrnoException | null)?.code
  return (typeof code === 'string' && erreurDisque(code)) || new ErreurNextcloud('inconnue')
}

const PAR_STATUT: Partial<Record<number, CodeErreurNextcloud>> = {
  401: 'reconnexion',
  403: 'interdit',
  404: 'introuvable',
  409: 'introuvable',
  412: 'modifie',
  423: 'verrouille',
  429: 'trop_de_demandes',
  503: 'maintenance',
  507: 'plein'
}

/** 400 en créant, envoyant ou renommant : Nextcloud n'accepte pas ce nom (caractère, extension, mot réservé). */
export function nomRefuse(e: unknown): ErreurNextcloud {
  const erreur = versErreur(e)
  if (erreur.statut !== 400) return erreur
  return new ErreurNextcloud('nom', { statut: 400, titre: 'Nom refusé par le Nextcloud', detail: 'Un caractère, une extension ou un mot de ce nom y est interdit.' })
}

/**
 * Après cette erreur, l'action a peut-être quand même eu lieu : réponse perdue, délai dépassé, erreur du serveur. Seule une
 * relecture dit la vérité. Un refus net (4xx, plus de place) ne laisse pas de doute.
 */
export function incertaine(e: ErreurNextcloud): boolean {
  if (e.statut === undefined) return ['injoignable', 'annule', 'redirection', 'inconnue'].includes(e.code)
  return e.statut < 400 || (e.statut >= 500 && e.statut !== 507)
}

/** Statut HTTP non attendu → erreur. */
export function depuisStatut(statut: number): ErreurNextcloud {
  const code = PAR_STATUT[statut]
  if (code) return new ErreurNextcloud(code, { statut })
  if (statut === 413) return new ErreurNextcloud('trop_gros', { statut, detail: 'Le serveur refuse un envoi de cette taille (réglage du serveur web).' })
  // 2xx ou 3xx non prévu : on ne sait pas ce qui s'est passé.
  if (statut < 400) return new ErreurNextcloud('reponse', { statut })
  return new ErreurNextcloud('http', { statut, detail: `Erreur ${statut}. Actualise la liste pour voir l’état réel.` })
}
