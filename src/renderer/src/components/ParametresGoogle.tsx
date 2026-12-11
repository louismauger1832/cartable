import { useState } from 'react'
import { CircleCheck, LoaderCircle, LogOut, UserRound } from 'lucide-react'
import { EclatCarte } from './EclatCarte'
import { VUES_GOOGLE } from '../../../shared/google'
import { fermerPdf } from './pdf/magasin'
import { useCompteGoogle } from './pdf/useGoogle'
import './pdf/pdf.css'

type Etape = 'repos' | 'confirmation' | 'en-cours' | 'fait' | 'echec'

/** Bloc « Compte Google » de la page Paramètres (jalon J3) : compte connecté, déconnexion après confirmation. */
export function ParametresGoogle(): React.JSX.Element {
  const compte = useCompteGoogle()
  const [etape, setEtape] = useState<Etape>('repos')

  const deconnecter = async (): Promise<void> => {
    setEtape('en-cours')
    const ok = await window.cartable.google.deconnecter()
    // Les PDF temporaires du compte sont effacés par le principal : les lecteurs ouverts sont fermés aussi.
    if (ok) for (const v of VUES_GOOGLE) fermerPdf(v)
    setEtape(ok ? 'fait' : 'echec')
  }

  const etat = compte === null ? '…' : compte.connecte ? 'Connecté' : 'Non connecté'

  return (
    <section className="carte bloc">
      <EclatCarte />
      <div className="bloc-entete">
        <div className="bloc-icone">
          <UserRound size={17} />
        </div>
        <div>
          <h2 className="bloc-titre">Compte Google</h2>
          <p className="bloc-sous-titre">Classroom et Gmail, une seule connexion</p>
        </div>
      </div>
      <div className="lignes">
        <div className="ligne">
          <span className="ligne-cle">État</span>
          <span className="ligne-valeur">{etat}</span>
        </div>
        <div className="ligne">
          <span className="ligne-cle">Compte</span>
          <span className="ligne-valeur">{compte?.compte ?? (compte?.connecte ? 'Ouvre Gmail pour l’afficher' : '—')}</span>
        </div>
      </div>
      <p className="google-param-note">
        La connexion est gardée sur ce PC entre deux lancements. Tes surlignages de PDF restent aussi sur ce PC.
      </p>
      <div className="maj-actions google-param-actions">
        {etape === 'confirmation' ? (
          <>
            <span className="google-param-question">Vider la session Google de Cartable ?</span>
            <button className="bouton principal" onClick={() => void deconnecter()}>
              <LogOut size={15} strokeWidth={1.8} /> Confirmer
            </button>
            <button className="bouton" onClick={() => setEtape('repos')}>
              Annuler
            </button>
          </>
        ) : (
          <>
            <button className="bouton" disabled={etape === 'en-cours'} onClick={() => setEtape('confirmation')}>
              {etape === 'en-cours' ? <LoaderCircle size={15} className="tourne" /> : <LogOut size={15} strokeWidth={1.8} />}
              Se déconnecter
            </button>
            {etape === 'fait' && (
              <span className="google-param-retour">
                <CircleCheck size={15} /> Session vidée : Classroom et Gmail redemandent la connexion.
              </span>
            )}
            {etape === 'echec' && <span className="google-param-retour echec">La session n’a pas pu être vidée entièrement.</span>}
          </>
        )}
      </div>
    </section>
  )
}
