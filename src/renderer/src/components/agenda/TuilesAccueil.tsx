import { useEffect, useMemo, useState, type ComponentType } from 'react'
import {
  ArrowUpRight,
  BookOpenCheck,
  CalendarDays,
  ClipboardCheck,
  Cloud,
  CloudDownload,
  HardDrive,
  LoaderCircle,
  Mail,
  Plug,
  Server,
  type LucideProps
} from 'lucide-react'
import { partiesParis, type EtatAgenda } from '../../../../shared/agenda'
import { BOITE_RECEPTION, type EtatGmail } from '../../../../shared/gmail'
import type { EtatGoogle } from '../../../../shared/connecteurs'
import type { FichierDrive } from '../../../../shared/drive'
import { aTelecharger, compteEnregistre } from '../../../../shared/nextcloud'
import { codeEncart, libelleEncart } from '../../../../shared/serveur'
import { codeEtatGoogle, extraireCode } from '../../../../shared/codes'
import { CodeErreur } from '../CodeErreur'
import { EclatCarte } from '../EclatCarte'
import { COULEUR_ETAT } from '../ServerBadge'
import { montrerCloud } from '../cours/PageCours'
import { IconeFichier } from '../drive/IconeFichier'
import { formaterTaille, ilYA } from '../drive/logique'
import { formaterDateListe, initiale, teinteDe } from '../gmail/format'
import { useEtatGmail, useFils, useNonLusGmail } from '../gmail/useGmail'
import { useCopies, useEtatNextcloud } from '../nextcloud/useNextcloud'
import { useServeur } from '../serveur/useServeur'
import { elementsDuJour } from './accueil'
import { aller, type Destination } from './aller'
import '../drive/drive.css'

/**
 * Tuiles du tableau de bord de l'Accueil (T1). Chacune lit seulement les API déjà exposées dans window.cartable,
 * gère « non connecté » et mène à sa page au clic (n'importe où dans la tuile, hors boutons). Aucun rendu par image :
 * les données arrivent par les abonnements du principal, l'heure par l'horloge lente de l'Accueil (30 s).
 */

type Rubrique = 'accueil' | 'cours' | 'gmail' | 'agenda' | 'drive' | 'cloud' | 'parametres' | 'outils'

interface PropsTuile {
  rubrique: Rubrique
  icone: ComponentType<LucideProps>
  titre: string
  /** Petit texte à droite du titre (compte, état). */
  note?: string | null
  destination: Destination
  /** Libellé lu par les lecteurs d'écran pour le bouton d'ouverture. */
  ouvrir: string
  /** Avant d'aller à la page (ex. : section Cloud de la page Cours). */
  avant?: () => void
  className?: string
  children: React.ReactNode
}

export function Tuile({ rubrique, icone: Icone, titre, note, destination, ouvrir, avant, className, children }: PropsTuile): React.JSX.Element {
  const y = (): void => {
    avant?.()
    aller(destination)
  }
  return (
    <section
      className={`carte ac-tuile rub-${rubrique}${className ? ` ${className}` : ''}`}
      data-cursor="lien"
      onClick={(e) => {
        // Les boutons et liens de la tuile font leur propre action.
        if (!(e.target as HTMLElement).closest('button, a, input, select, textarea')) y()
      }}
    >
      <EclatCarte />
      <header className="ac-tuile-tete">
        <span className="pastille" aria-hidden>
          <Icone size={16} strokeWidth={2} />
        </span>
        <h2 className="ac-tuile-titre">{titre}</h2>
        {note && <span className="ac-tuile-note">{note}</span>}
        <button type="button" className="ac-tuile-aller" onClick={y} aria-label={ouvrir} title={ouvrir}>
          <ArrowUpRight size={16} strokeWidth={2} />
        </button>
      </header>
      <div className="ac-tuile-corps">{children}</div>
    </section>
  )
}

/** État vide d'une tuile (non connecté, rien à montrer), avec une action facultative. */
function Vide({ texte, action, surAction, code }: { texte: string; action?: string; surAction?: () => void; code?: string }): React.JSX.Element {
  return (
    <div className="ac-vide">
      <p>
        {texte}
        <CodeErreur code={code} className="ac-code" />
      </p>
      {action && surAction && (
        <button type="button" className="bouton ac-vide-bouton" onClick={surAction}>
          <Plug size={14} strokeWidth={2} />
          {action}
        </button>
      )}
    </div>
  )
}

function Chargement({ texte }: { texte: string }): React.JSX.Element {
  return (
    <p className="ac-chargement">
      <LoaderCircle size={14} className="ag-tourne" /> {texte}
    </p>
  )
}

const allerConnecteurs = (): void => aller('parametres')

// ---------- Aujourd'hui ----------

export function TuileAujourdhui({ etat, maintenant, aujourdhui }: { etat: EtatAgenda | null; maintenant: Date; aujourdhui: string }): React.JSX.Element {
  const heure = partiesParis(maintenant).heure
  const elements = useMemo(
    () => (etat ? elementsDuJour(etat.evenements, etat.evaluations, etat.devoirs, aujourdhui, heure) : []),
    [etat, aujourdhui, heure]
  )
  const connecte = etat?.connexion === 'connecte'
  const restants = elements.filter((e) => !e.passe).length
  return (
    <Tuile
      rubrique="agenda"
      icone={CalendarDays}
      titre="Aujourd’hui"
      note={connecte && elements.length ? (restants ? `${restants} à venir` : 'Journée finie') : null}
      destination="agenda"
      ouvrir="Ouvrir l’Agenda"
      className="ac-aujourdhui"
    >
      {!etat ? (
        <Chargement texte="Lecture de ton agenda…" />
      ) : !connecte ? (
        <Vide
          texte={etat.connexion === 'reconnecter' ? 'Reconnecte ton compte Google pour voir ta journée.' : 'Connecte ton compte Google pour voir tes cours du jour.'}
          code={etat.connexion === 'reconnecter' ? 'CAR-208' : 'CAR-202'}
          action="Connecteurs"
          surAction={allerConnecteurs}
        />
      ) : elements.length === 0 ? (
        <Vide texte={etat.majLe === null ? 'Lecture de ton agenda Google…' : 'Rien de prévu aujourd’hui.'} />
      ) : (
        <ul className="ac-liste">
          {elements.map((e) => (
            <li key={e.cle} className={`ac-jour ${e.type}${e.enCours ? ' en-cours' : ''}${e.passe ? ' passe' : ''}`}>
              <span className="ac-jour-heure">{e.heure}</span>
              {e.type !== 'cours' && (
                <span className={`pastille petite ${e.type === 'evaluation' ? 'rub-agenda' : 'rub-cours'}`} aria-hidden>
                  {e.type === 'evaluation' ? <ClipboardCheck size={14} strokeWidth={2} /> : <BookOpenCheck size={14} strokeWidth={2} />}
                </span>
              )}
              <span className="ac-ligne-textes">
                <span className="ac-ligne-titre">{e.titre}</span>
                {e.detail && <span className="ac-ligne-detail">{e.detail}</span>}
              </span>
              {e.enCours && <span className="ac-maintenant">En ce moment</span>}
            </li>
          ))}
        </ul>
      )}
    </Tuile>
  )
}

// ---------- Gmail ----------

function premier(expediteurs: string): string {
  return expediteurs.split(',')[0] ?? expediteurs
}

/** Fils de la boîte de réception : monté seulement si Gmail est connecté (la lecture passe par le principal). */
function DerniersMails({ etat }: { etat: EtatGmail }): React.JSX.Element {
  const liste = useFils(BOITE_RECEPTION)
  if (!liste) return <Chargement texte="Lecture de ta boîte…" />
  // Les non-lus d'abord (les plus récents), puis les derniers lus pour remplir.
  const nonLus = liste.fils.filter((f) => f.nonLu)
  const fils = [...nonLus, ...liste.fils.filter((f) => !f.nonLu)].slice(0, 6)
  if (fils.length === 0) return <Vide texte="Ta boîte de réception est vide." />
  const maintenant = Date.now()
  return (
    <>
      {etat.connexion === 'reconnexion' && (
        <p className="ac-alerte">
          Connexion expirée : mails gardés sur ce PC.
          <CodeErreur code="CAR-503" className="ac-code" />
        </p>
      )}
      <ul className="ac-liste">
        {fils.map((f) => (
          <li key={f.id} className={`ac-mail${f.nonLu ? ' non-lu' : ''}`}>
            <span className="pastille petite ac-rond" style={{ ['--teinte' as string]: teinteDe(premier(f.expediteurs)) }} aria-hidden>
              {initiale(premier(f.expediteurs))}
            </span>
            <span className="ac-ligne-textes">
              <span className="ac-ligne-titre">{f.expediteurs}</span>
              <span className="ac-ligne-detail">{f.objet}</span>
            </span>
            <span className="ac-ligne-date">{formaterDateListe(f.date, maintenant)}</span>
          </li>
        ))}
      </ul>
    </>
  )
}

export function TuileGmail(): React.JSX.Element {
  const etat = useEtatGmail()
  const nonLus = useNonLusGmail()
  const connecte = etat !== null && etat.connexion !== 'non_connecte'
  return (
    <Tuile
      rubrique="gmail"
      icone={Mail}
      titre="Gmail"
      note={connecte && nonLus !== null ? (nonLus ? `${nonLus} non lu${nonLus > 1 ? 's' : ''}` : 'Tout est lu') : null}
      destination="gmail"
      ouvrir="Ouvrir Gmail"
    >
      {!etat ? (
        <Chargement texte="Lecture de ta boîte…" />
      ) : !connecte ? (
        <Vide texte="Connecte ton compte Google pour voir tes mails ici." action="Connecteurs" surAction={allerConnecteurs} code="CAR-202" />
      ) : (
        <DerniersMails etat={etat} />
      )}
    </Tuile>
  )
}

// ---------- Drive ----------

const RECENTS = { espace: 'recents', dossier: null, recherche: '' } as const

/** Connexion Google, lue directement (sans brancher la mémoire de l'explorateur Drive). */
function useGoogle(): EtatGoogle | null {
  const [etat, setEtat] = useState<EtatGoogle | null>(null)
  useEffect(() => {
    let actif = true
    const g = window.cartable.connecteurs.google
    void g.etat().then((e) => {
      if (actif && e) setEtat(e)
    })
    const fin = g.surChangement((e) => actif && setEtat(e))
    return () => {
      actif = false
      fin()
    }
  }, [])
  return etat
}

/** Derniers fichiers Drive : la copie locale d'abord (instantanée) ; sans copie, une seule lecture depuis Google. */
function useRecents(actif: boolean): FichierDrive[] | null {
  const [fichiers, setFichiers] = useState<FichierDrive[] | null>(null)
  useEffect(() => {
    if (!actif) return
    let vivant = true
    const api = window.cartable.drive
    void api.cache(RECENTS).then((l) => {
      if (!vivant) return
      if (l) return setFichiers(l.fichiers)
      void api.lister(RECENTS).then((r) => {
        if (vivant) setFichiers(r && r.ok ? r.liste.fichiers : [])
      })
    })
    return () => {
      vivant = false
    }
  }, [actif])
  return fichiers
}

export function TuileDrive(): React.JSX.Element {
  const google = useGoogle()
  const connecte = google?.phase === 'connecte'
  const fichiers = useRecents(connecte)
  const maintenant = Date.now()
  const ouvrir = (f: FichierDrive): void => {
    aller('drive')
    if (f.lisible) void window.cartable.drive.ouvrir(f.id)
  }
  return (
    <Tuile rubrique="drive" icone={HardDrive} titre="Drive" note={connecte ? 'Récents' : null} destination="drive" ouvrir="Ouvrir Drive">
      {!google ? (
        <Chargement texte="Lecture de Drive…" />
      ) : !connecte ? (
        <Vide texte="Connecte ton compte Google pour retrouver tes fichiers récents." action="Connecteurs" surAction={allerConnecteurs} code={codeEtatGoogle(google)} />
      ) : !fichiers ? (
        <Chargement texte="Lecture de tes fichiers récents…" />
      ) : fichiers.length === 0 ? (
        <Vide texte="Aucun fichier ouvert récemment." />
      ) : (
        <ul className="ac-liste">
          {fichiers.slice(0, 5).map((f) => (
            <li key={f.id}>
              <button type="button" className="ac-fichier" onClick={() => ouvrir(f)} title={f.lisible ? 'Ouvrir dans le lecteur' : 'Ouvrir dans Drive'}>
                <IconeFichier type={f.type} raccourci={f.type === 'raccourci'} />
                <span className="ac-ligne-titre">{f.nom}</span>
                <span className="ac-ligne-date">{ilYA(f.date, maintenant)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Tuile>
  )
}

// ---------- Cloud ----------

export function TuileCloud(): React.JSX.Element {
  const etat = useEtatNextcloud()
  const copies = useCopies()
  const enregistre = etat ? compteEnregistre(etat.phase) : false
  const n = copies ? aTelecharger(copies.bilan) : 0
  const maintenant = Date.now()
  return (
    <Tuile
      rubrique="cloud"
      icone={Cloud}
      titre="Cloud"
      note={copies && copies.elements > 0 ? (n ? `${n} à mettre à jour` : 'À jour') : null}
      destination="cours"
      avant={montrerCloud}
      ouvrir="Ouvrir le Cloud"
    >
      {!etat || !copies ? (
        <Chargement texte="Lecture du Cloud…" />
      ) : !enregistre && copies.elements === 0 ? (
        <Vide texte="Connecte ton Nextcloud pour garder tes fichiers hors ligne." action="Connecteurs" surAction={allerConnecteurs} code="CAR-302" />
      ) : (
        <div className="ac-cloud">
          <div className="ac-chiffre">
            <span className={`ac-chiffre-valeur${n ? '' : ' calme'}`}>{n}</span>
            <span className="ac-chiffre-texte">
              {n ? `copie${n > 1 ? 's' : ''} à mettre à jour` : 'Tes copies hors ligne sont à jour'}
              <span className="ac-ligne-detail">
                {copies.elements} élément{copies.elements > 1 ? 's' : ''} · {formaterTaille(copies.octets)}
              </span>
            </span>
          </div>
          {copies.tache ? (
            <p className="ac-cloud-etat">
              <CloudDownload size={14} strokeWidth={2} /> {copies.tache.libelle}
            </p>
          ) : etat.phase === 'injoignable' ? (
            <p className="ac-cloud-etat">
              Nextcloud injoignable : tes copies restent lisibles.
              <CodeErreur code="CAR-304" className="ac-code" />
            </p>
          ) : etat.phase === 'a_reconnecter' ? (
            <p className="ac-cloud-etat">
              Reconnecte ton Nextcloud dans les Connecteurs.
              <CodeErreur code="CAR-303" className="ac-code" />
            </p>
          ) : (
            <p className="ac-cloud-etat">
              {copies.verification.enCours
                ? 'Vérification…'
                : copies.verification.derniere
                  ? `Vérifié ${ilYA(copies.verification.derniere, maintenant)}`
                  : 'Pas encore vérifié'}
            </p>
          )}
        </div>
      )}
    </Tuile>
  )
}

// ---------- Serveur ----------

export function TuileServeur(): React.JSX.Element {
  const s = useServeur()
  const l = libelleEncart(s)
  const maintenant = Date.now()
  const problemes = s.donnees?.problemes ?? []
  return (
    <Tuile rubrique="outils" icone={Server} titre="Serveur" destination="serveur" ouvrir="Ouvrir le détail du serveur">
      {s.etat === 'inconnu' ? (
        <Vide texte="Configure ton serveur dans les Paramètres pour suivre son état ici." action="Paramètres" surAction={allerConnecteurs} code="CAR-102" />
      ) : (
        <div className="ac-serveur">
          <div className="ac-serveur-etat">
            <span className="ac-serveur-point" style={{ ['--couleur-etat' as string]: COULEUR_ETAT[s.etat] }} aria-hidden />
            <span className="ac-ligne-textes">
              <span className="ac-ligne-titre">
                {l.detail}
                <CodeErreur code={codeEncart(s)} className="ac-code" />
              </span>
              <span className="ac-ligne-detail">
                {s.derniereVerification ? `Vérifié ${ilYA(s.derniereVerification, maintenant)}` : 'Pas encore vérifié'}
                {s.dureeRequeteMs !== null && s.etat === 'ok' ? ` · ${s.dureeRequeteMs} ms` : ''}
              </span>
            </span>
          </div>
          {problemes.length > 0 && (
            <ul className="ac-problemes">
              {problemes.slice(0, 2).map((p) => (
                <li key={p}>
                  {extraireCode(p).texte}
                  <CodeErreur code={extraireCode(p).code} className="ac-code" />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Tuile>
  )
}
