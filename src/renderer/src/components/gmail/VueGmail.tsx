import { useEffect, useState } from 'react'
import { AlertTriangle, ExternalLink, MailSearch, Plug, RefreshCw } from 'lucide-react'
import { BOITE_RECEPTION, type EtatGmail } from '../../../../shared/gmail'
import { codeGoogle } from '../../../../shared/codes'
import { EclatCarte } from '../EclatCarte'
import { CodeErreur } from '../CodeErreur'
import { ColonneDossiers, oublierDeplies } from './ColonneDossiers'
import { LectureFil } from './LectureFil'
import { ListeFils } from './ListeFils'
import { ilYA, trouverDossier } from './format'
import { useArbreGmail, useEtatGmail, useFils } from './useGmail'
import { prendreMailDemande, surOuvrirMail } from '../agenda/aller'
import './gmail.css'

/** « mis à jour il y a … », recalculé toutes les 30 s (seul ce texte se re-rend). */
function MajDepuis({ majA }: { majA: number | null }): React.JSX.Element {
  const [maintenant, setMaintenant] = useState(Date.now)
  useEffect(() => {
    setMaintenant(Date.now())
    const minuterie = window.setInterval(() => setMaintenant(Date.now()), 30_000)
    return () => window.clearInterval(minuterie)
  }, [majA])
  return <span className="gm-maj">{ilYA(majA, maintenant)}</span>
}

function NonConnecte(): React.JSX.Element {
  // Les noms des dossiers dépliés (ceux des professeurs) ne restent pas après une déconnexion.
  useEffect(oublierDeplies, [])
  return (
    <div className="page page-centree">
      <div className="carte gm-connexion">
        <EclatCarte />
        <span className="bloc-icone">
          <Plug size={18} />
        </span>
        <h2 className="gm-connexion-titre">
          Connecte ton compte Google
          <CodeErreur code="CAR-202" className="gm-code" />
        </h2>
        <p className="gm-connexion-texte">Ta boîte Gmail s’affichera ici, avec tes dossiers de professeurs, dès que ton compte du lycée sera connecté.</p>
        <button type="button" className="bouton principal" onClick={() => window.cartable.gmail.allerConnecteurs()}>
          Paramètres → Connecteurs
        </button>
      </div>
    </div>
  )
}

/** Onglet Gmail natif : dossiers à gauche, liste des fils, lecture du mail. */
export function VueGmail(): React.JSX.Element | null {
  const etat = useEtatGmail()
  if (!etat) return null
  if (etat.connexion === 'non_connecte') return <NonConnecte />
  // Autre compte : toute la page repart de zéro (dossier, liste et mail ouverts étaient ceux de l'ancien compte).
  return <Boite key={etat.compte?.toLowerCase() ?? ''} etat={etat} />
}

function Boite({ etat }: { etat: EtatGmail }): React.JSX.Element {
  const arbre = useArbreGmail()
  const [dossierId, setDossierId] = useState(BOITE_RECEPTION)
  const [filId, setFilId] = useState<string | null>(() => prendreMailDemande())
  // Fil demandé par la recherche globale pendant que la page est ouverte.
  useEffect(() => surOuvrirMail(setFilId), [])
  const liste = useFils(dossierId)

  const choisirDossier = (id: string): void => {
    if (id !== dossierId) setFilId(null)
    setDossierId(id)
  }
  const titre = dossierId === BOITE_RECEPTION ? 'Boîte de réception' : (arbre && trouverDossier(arbre.libelles, dossierId)?.chemin.replace(/\//g, ' › ')) || 'Dossier'

  return (
    <div className="gm-page">
      <header className="gm-entete">
        <div className="gm-entete-texte">
          <h1 className="page-titre">Gmail</h1>
          {etat.compte && <p className="page-sous-titre">{etat.compte}</p>}
        </div>
        <div className="gm-entete-actions">
          <MajDepuis majA={etat.majA} />
          <button
            type="button"
            className="gm-icone-bouton"
            onClick={() => void window.cartable.gmail.actualiser()}
            disabled={etat.enCours || etat.connexion !== 'connecte'}
            title="Actualiser"
            aria-label="Actualiser"
          >
            <RefreshCw size={16} className={etat.enCours ? 'gm-tourne' : undefined} />
          </button>
          <button type="button" className="gm-icone-bouton" onClick={() => window.cartable.gmail.ouvrirDansGmail(filId)} title="Ouvrir dans Gmail (navigateur)" aria-label="Ouvrir dans Gmail">
            <ExternalLink size={16} />
          </button>
        </div>
      </header>

      {etat.connexion === 'reconnexion' && (
        <div className="gm-bandeau">
          <AlertTriangle size={15} />
          <span>
            Ta connexion Google a expiré : tu vois les mails gardés sur ce PC.
            <CodeErreur code="CAR-503" className="gm-code" />
          </span>
          <button type="button" className="gm-lien-bouton" onClick={() => window.cartable.gmail.allerConnecteurs()}>
            Reconnecter
          </button>
        </div>
      )}
      {etat.connexion === 'connecte' && etat.erreur && (
        <div className="gm-bandeau">
          <AlertTriangle size={15} />
          <span>
            {etat.erreur.titre}
            {etat.erreur.detail ? ` — ${etat.erreur.detail}` : ''}
            <CodeErreur code={codeGoogle(etat.erreur.code)} className="gm-code" />
          </span>
        </div>
      )}

      <div className="gm-grille">
        <section className="carte gm-colonne">
          <EclatCarte />
          <ColonneDossiers arbre={arbre} choisi={dossierId} surChoix={choisirDossier} />
        </section>
        <section className="carte gm-colonne">
          <EclatCarte />
          <h2 className="gm-colonne-titre" title={titre}>
            {titre}
          </h2>
          <div className="gm-defilement">
            <ListeFils liste={liste} filId={filId} surChoix={setFilId} />
          </div>
        </section>
        <section className="carte gm-colonne gm-colonne-lecture">
          <EclatCarte />
          {filId ? (
            <LectureFil key={filId} filId={filId} />
          ) : (
            <div className="gm-etat-vide">
              <MailSearch size={28} strokeWidth={1.5} />
              <p className="gm-etat-titre">Choisis un mail</p>
              <p className="gm-etat-detail">Il s’ouvrira ici et sera marqué comme lu.</p>
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
