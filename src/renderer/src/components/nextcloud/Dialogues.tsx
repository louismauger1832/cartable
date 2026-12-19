import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { ChevronRight, LoaderCircle } from 'lucide-react'
import type { ChoixConflit, ConflitNom, DemandeSuppression, ElementCloud, ErreurNextcloudAffichee, EtatEnvoi } from '../../../../shared/nextcloud'
import { codeNextcloud } from '../../../../shared/codes'
import { CodeErreur } from '../CodeErreur'
import { formaterDate, formaterTaille } from '../drive/logique'
import { IconeFichier } from '../drive/IconeFichier'
import { Boite, BoutonAction, FilAriane, useBoitesOuvertes, type Etape } from './Commun'
import { sortAncien, trier } from './logique'
import { useDerniere } from './useNextcloud'

/** Ce que devient l'ancien fichier : en rouge quand c'est définitif. Toujours affiché avant les boutons. */
export function SortAncien({ sort }: { sort: { definitif: boolean; texte: string } }): React.JSX.Element {
  return sort.definitif ? (
    <p className="nc-definitif" role="alert">
      {sort.texte}
    </p>
  ) : (
    <p>{sort.texte}</p>
  )
}

/** Question simple. « Annuler » a le focus : la touche Entrée ne confirme jamais par accident. */
export function Confirmation({
  titre,
  children,
  action,
  danger = false,
  surConfirmer,
  surFermer
}: {
  titre: string
  children: ReactNode
  action: string
  danger?: boolean
  surConfirmer: () => void
  surFermer: () => void
}): React.JSX.Element {
  return (
    <Boite titre={titre} surFermer={surFermer}>
      <div className="nc-boite-texte">{children}</div>
      <div className="nc-boite-actions">
        <button className="bouton" data-focus onClick={surFermer}>
          Annuler
        </button>
        <BoutonAction className={`bouton ${danger ? 'nc-danger' : 'principal'}`} onClick={surConfirmer}>
          {action}
        </BoutonAction>
      </div>
    </Boite>
  )
}

/** Suppression sur le Nextcloud : nomme l'élément, dit ce qui part avec, ne promet la corbeille que si elle est détectée. */
export function ConfirmerSuppression({ demande, surConfirmer, surFermer }: { demande: DemandeSuppression; surConfirmer: () => void; surFermer: () => void }): React.JSX.Element {
  const { nom, dossier, taille, filets, partage } = demande
  return (
    <Confirmation titre={`Supprimer « ${nom} » du Nextcloud ?`} action="Supprimer du Nextcloud" danger surConfirmer={surConfirmer} surFermer={surFermer}>
      {dossier && (
        <p>
          C’est un dossier : <strong>tout son contenu part avec{taille !== null ? ` (${formaterTaille(taille)})` : ''}</strong>.
        </p>
      )}
      {partage ? (
        <p>C’est un partage ou un espace relié à ton Nextcloud : le supprimer t’en retire l’accès, et il ne va sans doute pas dans la corbeille.</p>
      ) : (
        <SortAncien sort={sortAncien(filets, 'corbeille')} />
      )}
      <p>Les copies hors ligne de Cartable ne sont pas touchées.</p>
    </Confirmation>
  )
}

export function SaisirNom({
  titre,
  initial = '',
  action,
  surValider,
  surFermer
}: {
  titre: string
  initial?: string
  action: string
  /** Renvoie l'erreur à afficher sous le champ, ou null si c'est fait. */
  surValider: (nom: string) => Promise<ErreurNextcloudAffichee | null>
  surFermer: () => void
}): React.JSX.Element {
  const [nom, setNom] = useState(initial)
  const [occupe, setOccupe] = useState(false)
  const [erreur, setErreur] = useState<ErreurNextcloudAffichee | null>(null)
  const pret = !occupe && nom.trim() !== '' && nom.trim() !== initial
  const valider = async (): Promise<void> => {
    if (!pret) return
    setOccupe(true)
    setErreur(await surValider(nom))
    setOccupe(false)
  }
  return (
    <Boite titre={titre} surFermer={surFermer}>
      <input
        className="nc-champ"
        data-focus
        value={nom}
        aria-label="Nom"
        spellCheck={false}
        autoComplete="off"
        onFocus={(e) => {
          // Renommage : l'extension n'est pas sélectionnée.
          const point = initial.lastIndexOf('.')
          e.target.setSelectionRange(0, point > 0 ? point : initial.length)
        }}
        onChange={(e) => {
          setNom(e.target.value)
          setErreur(null)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') void valider()
        }}
      />
      {erreur && (
        <p className="nc-boite-erreur" role="alert">
          {[erreur.titre, erreur.detail].filter(Boolean).join('. ')}
          <CodeErreur code={codeNextcloud(erreur.code)} className="nc-code" />
        </p>
      )}
      <div className="nc-boite-actions">
        <button className="bouton" onClick={surFermer}>
          Annuler
        </button>
        <BoutonAction className="bouton principal" disabled={!pret} onClick={() => void valider()}>
          {occupe && <LoaderCircle size={15} className="tourne" />}
          {action}
        </BoutonAction>
      </div>
    </Boite>
  )
}

/** Choix du dossier de destination d'un déplacement (`depuis` : dossier où se trouve l'élément). */
export function ChoisirDossier({
  element,
  depuis,
  surChoisir,
  surFermer
}: {
  element: ElementCloud
  depuis: string | null
  surChoisir: (dossier: string | null) => void
  surFermer: () => void
}): React.JSX.Element {
  const [fil, setFil] = useState<Etape[]>([{ id: null, nom: 'Nextcloud' }])
  const [dossiers, setDossiers] = useState<ElementCloud[] | null>(null)
  const [erreur, setErreur] = useState<{ titre: string; code: string } | null>(null)
  const [ecriture, setEcriture] = useState(false)
  const derniere = useDerniere()
  const courant = fil[fil.length - 1].id

  const charger = useCallback(() => {
    setDossiers(null)
    setErreur(null)
    derniere(window.cartable.nextcloud.lister(courant), (r) => {
      if (!r?.ok) {
        setErreur(r ? { titre: r.erreur.titre, code: codeNextcloud(r.erreur.code) } : { titre: 'Liste impossible', code: 'CAR-327' })
        return
      }
      // Le dossier déplacé n'est pas proposé (le principal refuse de toute façon de le mettre dans lui-même).
      setDossiers(trier(r.valeur.elements.filter((e) => e.dossier && e.id !== element.id)))
      setEcriture(r.valeur.ecriture)
    })
  }, [courant, derniere, element.id])
  useEffect(charger, [charger])

  return (
    <Boite titre={`Déplacer « ${element.nom} » vers…`} surFermer={surFermer}>
      <FilAriane fil={fil} surEtape={(i) => setFil(fil.slice(0, i + 1))} />
      <div className="nc-choix-dossiers">
        {erreur ? (
          <p className="nc-boite-erreur">
            {erreur.titre}
            <CodeErreur code={erreur.code} className="nc-code" />
          </p>
        ) : !dossiers ? (
          <p className="nc-boite-note">
            <LoaderCircle size={14} className="tourne" /> Chargement…
          </p>
        ) : dossiers.length === 0 ? (
          <p className="nc-boite-note">Aucun sous-dossier.</p>
        ) : (
          dossiers.map((d) => (
            <button key={d.id} className="nc-choix-dossier" onClick={() => setFil([...fil, { id: d.id, nom: d.nom }])}>
              <IconeFichier type="dossier" />
              <span>{d.nom}</span>
              <ChevronRight size={15} strokeWidth={1.7} />
            </button>
          ))
        )}
      </div>
      <div className="nc-boite-actions">
        <button className="bouton" data-focus onClick={surFermer}>
          Annuler
        </button>
        <BoutonAction className="bouton principal" disabled={!dossiers || !ecriture || courant === depuis} onClick={() => surChoisir(courant)}>
          Déplacer ici
        </BoutonAction>
      </div>
    </Boite>
  )
}

interface Version {
  titre: string
  dossier: boolean
  taille: number | null
  modifie: string | null
}

function Comparaison({ versions }: { versions: Version[] }): React.JSX.Element {
  const maintenant = Date.now()
  return (
    <div className="nc-comparaison">
      {versions.map((v) => (
        <div key={v.titre}>
          <span className="nc-comparaison-titre">{v.titre}</span>
          <span>{[v.dossier ? 'Dossier' : formaterTaille(v.taille), v.modifie && `modifié : ${formaterDate(v.modifie, maintenant)}`].filter(Boolean).join(' · ')}</span>
        </div>
      ))}
    </div>
  )
}

/** Nom déjà pris en renommant ou en déplaçant. Rien n'a encore été fait. */
export function ResoudreConflit({ conflit, surChoisir, surFermer }: { conflit: ConflitNom; surChoisir: (c: 'garder' | 'remplacer') => void; surFermer: () => void }): React.JSX.Element {
  return (
    <Boite titre={`« ${conflit.nom} » existe déjà à cet endroit`} surFermer={surFermer}>
      <Comparaison versions={[{ titre: 'Déjà en place', ...conflit.existant }]} />
      <div className="nc-boite-texte">
        <p>« Garder les deux » utilisera le nom « {conflit.nomLibre} ».</p>
        {conflit.remplacable && (
          <p>
            « Remplacer » met le nouveau à la place, puis supprime l’ancien.{' '}
          </p>
        )}
        {conflit.remplacable && <SortAncien sort={sortAncien(conflit.filets, 'corbeille')} />}
      </div>
      <div className="nc-boite-actions">
        <button className="bouton" data-focus onClick={surFermer}>
          Annuler
        </button>
        {conflit.remplacable && (
          <BoutonAction className="bouton nc-danger" onClick={() => surChoisir('remplacer')}>
            Remplacer
          </BoutonAction>
        )}
        <BoutonAction onClick={() => surChoisir('garder')}>Garder les deux</BoutonAction>
      </div>
    </Boite>
  )
}

const LIBELLES: Record<ChoixConflit, string> = { garder: 'Garder les deux', remplacer: 'Remplacer', fusionner: 'Fusionner', ignorer: 'Ignorer' }

/**
 * Nom déjà pris pendant un envoi : l'envoi attend la réponse de Louis, aucun choix n'est fait à sa place. Fermer la boîte ne
 * répond pas : l'envoi reste en pause, avec un bouton « Répondre ». Elle surgit toute seule : elle attend donc que les autres boîtes
 * et menus soient fermés, et ses boutons ne répondent pas tout de suite.
 */
export function QuestionEnvoi({ envoi, surFermer }: { envoi: EtatEnvoi; surFermer: () => void }): React.JSX.Element | null {
  const [pourTous, setPourTous] = useState(false)
  const ouvertes = useBoitesOuvertes()
  const [admise, setAdmise] = useState(false)
  useEffect(() => {
    if (ouvertes === 0) setAdmise(true)
  }, [ouvertes])
  const q = envoi.question
  if (!q || !admise) return null
  const remplacement = sortAncien(q.filets, q.miseDeCote ? 'corbeille' : 'ecrase')
  const api = window.cartable.nextcloud
  return (
    <Boite titre={`« ${q.nom} » existe déjà sur le Nextcloud`} surFermer={surFermer}>
      <Comparaison
        versions={[
          { titre: 'Sur ce PC', dossier: q.dossier, ...q.local },
          { titre: 'Sur le Nextcloud', ...q.existant }
        ]}
      />
      <div className="nc-boite-texte">
        <p>« Garder les deux » enverra sous le nom « {q.nomLibre} ».</p>
        {q.choix.includes('remplacer') && (
          <>
            <p>
              {q.miseDeCote
                ? '« Remplacer » met la version du Nextcloud de côté, envoie la tienne à sa place, puis supprime l’ancienne.'
                : '« Remplacer » écrase la version du Nextcloud : Cartable ne peut pas la mettre de côté (droits insuffisants, ou numéro du fichier inconnu).'}
            </p>
            <SortAncien sort={remplacement} />
          </>
        )}
        {q.choix.includes('fusionner') && <p>« Fusionner » ajoute tes fichiers dans le dossier existant. La question reviendra pour chaque nom déjà pris.</p>}
      </div>
      <label className="nc-case">
        <input type="checkbox" checked={pourTous} onChange={(e) => setPourTous(e.target.checked)} />
        Faire pareil pour les {q.dossier ? 'dossiers' : 'fichiers'} suivants de cet envoi
      </label>
      {q.choix.includes('remplacer') && remplacement.definitif && (
        <p className="nc-definitif">Avec cette case et « Remplacer », chaque fichier suivant déjà présent sera lui aussi écrasé pour de bon, sans nouvelle question.</p>
      )}
      <div className="nc-boite-actions">
        <BoutonAction onClick={() => void api.annulerEnvoi(envoi.id)}>Annuler l’envoi</BoutonAction>
        <span className="nc-espace" />
        {[...q.choix].reverse().map((c) => (
          <BoutonAction key={c} className={`bouton${c === 'remplacer' ? ' nc-danger' : ''}`} onClick={() => void api.repondreConflit(envoi.id, q.id, c, pourTous)}>
            {LIBELLES[c]}
          </BoutonAction>
        ))}
      </div>
    </Boite>
  )
}
