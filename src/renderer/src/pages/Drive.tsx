import { HardDrive, LoaderCircle, Plug } from 'lucide-react'
import type { EtatGoogle } from '../../../shared/connecteurs'
import { codeEtatGoogle } from '../../../shared/codes'
import { CodeErreur } from '../components/CodeErreur'
import { LecteurIntegre } from '../components/pdf/LecteurIntegre'
import { Explorateur } from '../components/drive/Explorateur'
import { alignerMemoire, useEtatGoogle } from '../components/drive/useDrive'
import '../components/drive/drive.css'

/** État vide propre quand Google n'est pas connecté (ou plus utilisable). */
function NonConnecte({ etat }: { etat: EtatGoogle }): React.JSX.Element {
  const enCours = etat.phase === 'connexion'
  return (
    <div className="drive-non-connecte">
      <div className="drive-non-connecte-icone">{enCours ? <LoaderCircle size={28} className="tourne" /> : <HardDrive size={28} strokeWidth={1.6} />}</div>
      <h2>
        {enCours ? 'Connexion à Google en cours…' : 'Connecte ton compte Google'}
        <CodeErreur code={codeEtatGoogle(etat)} className="drive-code" />
      </h2>
      <p>
        {enCours
          ? 'Termine la connexion dans ton navigateur, puis reviens ici.'
          : 'Tes fichiers Drive s’affichent ici une fois ton compte connecté dans Paramètres → Connecteurs.'}
      </p>
      {etat.phase === 'erreur' && etat.erreur && <p className="drive-non-connecte-erreur">{etat.erreur.titre}</p>}
      {!enCours && (
        <button className="bouton principal" onClick={() => window.cartable.drive.ouvrirConnecteurs()}>
          <Plug size={15} strokeWidth={1.8} /> Ouvrir les Connecteurs
        </button>
      )}
    </div>
  )
}

/** Onglet Drive (J3b-2 D) : explorateur de Drive, PDF et documents Google ouverts dans le lecteur de Cartable. */
export function Drive(): React.JSX.Element {
  const google = useEtatGoogle()
  const connecte = google?.phase === 'connecte'

  // Avant de monter l'explorateur : un autre compte (ou une déconnexion) remet les fils d'Ariane à la racine.
  // (Les PDF ouverts du compte déconnecté sont fermés par le magasin du lecteur, pour les trois pages.)
  if (google) alignerMemoire(google)

  return (
    <LecteurIntegre origine="drive">
      <div className="drive-conteneur">{google === null ? null : connecte ? <Explorateur key={google.compte ?? ''} /> : <NonConnecte etat={google} />}</div>
    </LecteurIntegre>
  )
}
