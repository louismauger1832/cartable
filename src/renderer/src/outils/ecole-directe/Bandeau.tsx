import { useEffect, useState } from 'react'
import { AlertCircle, RefreshCw, School } from 'lucide-react'
import type { DonneesED, ErreurED, EtatED } from '../../../../shared/ecoledirecte'
import { CodeErreur } from '../../components/CodeErreur'
import { EclatCarte } from '../../components/EclatCarte'
import { depuis, initiales } from './logique'
import { ouvrirConnecteurs } from './api'

/** Horloge grossière pour « il y a 4 min » : un seul setState toutes les 30 s (rien par image). */
function useMaintenant(): Date {
  const [maintenant, setMaintenant] = useState(() => new Date())
  useEffect(() => {
    const id = window.setInterval(() => setMaintenant(new Date()), 30_000)
    return () => window.clearInterval(id)
  }, [])
  return maintenant
}

interface Props {
  etat: EtatED | null
  donnees: DonneesED | null
  erreur: ErreurED | null
  enCours: boolean
  peutActualiser: boolean
  surActualiser: () => void
}

/** Bandeau du haut : élève, classe, dernière actualisation, bouton « Actualiser », erreur éventuelle (avec son code). */
export function Bandeau({ etat, donnees, erreur, enCours, peutActualiser, surActualiser }: Props): React.JSX.Element {
  const maintenant = useMaintenant()
  const compte = etat?.compte ?? null
  const derniere = etat?.derniereMaj ?? donnees?.majLe ?? null
  const sousTitre = compte ? [compte.classe, compte.etablissement].filter(Boolean).join(' · ') : ''

  return (
    <header className="carte ed-bandeau">
      <EclatCarte />
      <div className="ed-avatar" aria-hidden>
        {compte ? initiales(compte.nom) : <School size={18} strokeWidth={1.8} />}
      </div>
      <div className="ed-identite">
        <div className="ed-nom">{compte?.nom ?? 'École Directe'}</div>
        <div className="ed-sous-titre">{sousTitre || (compte ? 'Élève' : 'Notes, emploi du temps et vie scolaire')}</div>
      </div>
      <div className="ed-bandeau-droite">
        {erreur && (donnees || peutActualiser) && (
          <div className="ed-bandeau-erreur" title={erreur.detail}>
            <AlertCircle size={14} strokeWidth={2} />
            <span>{erreur.titre}</span>
            <CodeErreur code={erreur.code || null} />
          </div>
        )}
        {!erreur && donnees?.manquantes && donnees.manquantes.length > 0 && (
          <div className="ed-bandeau-erreur" title="École Directe n’a pas répondu comme prévu pour cette rubrique : Cartable garde la dernière version connue. Réessaie plus tard.">
            <AlertCircle size={14} strokeWidth={2} />
            <span>Indisponible : {donnees.manquantes.join(', ')}</span>
            <CodeErreur code="CAR-610" />
          </div>
        )}
        {donnees && etat?.phase === 'double_auth' && (
          <button type="button" className="ed-lien" onClick={ouvrirConnecteurs} title="Paramètres → Connecteurs → École Directe">
            Question de sécurité à valider
          </button>
        )}
        <div className="ed-maj" title={derniere ? new Date(derniere).toLocaleString('fr-FR') : undefined}>
          {enCours ? 'Actualisation…' : derniere ? `Actualisé ${depuis(derniere, maintenant)}` : 'Pas encore actualisé'}
        </div>
        <button type="button" className="bouton ed-actualiser" disabled={!peutActualiser || enCours} onClick={surActualiser}>
          <RefreshCw size={15} strokeWidth={1.9} className={`ed-tourne${enCours ? ' actif' : ''}`} />
          Actualiser
        </button>
      </div>
    </header>
  )
}
