import { useEffect, useState } from 'react'
import { motion } from 'motion/react'
import { ChevronRight, ExternalLink, Folder, FolderOpen, LoaderCircle } from 'lucide-react'
import type { ErreurAffichee } from '../../../../shared/connecteurs'
import type { FichierDrive, ListeDrive } from '../../../../shared/drive'
import { codeGoogle } from '../../../../shared/codes'
import { CodeErreur } from '../CodeErreur'
import { IconeFichier, LIBELLES_TYPES } from '../drive/IconeFichier'
import '../drive/drive.css'

const api = (): typeof window.cartable.cours => window.cartable.cours

/**
 * Dossier Drive joint dans Classroom, déplié sur place avec ses sous-dossiers (lecture seule). Le contenu est demandé
 * au premier dépliage, puis gardé tant que la ligne reste ouverte.
 */
export function DossierDrive({ id, nom, ouvertAuDepart = false }: { id: string; nom: string; ouvertAuDepart?: boolean }): React.JSX.Element {
  const [ouvert, setOuvert] = useState(ouvertAuDepart)
  const [liste, setListe] = useState<ListeDrive | null>(null)
  const [erreur, setErreur] = useState<ErreurAffichee | null>(null)
  const [chargement, setChargement] = useState(false)

  const charger = async (): Promise<void> => {
    setChargement(true)
    setErreur(null)
    try {
      const r = await api().listerDossier(id)
      if (r?.ok) setListe(r.liste)
      else setErreur(r?.erreur ?? { code: 'inconnue', titre: 'Dossier illisible' })
    } catch {
      setErreur({ code: 'inconnue', titre: 'Dossier illisible' })
    } finally {
      setChargement(false)
    }
  }
  // Pièce jointe qui vient de se révéler être un dossier : le clic de l'utilisateur voulait déjà l'ouvrir.
  useEffect(() => {
    if (ouvertAuDepart) void charger()
    // Une seule fois, au montage.
  }, [])
  const basculer = (): void => {
    setOuvert(!ouvert)
    if (!ouvert && !liste && !chargement) void charger()
  }

  return (
    <div className={`cours-dossier${ouvert ? ' ouvert' : ''}`}>
      <div className="cours-dossier-ligne">
        <button className="cours-dossier-tete" onClick={basculer} aria-expanded={ouvert} title={ouvert ? 'Replier le dossier' : 'Déplier le dossier'}>
          <ChevronRight size={15} strokeWidth={1.8} className="cours-dossier-chevron" />
          <span className="cours-dossier-icone">{ouvert ? <FolderOpen size={17} strokeWidth={1.7} /> : <Folder size={17} strokeWidth={1.7} />}</span>
          <span className="cours-dossier-nom">{nom}</span>
          {chargement ? <LoaderCircle size={14} className="tourne" /> : liste && <span className="cours-dossier-nombre">{liste.fichiers.length}</span>}
        </button>
        <BoutonDehors id={id} />
      </div>
      {ouvert && (liste || erreur) && (
        <motion.div className="cours-dossier-contenu" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}>
          {erreur && (
            <p className="cours-dossier-message">
              <span>
                {erreur.detail ? `${erreur.titre}. ${erreur.detail}` : erreur.titre}
                <CodeErreur code={codeGoogle(erreur.code)} className="cours-code" />
              </span>
              <button className="cours-lien-bouton" onClick={() => void charger()}>
                Réessayer
              </button>
            </p>
          )}
          {liste?.fichiers.length === 0 && <p className="cours-dossier-message">Ce dossier est vide.</p>}
          {liste?.fichiers.map((f) =>
            f.type === 'dossier' ? <DossierDrive key={f.id} id={f.dossierCible ?? f.id} nom={f.nom} /> : <Fichier key={f.id} fichier={f} />
          )}
          {liste && !liste.complet && <p className="cours-dossier-message">Seuls les 1 000 premiers éléments sont affichés.</p>}
        </motion.div>
      )}
    </div>
  )
}

function BoutonDehors({ id }: { id: string }): React.JSX.Element {
  return (
    <button className="cours-dossier-dehors" onClick={() => void api().ouvrirDriveNavigateur(id)} title="Ouvrir dans le navigateur" aria-label="Ouvrir dans le navigateur">
      <ExternalLink size={13} strokeWidth={1.7} />
    </button>
  )
}

/** PDF et documents Google : lecteur de Cartable. Autres fichiers : navigateur. */
function Fichier({ fichier: f }: { fichier: FichierDrive }): React.JSX.Element {
  const [ouverture, setOuverture] = useState(false)
  const [refus, setRefus] = useState<string | null>(null)

  const ouvrir = async (): Promise<void> => {
    if (!f.lisible) {
      void api().ouvrirDriveNavigateur(f.id)
      return
    }
    if (ouverture) return
    setOuverture(true)
    setRefus(null)
    try {
      const r = await api().ouvrirDrive(f.id)
      if (r && !r.ok) setRefus(r.message)
    } finally {
      setOuverture(false)
    }
  }

  return (
    <div className="cours-dossier-fichier">
      <div className="cours-dossier-ligne">
        <button className="cours-dossier-tete" onClick={() => void ouvrir()} title={f.lisible ? 'Ouvrir dans le lecteur' : 'Ouvrir dans le navigateur'}>
          <span className="cours-dossier-icone">
            {ouverture ? <LoaderCircle size={16} className="tourne" /> : <IconeFichier type={f.type} raccourci={f.mimeType.endsWith('.shortcut')} />}
          </span>
          <span className="cours-dossier-nom">{f.nom}</span>
          <span className="cours-dossier-nombre">{LIBELLES_TYPES[f.type]}</span>
        </button>
        <BoutonDehors id={f.id} />
      </div>
      {refus && <p className="cours-dossier-message">{refus}</p>}
    </div>
  )
}
