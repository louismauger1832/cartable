import { useEffect, useState } from 'react'
import { CloudDownload, Download, ExternalLink, FolderOpen, HardDriveDownload, RefreshCw, Trash2 } from 'lucide-react'
import type { ElementCopie, ErreurNextcloudAffichee, EtatCopies } from '../../../../shared/nextcloud'
import { codeNextcloud } from '../../../../shared/codes'
import { IconeFichier } from '../drive/IconeFichier'
import { formaterDate, formaterTaille } from '../drive/logique'
import { BoutonMenu, FilAriane, Menu, Vide, type Action, type Avis, type Etape, type PlaceMenu } from './Commun'
import { Confirmation } from './Dialogues'
import { actionMiseAJour, etiquette, trier } from './logique'
import { useDerniere } from './useNextcloud'

const RACINE: Etape[] = [{ id: null, nom: 'Mes fichiers' }]
/** Dossier affiché, gardé quand on quitte la page. */
const memoire = { fil: RACINE }

interface Props {
  copies: EtatCopies
  connecte: boolean
  maintenant: number
  surAvis: (a: Avis | null) => void
  /** Télécharge un élément (clic de Louis). */
  mettreAJour: (id: string) => void
  surAjouter: () => void
}

/** « Mes fichiers » : éléments ajoutés depuis le Nextcloud, lisibles hors ligne. */
export function MesFichiers({ copies, connecte, maintenant, surAvis, mettreAJour, surAjouter }: Props): React.JSX.Element {
  const [fil, setFilBrut] = useState(memoire.fil)
  const [elements, setElements] = useState<ElementCopie[] | null>(null)
  const [menu, setMenu] = useState<PlaceMenu | null>(null)
  const [aRetirer, setARetirer] = useState<ElementCopie | null>(null)
  const derniere = useDerniere()
  const dossier = fil[fil.length - 1].id
  const api = window.cartable.nextcloud

  const setFil = (f: Etape[]): void => {
    memoire.fil = f
    setFilBrut(f)
  }

  useEffect(() => {
    derniere(window.cartable.nextcloud.listerCopies(dossier), (liste) => {
      if (liste) setElements(trier(liste))
      else {
        // Dossier retiré entre-temps : retour au début.
        memoire.fil = RACINE
        setFilBrut(RACINE)
      }
    })
  }, [dossier, copies.revision, derniere])

  const echec = (e: ErreurNextcloudAffichee): void => surAvis({ ok: false, titre: e.titre, detail: e.detail, code: codeNextcloud(e.code) })
  const enregistrer = async (e: ElementCopie): Promise<void> => {
    const r = await api.enregistrerCopie(e.id)
    if (r && !r.ok) echec(r.erreur)
    else if (r?.valeur) surAvis({ ok: true, titre: `« ${e.nom} » est enregistré.` })
  }
  const ouvrir = async (e: ElementCopie): Promise<void> => {
    const r = await api.ouvrirCopie(e.id)
    if (r && !r.ok && r.erreur.code !== 'annule') echec(r.erreur)
  }
  const retirer = async (e: ElementCopie): Promise<void> => {
    setARetirer(null)
    const r = await api.retirerCopie(e.id)
    if (r && !r.ok) echec(r.erreur)
    else if (r) surAvis({ ok: true, titre: `« ${e.nom} » est retiré de Cartable.`, detail: 'Rien n’a changé sur ton Nextcloud.' })
  }

  const actions = (e: ElementCopie): Action[] => {
    const maj = actionMiseAJour(e)
    const liste: Action[] = []
    if (maj && connecte && !copies.autreCompte) liste.push({ libelle: maj, icone: CloudDownload, faire: () => mettreAJour(e.id) })
    if (!e.dossier && e.copies > 0) liste.push({ libelle: 'Enregistrer sous…', icone: Download, faire: () => void enregistrer(e) })
    if (connecte && !copies.autreCompte && e.etat !== 'supprime') liste.push({ libelle: 'Ouvrir dans le Nextcloud', icone: ExternalLink, faire: () => api.copieNavigateur(e.id) })
    if (e.racine || e.etat === 'supprime') liste.push({ libelle: 'Retirer de Cartable', icone: Trash2, faire: () => setARetirer(e) })
    return liste
  }

  const clic = (e: ElementCopie, bouton: HTMLElement): void => {
    if (e.dossier) setFil([...fil, { id: e.id, nom: e.nom }])
    else if (e.pdf && e.copies > 0) void ouvrir(e)
    else {
      const r = bouton.getBoundingClientRect()
      setMenu({ x: r.left + 40, y: r.bottom, actions: actions(e) })
    }
  }

  /** Éléments que Louis n'a plus que sur ce PC. */
  const retraits = aRetirer?.bilan.supprimes ?? 0

  return (
    <>
      <div className="nc-barre">
        <FilAriane fil={fil} surEtape={(i) => setFil(fil.slice(0, i + 1))} />
        <span className="nc-espace" />
        <button className="bouton" onClick={surAjouter} disabled={copies.stockage === 'index-illisible'}>
          <HardDriveDownload size={15} strokeWidth={1.8} /> Ajouter depuis le Nextcloud
        </button>
      </div>
      <div className="nc-liste">
        {elements?.length === 0 && (
          <Vide
            icone={FolderOpen}
            titre={dossier === null ? 'Rien ici pour l’instant' : 'Ce dossier est vide'}
            texte={dossier === null ? 'Ajoute des dossiers ou des fichiers de ton Nextcloud : tu pourras les lire même sans connexion.' : undefined}
          />
        )}
        {elements?.map((e) => {
          const t = etiquette(e)
          const possibles = actions(e)
          return (
            <div key={e.id} className="drive-ligne nc-ligne">
              <button className="nc-ligne-principal" onClick={(ev) => clic(e, ev.currentTarget)} title={e.nom}>
                <IconeFichier type={e.type} />
                <span className="drive-ligne-nom">{e.nom}</span>
                <span className={`nc-etiquette ${t.ton}`} title={t.titre ?? t.texte}>
                  {t.texte}
                </span>
                <span className="drive-ligne-date">{formaterDate(e.modifie, maintenant)}</span>
                <span className="drive-ligne-taille">{formaterTaille(e.taille)}</span>
              </button>
              {possibles.length > 0 ? <BoutonMenu nom={e.nom} surOuvrir={(x, y) => setMenu({ x, y, actions: possibles })} /> : <span className="nc-ligne-sans-menu" />}
            </div>
          )
        })}
      </div>
      {menu && menu.actions.length > 0 && <Menu {...menu} surFermer={() => setMenu(null)} />}
      {aRetirer && (
        <Confirmation titre={`Retirer « ${aRetirer.nom} » de Cartable ?`} action="Retirer de ce PC" danger={retraits > 0} surConfirmer={() => void retirer(aRetirer)} surFermer={() => setARetirer(null)}>
          <p>
            Seule la copie hors ligne de ce PC est effacée. <strong>Rien ne change sur ton Nextcloud.</strong>
          </p>
          {retraits > 0 && (
            <p className="nc-boite-erreur">
              {aRetirer.etat === 'supprime' ? 'Cet élément n’existe plus' : `${retraits} élément${retraits > 1 ? 's' : ''} de ce dossier n’existe${retraits > 1 ? 'nt' : ''} plus`} sur ton Nextcloud : c’est peut-être ta
              dernière copie. Utilise d’abord « Enregistrer sous… » si tu veux la garder.
            </p>
          )}
        </Confirmation>
      )}
    </>
  )
}

/** Bouton « Actualiser » : compare avec le Nextcloud, sans rien télécharger. */
export function BoutonVerifier({ copies, desactive }: { copies: EtatCopies; desactive: boolean }): React.JSX.Element {
  return (
    <button
      className="drive-bouton"
      disabled={desactive || copies.verification.enCours || copies.tache !== null}
      onClick={() => void window.cartable.nextcloud.verifierCopies()}
      title="Actualiser : comparer avec le Nextcloud (rien n’est téléchargé)"
      aria-label="Actualiser"
    >
      <RefreshCw size={15} strokeWidth={1.7} className={copies.verification.enCours ? 'tourne' : undefined} />
    </button>
  )
}
