import { CalendarCheck, CircleAlert, CircleCheck, RefreshCw } from 'lucide-react'
import { depuisQuand, libelleEcheance, type ConnexionAgenda, type EtatAgenda } from '../../../../shared/agenda'
import { codeGoogle } from '../../../../shared/codes'
import { CodeErreur } from '../CodeErreur'

/** Pièces communes à l'onglet Agenda et à l'Accueil (J3b-2 C). */

/** État « Connecte ton compte Google » (contenu d'une carte). */
export function EtatConnexion({ connexion }: { connexion: ConnexionAgenda }): React.JSX.Element {
  const reconnecter = connexion === 'reconnecter'
  return (
    <div className="ag-connexion">
      <div className="ag-connexion-icone">
        <CalendarCheck size={26} strokeWidth={1.7} />
      </div>
      <div className="ag-connexion-titre">
        {reconnecter ? 'Reconnecte ton compte Google' : 'Connecte ton compte Google'}
        <CodeErreur code={reconnecter ? 'CAR-208' : 'CAR-202'} className="ag-code" />
      </div>
      <p className="ag-connexion-detail">
        {reconnecter
          ? 'L’autorisation Google a expiré. Reconnecte-toi dans Paramètres → Connecteurs pour retrouver tes évaluations et ton agenda.'
          : 'Connecte ton compte Google dans Paramètres → Connecteurs pour retrouver tes évaluations et ton agenda.'}
      </p>
      <button type="button" className="bouton principal" onClick={() => void window.cartable.agenda.ouvrirPage('parametres')}>
        Ouvrir les Connecteurs
      </button>
    </div>
  )
}

/** « Mis à jour il y a 3 min » + bouton Actualiser. */
export function IndicateurMaj({ etat, maintenant }: { etat: EtatAgenda; maintenant: Date }): React.JSX.Element | null {
  if (etat.connexion !== 'connecte') return null
  const texte = etat.actualisation
    ? 'Mise à jour…'
    : etat.erreur
      ? `${etat.erreur.titre}${etat.majLe ? ` · mis à jour ${depuisQuand(etat.majLe, maintenant)}` : ''}`
      : etat.majLe
        ? `Mis à jour ${depuisQuand(etat.majLe, maintenant)}`
        : 'Pas encore mis à jour'
  return (
    <div className="ag-maj">
      <span className={`ag-maj-texte${etat.erreur && !etat.actualisation ? ' alerte' : ''}`} title={etat.erreur?.detail}>
        {texte}
      </span>
      {etat.erreur && !etat.actualisation && <CodeErreur code={codeGoogle(etat.erreur.code)} />}
      <button
        type="button"
        className="ag-bouton-icone"
        aria-label="Actualiser"
        title="Actualiser"
        disabled={etat.actualisation}
        onClick={() => void window.cartable.agenda.actualiser(true)}
      >
        <RefreshCw size={15} className={etat.actualisation ? 'ag-tourne' : undefined} />
      </button>
    </div>
  )
}

/** Pastille « J-n » : couleur selon la proximité (≤ 2 jours, ≤ 7 jours, passée). */
export function BadgeEcheance({ date, aujourdhui }: { date: string; aujourdhui: string }): React.JSX.Element {
  const { jours, texte } = libelleEcheance(date, aujourdhui)
  const classe = jours < 0 ? ' passee' : jours <= 2 ? ' urgent' : jours <= 7 ? ' proche' : ''
  return <span className={`ag-badge${classe}`}>{texte}</span>
}

export function Message({ ok, titre, detail, code }: { ok: boolean; titre: string; detail?: string; code?: string }): React.JSX.Element {
  return (
    <div className={`ag-message ${ok ? 'ok' : 'erreur'}`} role="status">
      {ok ? <CircleCheck size={15} /> : <CircleAlert size={15} />}
      <div>
        <div>
          {titre}
          <CodeErreur code={code} className="ag-code" />
        </div>
        {detail && <div className="ag-message-detail">{detail}</div>}
      </div>
    </div>
  )
}
