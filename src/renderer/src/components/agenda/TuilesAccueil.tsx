import { useEffect, useMemo, useState, type ComponentType } from 'react'
import {
  ArrowUpRight,
  Bell,
  BookOpenCheck,
  CalendarDays,
  CalendarX2,
  CheckCheck,
  ClipboardCheck,
  GraduationCap,
  HardDrive,
  LoaderCircle,
  Mail,
  Plug,
  Server,
  UserX,
  type LucideProps
} from 'lucide-react'
import { partiesParis, type EtatAgenda } from '../../../../shared/agenda'
import { BOITE_RECEPTION, type EtatGmail } from '../../../../shared/gmail'
import type { EtatGoogle } from '../../../../shared/connecteurs'
import type { FichierDrive } from '../../../../shared/drive'
import type { Actualite } from '../../../../shared/actualites'
import { codeEncart, libelleEncart } from '../../../../shared/serveur'
import { codeEtatGoogle, extraireCode } from '../../../../shared/codes'
import { CodeErreur } from '../CodeErreur'
import { EclatCarte } from '../EclatCarte'
import { COULEUR_ETAT } from '../ServerBadge'
import { IconeFichier } from '../drive/IconeFichier'
import { ilYA } from '../drive/logique'
import { formaterDateListe, initiale, teinteDe } from '../gmail/format'
import { useEtatGmail, useFils, useNonLusGmail } from '../gmail/useGmail'
import { useServeur } from '../serveur/useServeur'
import { elementsDuJour } from './accueil'
import { actualitesTuile, dateAVenir, destinationDe, libelleType, noteActualites, nonLues } from './actualites'
import { aller, ouvrirMail, type Destination } from './aller'
import { useActualites, useDonneesEcoleDirecte, useEtatEcoleDirecte } from './useEcoleDirecte'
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
  /** Page ouverte au clic ; absente : la tuile n'est pas un lien (ses lignes font leur propre action). */
  destination?: Destination
  /** Libellé lu par les lecteurs d'écran pour le bouton d'ouverture. */
  ouvrir?: string
  /** Bouton d'action à la place de la flèche d'ouverture (ex. « Tout marquer lu »). */
  action?: React.ReactNode
  /** Avant d'aller à la page (ex. : section Cloud de la page Cours). */
  avant?: () => void
  className?: string
  children: React.ReactNode
}

export function Tuile({ rubrique, icone: Icone, titre, note, destination, ouvrir, action, avant, className, children }: PropsTuile): React.JSX.Element {
  const y = (): void => {
    if (!destination) return
    avant?.()
    aller(destination)
  }
  return (
    <section
      className={`carte ac-tuile rub-${rubrique}${className ? ` ${className}` : ''}`}
      data-cursor={destination ? 'lien' : undefined}
      onClick={(e) => {
        // Les boutons et liens de la tuile font leur propre action.
        if (destination && !(e.target as HTMLElement).closest('button, a, input, select, textarea')) y()
      }}
    >
      <EclatCarte />
      <header className="ac-tuile-tete">
        <span className="pastille" aria-hidden>
          <Icone size={16} strokeWidth={2} />
        </span>
        <h2 className="ac-tuile-titre">{titre}</h2>
        {note && <span className="ac-tuile-note">{note}</span>}
        {action}
        {destination && (
          <button type="button" className="ac-tuile-aller" onClick={y} aria-label={ouvrir} title={ouvrir}>
            <ArrowUpRight size={16} strokeWidth={2} />
          </button>
        )}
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
  const ed = useEtatEcoleDirecte()
  const donneesED = useDonneesEcoleDirecte(ed)
  const connecte = etat?.connexion === 'connecte'
  // Cours du jour de l'emploi du temps École Directe (cache, sans réseau), à côté de l'agenda Google.
  const coursED = donneesED?.edt ?? null
  const elements = useMemo(
    () =>
      connecte && etat
        ? elementsDuJour(etat.evenements, etat.evaluations, etat.devoirs, aujourdhui, heure, coursED ?? [])
        : elementsDuJour([], [], null, aujourdhui, heure, coursED ?? []),
    [connecte, etat, aujourdhui, heure, coursED]
  )
  const avecED = coursED !== null
  const restants = elements.filter((e) => !e.passe && !e.annule).length
  return (
    <Tuile
      rubrique="agenda"
      icone={CalendarDays}
      titre="Aujourd’hui"
      note={(connecte || avecED) && elements.length ? (restants ? `${restants} à venir` : 'Journée finie') : null}
      destination="agenda"
      ouvrir="Ouvrir l’Agenda"
      className="ac-aujourdhui"
    >
      {!etat && !avecED ? (
        <Chargement texte="Lecture de ton agenda…" />
      ) : elements.length === 0 ? (
        etat && !connecte && !avecED ? (
          <Vide
            texte={etat.connexion === 'reconnecter' ? 'Reconnecte ton compte Google pour voir ta journée.' : 'Connecte ton compte Google pour voir tes cours du jour.'}
            code={etat.connexion === 'reconnecter' ? 'CAR-208' : 'CAR-202'}
            action="Connecteurs"
            surAction={allerConnecteurs}
          />
        ) : (
          <Vide texte={connecte && etat?.majLe === null ? 'Lecture de ton agenda Google…' : 'Rien de prévu aujourd’hui.'} />
        )
      ) : (
        <>
          {etat && !connecte && (
            <p className="ac-alerte-douce">Emploi du temps École Directe seulement : Google n’est pas connecté.</p>
          )}
          <ul className="ac-liste">
            {elements.map((e) => (
              <li
                key={e.cle}
                className={`ac-jour ${e.type}${e.enCours ? ' en-cours' : ''}${e.passe ? ' passe' : ''}${e.annule ? ' annule' : ''}${e.modifie ? ' modifie' : ''}`}
                style={e.couleur ? { ['--matiere' as string]: e.couleur } : undefined}
              >
                <span className="ac-jour-heure">{e.heure}</span>
                {e.type === 'edt' && <span className="ac-jour-matiere" aria-hidden />}
                {(e.type === 'evaluation' || e.type === 'devoir') && (
                  <span className={`pastille petite ${e.type === 'evaluation' ? 'rub-agenda' : 'rub-cours'}`} aria-hidden>
                    {e.type === 'evaluation' ? <ClipboardCheck size={14} strokeWidth={2} /> : <BookOpenCheck size={14} strokeWidth={2} />}
                  </span>
                )}
                <span className="ac-ligne-textes">
                  <span className="ac-ligne-titre">{e.titre}</span>
                  {e.detail && <span className="ac-ligne-detail">{e.detail}</span>}
                </span>
                {e.annule ? (
                  <span className="ac-etiquette annule">Annulé</span>
                ) : e.modifie ? (
                  <span className="ac-etiquette modifie">Modifié</span>
                ) : (
                  e.enCours && <span className="ac-maintenant">En ce moment</span>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </Tuile>
  )
}

// ---------- Actualités ----------

const ICONES_ACTUALITE: Record<Actualite['type'], ComponentType<LucideProps>> = {
  note: GraduationCap,
  edt: CalendarX2,
  prof_absent: UserX
}

function ouvrirActualite(a: Actualite): void {
  if (!a.lue) void window.cartable.actualites.marquerLues([a.id]).catch(() => undefined)
  const d = destinationDe(a)
  if (!d) return
  if (d.genre === 'outil') void window.cartable.outils.ouvrir(d.outil)
  else if (d.page === 'gmail' && d.idMail) ouvrirMail(d.idMail)
  else aller(d.page)
}

/**
 * Remplace la tuile Cloud (décision de Louis, J6) : nouvelles notes et changements d'emploi du temps (École Directe),
 * professeurs absents (mails). Non lues en évidence, « Tout marquer lu », clic → cible. Aucune notification système.
 */
export function TuileActualites(): React.JSX.Element {
  const liste = useActualites()
  const n = nonLues(liste)
  const affichees = actualitesTuile(liste)
  const maintenant = Date.now()
  return (
    <Tuile
      rubrique="accueil"
      icone={Bell}
      titre="Actualités"
      note={noteActualites(liste)}
      className="ac-actualites"
      action={
        n > 0 ? (
          <button
            type="button"
            className="ac-tuile-aller ac-tout-lu"
            onClick={() => void window.cartable.actualites.marquerLues().catch(() => undefined)}
            aria-label="Tout marquer lu"
            title="Tout marquer lu"
          >
            <CheckCheck size={16} strokeWidth={2} />
          </button>
        ) : null
      }
    >
      {!liste ? (
        <Chargement texte="Lecture des actualités…" />
      ) : affichees.length === 0 ? (
        <Vide texte="Rien de nouveau. Tes nouvelles notes, les changements d’emploi du temps et les profs absents s’afficheront ici." />
      ) : (
        <ul className="ac-liste ac-actus">
          {affichees.map((a) => {
            const Icone = ICONES_ACTUALITE[a.type]
            return (
              <li key={a.id}>
                <button
                  type="button"
                  className={`ac-actu ${a.type}${a.lue ? '' : ' non-lue'}`}
                  onClick={() => ouvrirActualite(a)}
                  title={a.detail ? `${libelleType(a)} · ${a.detail}` : libelleType(a)}
                  disabled={!a.cible && a.lue}
                >
                  <span className="pastille petite ac-actu-icone" aria-label={libelleType(a)}>
                    <Icone size={14} strokeWidth={2} />
                  </span>
                  <span className="ac-ligne-textes">
                    <span className="ac-ligne-titre">{a.titre}</span>
                    {a.detail && <span className="ac-ligne-detail">{a.detail}</span>}
                  </span>
                  <span className="ac-ligne-date">{dateAVenir(a.date, maintenant) ?? ilYA(a.date, maintenant)}</span>
                  {!a.lue && <span className="ac-actu-point" aria-label="Non lue" />}
                </button>
              </li>
            )
          })}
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
