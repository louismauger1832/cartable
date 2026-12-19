import { useCallback, useEffect, useRef, useState } from 'react'
import { CloudOff, Download, ExternalLink, FileUp, FolderInput, FolderOpen, FolderPlus, FolderUp, HardDriveDownload, LoaderCircle, Pencil, RefreshCw, RotateCw, Trash2, Upload } from 'lucide-react'
import type { ConflitNom, DemandeSuppression, ElementCloud, ErreurNextcloudAffichee, ListeCloud, Reponse, ResultatDeplacement } from '../../../../shared/nextcloud'
import { codeNextcloud } from '../../../../shared/codes'
import { IconeFichier } from '../drive/IconeFichier'
import { formaterDate, formaterTaille } from '../drive/logique'
import { BoutonMenu, FilAriane, Menu, Vide, type Action, type Avis, type Etape, type PlaceMenu } from './Commun'
import { ChoisirDossier, ConfirmerSuppression, ResoudreConflit, SaisirNom } from './Dialogues'
import { trier } from './logique'
import { useDerniere } from './useNextcloud'

const RACINE: Etape[] = [{ id: null, nom: 'Nextcloud' }]
const memoire = { fil: RACINE }

type Dialogue =
  | { type: 'dossier' }
  | { type: 'renommer'; element: ElementCloud }
  | { type: 'deplacer'; element: ElementCloud }
  | { type: 'conflit'; conflit: ConflitNom }
  | { type: 'supprimer'; demande: DemandeSuppression }

interface Props {
  maintenant: number
  /** Change à la fin de chaque envoi : la liste est relue. */
  envoisFinis: number
  surAvis: (a: Avis | null) => void
  /** Télécharge une copie hors ligne ; vrai si le téléchargement est lancé. */
  ajouter: (e: ElementCloud) => Promise<boolean>
}

/** Explorateur du Nextcloud, en direct. Chaque modification vient d'un clic, et n'est jamais rejouée toute seule. */
export function Parcourir({ maintenant, envoisFinis, surAvis, ajouter }: Props): React.JSX.Element {
  const [fil, setFilBrut] = useState(memoire.fil)
  const [liste, setListe] = useState<ListeCloud | null>(null)
  const [erreur, setErreur] = useState<ErreurNextcloudAffichee | null>(null)
  const [chargement, setChargement] = useState(true)
  const [menu, setMenu] = useState<PlaceMenu | null>(null)
  const [dialogue, setDialogue] = useState<Dialogue | null>(null)
  const [occupe, setOccupe] = useState(false)
  const [survol, setSurvol] = useState(false)
  const profondeur = useRef(0)
  const derniere = useDerniere()
  const dossier = fil[fil.length - 1].id
  const api = window.cartable.nextcloud

  const setFil = (f: Etape[]): void => {
    memoire.fil = f
    setListe(null)
    setFilBrut(f)
  }

  const charger = useCallback(() => {
    setChargement(true)
    derniere(window.cartable.nextcloud.lister(dossier), (r) => {
      setChargement(false)
      if (r?.ok) {
        setListe({ ...r.valeur, elements: trier(r.valeur.elements) })
        setErreur(null)
      } else if (r) {
        // Une liste qui n'est plus sûre n'est pas laissée à l'écran : on n'agit que sur ce qui vient d'être lu.
        setListe(null)
        setErreur(r.erreur)
      }
    })
  }, [dossier, derniere])
  useEffect(charger, [charger, envoisFinis])

  const echec = (e: ErreurNextcloudAffichee): void => {
    if (e.code !== 'annule') surAvis({ ok: false, titre: e.titre, detail: e.detail, code: codeNextcloud(e.code) })
  }

  /** Suite d'un renommage ou d'un déplacement : terminé, question sur le nom, ou échec affiché (jamais réessayé seul). */
  const suivre = (r: Reponse<ResultatDeplacement> | null, fait: string): void => {
    setDialogue(null)
    if (!r) return
    if (!r.ok) echec(r.erreur)
    else if (r.valeur.type === 'conflit') {
      setDialogue({ type: 'conflit', conflit: r.valeur.conflit })
      return
    } else surAvis({ ok: true, titre: fait, detail: r.valeur.note })
    charger()
  }

  const agir = async (f: () => Promise<void>): Promise<void> => {
    surAvis(null)
    setOccupe(true)
    try {
      await f()
    } finally {
      setOccupe(false)
    }
  }

  const demanderSuppression = (e: ElementCloud): Promise<void> =>
    agir(async () => {
      const r = await api.demanderSuppression(e.id)
      if (r?.ok) setDialogue({ type: 'supprimer', demande: r.valeur })
      else if (r) {
        echec(r.erreur)
        charger()
      }
    })

  const supprimer = (d: DemandeSuppression): Promise<void> =>
    agir(async () => {
      setDialogue(null)
      const r = await api.supprimer(d.jeton)
      if (r && !r.ok) echec(r.erreur)
      else if (r) surAvis({ ok: true, titre: `« ${d.nom} » est supprimé du Nextcloud.`, detail: d.filets.corbeille && !d.partage ? 'Regarde dans sa corbeille si tu veux le restaurer.' : undefined })
      charger()
    })

  const ouvrir = (e: ElementCloud): Promise<void> =>
    agir(async () => {
      const r = await api.ouvrir(e.id)
      if (r && !r.ok) echec(r.erreur)
    })

  const enregistrer = (e: ElementCloud): Promise<void> =>
    agir(async () => {
      const r = await api.enregistrer(e.id)
      if (r && !r.ok) echec(r.erreur)
      else if (r?.valeur) surAvis({ ok: true, titre: `« ${e.nom} » est enregistré.` })
    })

  const ajouterElement = (e: ElementCloud): Promise<void> =>
    agir(async () => {
      if (!(await ajouter(e))) return
      setListe((l) => l && { ...l, elements: l.elements.map((x) => (x.id === e.id ? { ...x, dansCartable: true } : x)) })
    })

  const envoyer = (quoi: 'fichiers' | 'dossier'): Promise<void> =>
    agir(async () => {
      const r = await api.choisirEtEnvoyer(dossier, quoi)
      if (r && !r.ok) echec(r.erreur)
    })

  const actions = (e: ElementCloud): Action[] => [
    ...(e.dansCartable ? [] : [{ libelle: 'Ajouter à Cartable', icone: HardDriveDownload, faire: () => void ajouterElement(e) }]),
    ...(e.dossier ? [] : [{ libelle: 'Enregistrer sous…', icone: Download, faire: () => void enregistrer(e) }]),
    { libelle: 'Ouvrir dans le Nextcloud', icone: ExternalLink, faire: () => api.ouvrirNavigateur(e.id) },
    ...(e.droits.modifier
      ? [
          { libelle: 'Renommer…', icone: Pencil, faire: () => setDialogue({ type: 'renommer', element: e }) },
          { libelle: 'Déplacer…', icone: FolderInput, faire: () => setDialogue({ type: 'deplacer', element: e }) }
        ]
      : []),
    ...(e.droits.supprimer ? [{ libelle: 'Supprimer du Nextcloud…', icone: Trash2, danger: true, faire: () => void demanderSuppression(e) }] : [])
  ]

  const clic = (e: ElementCloud, bouton: HTMLElement): void => {
    if (e.dossier) setFil([...fil, { id: e.id, nom: e.nom }])
    else if (e.pdf) void ouvrir(e)
    else {
      const r = bouton.getBoundingClientRect()
      setMenu({ x: r.left + 40, y: r.bottom, actions: actions(e) })
    }
  }

  // ---------- Dépôt de fichiers (aucun rendu par mouvement : seulement à l'entrée et à la sortie) ----------

  const ecriture = liste?.ecriture ?? false
  const deFichiers = (e: React.DragEvent): boolean => e.dataTransfer.types.includes('Files')
  const depot = {
    onDragEnter: (e: React.DragEvent): void => {
      if (deFichiers(e) && ++profondeur.current === 1) setSurvol(true)
    },
    onDragOver: (e: React.DragEvent): void => {
      if (!deFichiers(e)) return
      e.preventDefault()
      e.dataTransfer.dropEffect = ecriture ? 'copy' : 'none'
    },
    onDragLeave: (e: React.DragEvent): void => {
      if (!deFichiers(e) || --profondeur.current > 0) return
      profondeur.current = 0
      setSurvol(false)
    },
    onDrop: (e: React.DragEvent): void => {
      if (!deFichiers(e)) return
      e.preventDefault()
      profondeur.current = 0
      setSurvol(false)
      const fichiers = [...e.dataTransfer.files]
      if (!ecriture || fichiers.length === 0) return
      void agir(async () => {
        const r = await api.envoyerDepot(dossier, fichiers)
        if (r && !r.ok) echec(r.erreur)
      })
    }
  }

  const menuEnvoi = (bouton: HTMLElement): void => {
    const r = bouton.getBoundingClientRect()
    setMenu({
      x: r.left,
      y: r.bottom + 4,
      actions: [
        { libelle: 'Des fichiers…', icone: FileUp, faire: () => void envoyer('fichiers') },
        { libelle: 'Un dossier…', icone: FolderUp, faire: () => void envoyer('dossier') }
      ]
    })
  }

  return (
    <>
      <div className="nc-barre">
        <FilAriane fil={fil} surEtape={(i) => setFil(fil.slice(0, i + 1))} />
        <span className="nc-espace" />
        {occupe && <LoaderCircle size={15} className="tourne nc-occupe" aria-label="En cours" />}
        <button className="bouton" disabled={!ecriture || occupe} onClick={() => setDialogue({ type: 'dossier' })}>
          <FolderPlus size={15} strokeWidth={1.8} /> Nouveau dossier
        </button>
        <button className="bouton principal" disabled={!ecriture || occupe} aria-haspopup="menu" onClick={(e) => menuEnvoi(e.currentTarget)}>
          <Upload size={15} strokeWidth={1.8} /> Envoyer
        </button>
        <button className="drive-bouton" onClick={charger} disabled={chargement} title="Actualiser" aria-label="Actualiser">
          <RefreshCw size={15} strokeWidth={1.7} className={chargement ? 'tourne' : undefined} />
        </button>
      </div>

      <div className="nc-zone" {...depot}>
        <div className="nc-liste">
          {!liste && chargement && (
            <p className="nc-boite-note">
              <LoaderCircle size={15} className="tourne" /> Chargement…
            </p>
          )}
          {!liste && !chargement && erreur && (
            <Vide icone={CloudOff} titre={erreur.titre} texte={erreur.detail} code={codeNextcloud(erreur.code)}>
              <button className="bouton principal" onClick={charger}>
                <RotateCw size={15} strokeWidth={1.8} /> Réessayer
              </button>
              {fil.length > 1 && (
                <button className="bouton" onClick={() => setFil(RACINE)}>
                  Revenir à la racine
                </button>
              )}
            </Vide>
          )}
          {liste?.elements.length === 0 && <Vide icone={FolderOpen} titre="Ce dossier est vide" texte={ecriture ? 'Dépose des fichiers ou des dossiers ici pour les envoyer.' : undefined} />}
          {liste?.elements.map((e) => (
            <div key={e.nom} className="drive-ligne nc-ligne">
              <button className="nc-ligne-principal" disabled={occupe} onClick={(ev) => clic(e, ev.currentTarget)} title={e.nom}>
                <IconeFichier type={e.type} />
                <span className="drive-ligne-nom">{e.nom}</span>
                {e.dansCartable ? (
                  <span className="nc-etiquette ok" title="Présent dans Mes fichiers">
                    Dans Cartable
                  </span>
                ) : (
                  <span />
                )}
                <span className="drive-ligne-date">{formaterDate(e.modifie, maintenant)}</span>
                <span className="drive-ligne-taille">{formaterTaille(e.taille)}</span>
              </button>
              <BoutonMenu nom={e.nom} surOuvrir={(x, y) => setMenu({ x, y, actions: actions(e) })} />
            </div>
          ))}
        </div>
        <div className={`nc-depot${survol ? ' visible' : ''}`} aria-hidden>
          <Upload size={28} strokeWidth={1.6} />
          <span>{ecriture ? `Envoyer dans « ${fil[fil.length - 1].nom} »` : 'Tu ne peux pas envoyer dans ce dossier'}</span>
        </div>
      </div>

      {menu && <Menu {...menu} surFermer={() => setMenu(null)} />}
      {dialogue?.type === 'dossier' && (
        <SaisirNom
          titre="Nouveau dossier sur le Nextcloud"
          action="Créer"
          surFermer={() => setDialogue(null)}
          surValider={async (nom) => {
            const r = await api.creerDossier(dossier, nom)
            if (r && !r.ok) return r.erreur
            setDialogue(null)
            charger()
            return null
          }}
        />
      )}
      {dialogue?.type === 'renommer' && (
        <SaisirNom
          titre={`Renommer « ${dialogue.element.nom} »`}
          initial={dialogue.element.nom}
          action="Renommer"
          surFermer={() => setDialogue(null)}
          surValider={async (nom) => {
            const r = await api.renommer(dialogue.element.id, nom)
            if (r && !r.ok && r.erreur.code === 'nom') return r.erreur
            suivre(r, `« ${dialogue.element.nom} » est renommé.`)
            return null
          }}
        />
      )}
      {dialogue?.type === 'deplacer' && (
        <ChoisirDossier
          element={dialogue.element}
          depuis={dossier}
          surFermer={() => setDialogue(null)}
          surChoisir={(vers) => {
            const { element } = dialogue
            setDialogue(null)
            void agir(async () => suivre(await api.deplacer(element.id, vers), `« ${element.nom} » est déplacé.`))
          }}
        />
      )}
      {dialogue?.type === 'conflit' && (
        <ResoudreConflit
          conflit={dialogue.conflit}
          surFermer={() => setDialogue(null)}
          surChoisir={(choix) => {
            const { conflit } = dialogue
            setDialogue(null)
            void agir(async () => suivre(await api.resoudreConflit(conflit.jeton, choix), choix === 'garder' ? 'Les deux sont gardés.' : `« ${conflit.nom} » est remplacé.`))
          }}
        />
      )}
      {dialogue?.type === 'supprimer' && <ConfirmerSuppression demande={dialogue.demande} surFermer={() => setDialogue(null)} surConfirmer={() => void supprimer(dialogue.demande)} />}
    </>
  )
}
