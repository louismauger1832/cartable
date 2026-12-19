import { useMemo, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  ChevronRight,
  Clock,
  CloudOff,
  ExternalLink,
  FolderOpen,
  HardDrive,
  RotateCw,
  Search,
  SearchX,
  Users,
  X,
  type LucideProps
} from 'lucide-react'
import type { ComponentType } from 'react'
import { ESPACES_DRIVE, MIME_RACCOURCI_DRIVE, type EspaceDrive, type FichierDrive } from '../../../../shared/drive'
import { codeGoogle } from '../../../../shared/codes'
import { CodeErreur } from '../CodeErreur'
import { IconeFichier, LIBELLES_TYPES } from './IconeFichier'
import {
  NOMS_ESPACES,
  actionFichier,
  dossierCourant,
  entrerDossier,
  filInitial,
  filtrerParNom,
  formaterDate,
  formaterTaille,
  idDossier,
  ilYA,
  remonterA,
  remonterDUn,
  trierFichiers,
  type CleTri,
  type Etape,
  type Tri
} from './logique'
import { memoireDrive, useExplorateur, useMaintenant } from './useDrive'
import { useLecteur } from '../pdf/magasin'

const ICONES_ESPACES: Record<EspaceDrive, ComponentType<LucideProps>> = {
  'mon-drive': HardDrive,
  partages: Users,
  recents: Clock
}

/** Colonne de gauche : Mon Drive, Partagés avec moi, Récents. */
function Colonne({ espace, surEspace }: { espace: EspaceDrive; surEspace: (e: EspaceDrive) => void }): React.JSX.Element {
  return (
    <nav className="drive-colonne" aria-label="Espaces Drive">
      <div className="drive-colonne-titre">Drive</div>
      {ESPACES_DRIVE.map((e) => {
        const Icone = ICONES_ESPACES[e]
        return (
          <button key={e} className={`drive-espace${e === espace ? ' actif' : ''}`} aria-current={e === espace ? 'page' : undefined} onClick={() => surEspace(e)}>
            <span className="pastille petite" aria-hidden>
              <Icone size={15} strokeWidth={2} />
            </span>
            <span>{NOMS_ESPACES[e]}</span>
          </button>
        )
      })}
      <p className="drive-colonne-note">Lecture seule : rien n’est modifié dans ton Drive.</p>
    </nav>
  )
}

function FilAriane({ fil, recherche, surEtape, surEffacer }: { fil: Etape[]; recherche: string; surEtape: (i: number) => void; surEffacer: () => void }): React.JSX.Element {
  if (recherche) {
    return (
      <div className="drive-fil">
        <span className="drive-fil-etape courante">Résultats pour « {recherche} »</span>
        <button className="drive-fil-effacer" onClick={surEffacer} title="Revenir au dossier" aria-label="Revenir au dossier">
          <X size={14} strokeWidth={1.8} />
        </button>
      </div>
    )
  }
  return (
    <nav className="drive-fil" aria-label="Fil d’Ariane">
      {fil.map((e, i) => {
        const derniere = i === fil.length - 1
        return (
          <span key={`${e.id ?? 'racine'}-${i}`} className="drive-fil-morceau">
            {i > 0 && <ChevronRight size={14} strokeWidth={1.7} className="drive-fil-separateur" />}
            {derniere ? (
              <span className="drive-fil-etape courante" aria-current="page" title={e.nom}>
                {e.nom}
              </span>
            ) : (
              <button className="drive-fil-etape" onClick={() => surEtape(i)} title={e.nom}>
                {e.nom}
              </button>
            )}
          </span>
        )
      })}
    </nav>
  )
}

function EnteteColonne({ cle, libelle, tri, surTri, className }: { cle: CleTri; libelle: string; tri: Tri; surTri: (t: Tri) => void; className: string }): React.JSX.Element {
  const actif = tri.cle === cle
  const suivant: Tri = actif ? { cle, sens: tri.sens === 'asc' ? 'desc' : 'asc' } : { cle, sens: cle === 'nom' ? 'asc' : 'desc' }
  return (
    <button
      className={`drive-entete-colonne ${className}${actif ? ' actif' : ''}`}
      onClick={() => surTri(suivant)}
      aria-sort={actif ? (tri.sens === 'asc' ? 'ascending' : 'descending') : undefined}
      title={`Trier par ${libelle.toLowerCase()}`}
    >
      {libelle}
      {actif && (tri.sens === 'asc' ? <ArrowUp size={12} strokeWidth={2} /> : <ArrowDown size={12} strokeWidth={2} />)}
    </button>
  )
}

interface PropsLigne {
  f: FichierDrive
  espace: EspaceDrive
  maintenant: number
  ouvert: boolean
  surOuvrir: (f: FichierDrive) => void
}

function Ligne({ f, espace, maintenant, ouvert, surOuvrir }: PropsLigne): React.JSX.Element {
  const action = actionFichier(f)
  const indice = action === 'dossier' ? 'Ouvrir le dossier' : action === 'lecteur' ? 'Ouvrir dans le lecteur' : 'Ouvrir dans le navigateur'
  return (
    <div className={`drive-ligne${ouvert ? ' ouvert' : ''}`} role="row">
      <button className="drive-ligne-principal" onClick={() => surOuvrir(f)} title={`${f.nom} — ${indice}`}>
        <IconeFichier type={f.type} raccourci={f.mimeType === MIME_RACCOURCI_DRIVE} />
        <span className="drive-ligne-nom">{f.nom}</span>
        {espace === 'partages' && <span className="drive-ligne-proprietaire">{f.proprietaire ?? '—'}</span>}
        <span className="drive-ligne-date">{formaterDate(f.date, maintenant)}</span>
        <span className="drive-ligne-taille">{idDossier(f) ? '—' : formaterTaille(f.taille)}</span>
        <span className="drive-ligne-type">{LIBELLES_TYPES[f.type]}</span>
      </button>
      <button
        className="drive-ligne-externe"
        onClick={() => window.cartable.drive.ouvrirNavigateur(idDossier(f) ?? f.id)}
        title="Ouvrir dans le navigateur"
        aria-label={`Ouvrir ${f.nom} dans le navigateur`}
      >
        <ExternalLink size={15} strokeWidth={1.7} />
      </button>
    </div>
  )
}

/** Explorateur Drive (compte connecté). */
export function Explorateur(): React.JSX.Element {
  const [espace, setEspace] = useState<EspaceDrive>(memoireDrive.espace)
  const [fil, setFilEtat] = useState<Etape[]>(memoireDrive.fils[memoireDrive.espace])
  const [tri, setTriEtat] = useState<Tri>(memoireDrive.tris[memoireDrive.espace])
  const [filtre, setFiltre] = useState('')
  const [recherche, setRecherche] = useState('')
  const [avis, setAvis] = useState<FichierDrive | null>(null)
  const champ = useRef<HTMLInputElement>(null)
  const numeroOuverture = useRef(0)
  const maintenant = useMaintenant()
  const lecteur = useLecteur('drive')

  const demande = useMemo(() => ({ espace, dossier: recherche ? null : dossierCourant(fil), recherche }), [espace, fil, recherche])
  const { liste, chargement, erreur, actualiser } = useExplorateur(demande)

  const setFil = (f: Etape[]): void => {
    memoireDrive.fils[espace] = f
    setFilEtat(f)
    setFiltre('')
    setAvis(null)
  }
  const setTri = (t: Tri): void => {
    memoireDrive.tris[espace] = t
    setTriEtat(t)
  }
  const changerEspace = (e: EspaceDrive): void => {
    if (e === espace && !recherche) {
      setFil(filInitial(e)) // re-clic sur l'espace : retour à sa racine
      return
    }
    memoireDrive.espace = e
    setEspace(e)
    setFilEtat(memoireDrive.fils[e])
    setTriEtat(memoireDrive.tris[e])
    setRecherche('')
    setFiltre('')
    setAvis(null)
  }

  const ouvrir = (f: FichierDrive): void => {
    const action = actionFichier(f)
    if (action === 'dossier') {
      const id = idDossier(f) as string
      if (recherche) {
        setRecherche('')
        setFil(entrerDossier(filInitial(espace), { id, nom: f.nom }))
      } else setFil(entrerDossier(fil, { id, nom: f.nom }))
      return
    }
    setAvis(null)
    if (action === 'navigateur') {
      window.cartable.drive.ouvrirNavigateur(f.id)
      return
    }
    const n = ++numeroOuverture.current
    void window.cartable.drive.ouvrir(f.id).then((r) => {
      if (r === 'pas-pdf' && n === numeroOuverture.current) setAvis(f)
    })
  }

  const fichiers = useMemo(() => (liste ? trierFichiers(filtrerParNom(liste.fichiers, filtre), tri) : []), [liste, filtre, tri])
  const cleOuverte = lecteur.pdf?.cle ?? null

  const surTouche = (e: React.KeyboardEvent): void => {
    if (e.target instanceof HTMLInputElement) return
    if ((e.key === 'Backspace' || (e.altKey && e.key === 'ArrowLeft')) && !recherche && fil.length > 1) {
      e.preventDefault()
      setFil(remonterDUn(fil))
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
      e.preventDefault()
      champ.current?.focus()
      champ.current?.select()
    }
  }

  const libelleDate = espace === 'recents' && !recherche ? 'Ouvert' : 'Modifié'

  return (
    <div className="drive-page" onKeyDown={surTouche}>
      <Colonne espace={espace} surEspace={changerEspace} />
      <section className="drive-principal">
        <header className="drive-barre">
          <FilAriane
            fil={fil}
            recherche={recherche}
            surEtape={(i) => setFil(remonterA(fil, i))}
            surEffacer={() => {
              setRecherche('')
              setFiltre('')
            }}
          />
          <span className="drive-barre-espace" />
          <label className="drive-recherche">
            <Search size={15} strokeWidth={1.7} />
            <input
              ref={champ}
              value={filtre}
              placeholder="Filtrer · Entrée : tout Drive"
              aria-label="Rechercher par nom (Entrée : chercher dans tout Drive)"
              onChange={(e) => setFiltre(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && filtre.trim()) {
                  setRecherche(filtre.replace(/\s+/g, ' ').trim())
                  setFiltre('')
                } else if (e.key === 'Escape') {
                  if (filtre) setFiltre('')
                  else if (recherche) setRecherche('')
                }
              }}
            />
            {filtre && (
              <button className="drive-recherche-effacer" onClick={() => setFiltre('')} aria-label="Effacer le filtre">
                <X size={13} strokeWidth={1.8} />
              </button>
            )}
          </label>
          <span className="drive-maj" title={liste ? new Date(liste.misAJour).toLocaleString('fr-FR') : undefined}>
            {chargement && !liste ? 'Chargement…' : liste ? `Mis à jour ${ilYA(liste.misAJour, maintenant)}` : ''}
          </span>
          <button className="drive-bouton" onClick={actualiser} disabled={chargement} title="Actualiser" aria-label="Actualiser">
            <RotateCw size={15} strokeWidth={1.7} className={chargement ? 'tourne' : undefined} />
          </button>
        </header>

        {erreur && liste && (
          <div className="drive-bandeau" role="status">
            <CloudOff size={15} strokeWidth={1.7} />
            <span>
              {erreur.titre} : dernière liste connue affichée.
              <CodeErreur code={codeGoogle(erreur.code)} className="drive-code" />
            </span>
          </div>
        )}
        {liste && !liste.complet && (
          <div className="drive-bandeau" role="status">
            <span>
              Ce dossier contient plus de 1 000 éléments : seuls les 1 000 premiers sont affichés. Utilise la recherche.
              <CodeErreur code="CAR-506" className="drive-code" />
            </span>
          </div>
        )}
        {avis && (
          <div className="drive-bandeau" role="status">
            <span>
              « {avis.nom} » ne s’ouvre pas dans le lecteur (téléchargement bloqué ou type non pris en charge).
              <CodeErreur code="CAR-507" className="drive-code" />
            </span>
            <button className="bouton" onClick={() => window.cartable.drive.ouvrirNavigateur(avis.id)}>
              <ExternalLink size={14} strokeWidth={1.8} /> Ouvrir dans le navigateur
            </button>
            <button className="drive-bouton" onClick={() => setAvis(null)} aria-label="Fermer">
              <X size={14} strokeWidth={1.8} />
            </button>
          </div>
        )}

        <div className="drive-tableau" role="table" aria-label="Fichiers">
          <div className={`drive-entetes${espace === 'partages' ? ' avec-proprietaire' : ''}`} role="row">
            <EnteteColonne cle="nom" libelle="Nom" tri={tri} surTri={setTri} className="nom" />
            {espace === 'partages' && <span className="drive-entete-colonne proprietaire">Propriétaire</span>}
            <EnteteColonne cle="date" libelle={libelleDate} tri={tri} surTri={setTri} className="date" />
            <EnteteColonne cle="taille" libelle="Taille" tri={tri} surTri={setTri} className="taille" />
            <span className="drive-entete-colonne type">Type</span>
          </div>
          <div className={`drive-liste${espace === 'partages' ? ' avec-proprietaire' : ''}`}>
            {!liste && chargement && <Squelette />}
            {!liste && !chargement && erreur && (
              <div className="drive-vide">
                <CloudOff size={26} strokeWidth={1.6} />
                <strong>
                  {erreur.titre}
                  <CodeErreur code={codeGoogle(erreur.code)} className="drive-code" />
                </strong>
                {erreur.detail && <span>{erreur.detail}</span>}
                <button className="bouton principal" onClick={actualiser}>
                  <RotateCw size={15} strokeWidth={1.8} /> Réessayer
                </button>
              </div>
            )}
            {liste && fichiers.length === 0 && (
              <div className="drive-vide">
                {filtre || recherche ? <SearchX size={26} strokeWidth={1.6} /> : <FolderOpen size={26} strokeWidth={1.6} />}
                <strong>{filtre || recherche ? 'Aucun fichier ne correspond' : espace === 'recents' ? 'Aucun fichier récent' : 'Ce dossier est vide'}</strong>
                {filtre && !recherche && <span>Appuie sur Entrée pour chercher « {filtre.trim()} » dans tout Drive.</span>}
              </div>
            )}
            {fichiers.map((f) => (
              <Ligne key={f.id} f={f} espace={espace} maintenant={maintenant} ouvert={cleOuverte === `drive:${f.id}`} surOuvrir={ouvrir} />
            ))}
          </div>
        </div>
      </section>
    </div>
  )
}

function Squelette(): React.JSX.Element {
  return (
    <div className="drive-squelette" aria-hidden>
      {[0, 1, 2, 3, 4, 5, 6].map((i) => (
        <div key={i} className="drive-squelette-ligne" style={{ width: `${78 - i * 6}%` }} />
      ))}
    </div>
  )
}
