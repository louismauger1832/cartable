import { useEffect, useState } from 'react'
import { CircleAlert, CircleCheck, FileKey, GraduationCap, LoaderCircle, LogIn, LogOut, PlugZap, X } from 'lucide-react'
import {
  ETAT_GOOGLE_VIDE,
  type ErreurAffichee,
  type EtatGoogle,
  type PhaseGoogle,
  type ResultatGoogle,
  type ResultatTestGoogle
} from '../../../../shared/connecteurs'
import { codeEtatGoogle, codeGoogle } from '../../../../shared/codes'
import { EclatCarte } from '../EclatCarte'
import { CodeErreur } from '../CodeErreur'

const LIBELLES: Record<PhaseGoogle, string> = {
  non_configure: 'Non configuré',
  deconnecte: 'Déconnecté',
  connexion: 'Connexion en cours…',
  connecte: 'Connecté',
  erreur: 'Erreur'
}

type Retour = { ok: boolean; titre: string; detail?: string; code?: string } | null

function useEtatGoogle(): [EtatGoogle | null, (e: EtatGoogle) => void] {
  const [etat, setEtat] = useState<EtatGoogle | null>(null)
  useEffect(() => {
    let actif = true
    void window.cartable.connecteurs.google.etat().then((e) => actif && setEtat(e ?? ETAT_GOOGLE_VIDE))
    const desabonner = window.cartable.connecteurs.google.surChangement(setEtat)
    return () => {
      actif = false
      desabonner()
    }
  }, [])
  return [etat, setEtat]
}

function BlocMessage({ ok, titre, detail, code }: { ok: boolean; titre: string; detail?: string; code?: string }): React.JSX.Element {
  return (
    <div className={`cx-message${ok ? ' ok' : ' erreur'}`} role="status">
      {ok ? <CircleCheck size={16} className="cx-message-icone" /> : <CircleAlert size={16} className="cx-message-icone" />}
      <div>
        <div className="cx-message-titre">
          {titre}
          <CodeErreur code={code} />
        </div>
        {detail && <div className="cx-message-detail">{detail}</div>}
      </div>
    </div>
  )
}

function AideProjet(): React.JSX.Element {
  return (
    <details className="cx-aide">
      <summary>Comment obtenir ce fichier ?</summary>
      <ol>
        <li>Sur console.cloud.google.com, crée un projet.</li>
        <li>Active les API Google Classroom, Gmail, Google Drive et Google Calendar.</li>
        <li>Écran de consentement OAuth : type « Externe », ajoute ton adresse du lycée dans les utilisateurs test.</li>
        <li>Identifiants &gt; Créer &gt; ID client OAuth &gt; « Application de bureau », puis télécharge le JSON.</li>
      </ol>
      <p>Le fichier reste sur ce PC, dans le dossier de Cartable. Il n’est jamais envoyé ailleurs qu’à Google.</p>
    </details>
  )
}

/** Carte « Google » de l'onglet Connecteurs : fichier client, connexion OAuth dans le navigateur, test Classroom. */
export function CarteGoogle(): React.JSX.Element {
  const [etat, setEtat] = useEtatGoogle()
  const [occupe, setOccupe] = useState(false)
  const [retour, setRetour] = useState<Retour>(null)
  const [test, setTest] = useState<ResultatTestGoogle | null>(null)
  const [enTest, setEnTest] = useState(false)
  const [confirmer, setConfirmer] = useState<'deconnecter' | 'oublier' | null>(null)
  const api = window.cartable.connecteurs.google

  const appliquer = (r: ResultatGoogle | null, succes?: string): void => {
    if (!r) return
    setEtat(r.etat)
    if (r.erreur) setRetour({ ok: false, titre: r.erreur.titre, detail: r.erreur.detail, code: codeGoogle(r.erreur.code) })
    else if (r.ok && succes) setRetour({ ok: true, titre: succes, code: codeEtatGoogle(r.etat) })
  }

  const lancer = async (action: () => Promise<ResultatGoogle | null>, succes?: string): Promise<void> => {
    setOccupe(true)
    setRetour(null)
    setTest(null)
    setConfirmer(null)
    try {
      appliquer(await action(), succes)
    } finally {
      setOccupe(false)
    }
  }

  const tester = async (): Promise<void> => {
    setEnTest(true)
    setTest(null)
    setRetour(null)
    try {
      setTest(await api.tester())
    } finally {
      setEnTest(false)
    }
  }

  const phase = etat?.phase ?? null
  // L'erreur de l'état n'est montrée que si aucun retour de commande plus précis ne l'est déjà.
  const erreurEtat: ErreurAffichee | null = etat?.erreur && !retour ? etat.erreur : null

  return (
    <section className="carte bloc cx-carte">
      <EclatCarte />
      <div className="bloc-entete">
        <div className="bloc-icone">
          <GraduationCap size={17} />
        </div>
        <div className="cx-entete-texte">
          <h2 className="bloc-titre">Google</h2>
          <p className="bloc-sous-titre">Classroom, Gmail, Drive et Agenda, une seule connexion</p>
        </div>
        {phase && (
          <span className={`cx-statut ${phase}`}>
            <span className="cx-statut-point" />
            {LIBELLES[phase]}
            {etat && <CodeErreur code={codeEtatGoogle(etat)} />}
          </span>
        )}
      </div>

      {etat && phase !== 'non_configure' && (
        <div className="lignes cx-lignes">
          <div className="ligne">
            <span className="ligne-cle">Compte</span>
            <span className="ligne-valeur cx-selection">{etat.compte ?? '—'}</span>
          </div>
          <div className="ligne">
            <span className="ligne-cle">Projet Google Cloud</span>
            <span className="ligne-valeur cx-selection">{etat.projet ?? '—'}</span>
          </div>
        </div>
      )}

      {phase === 'non_configure' && (
        <div className="cx-etape">
          <p className="cx-texte">
            Pour connecter ton compte, importe d’abord le fichier client Google (JSON d’un identifiant OAuth « Application de
            bureau » créé dans ton projet Google Cloud).
          </p>
          <AideProjet />
        </div>
      )}

      {phase === 'connexion' && (
        <p className="cx-texte cx-attente">
          <LoaderCircle size={15} className="cx-tourne" />
          Termine la connexion dans ton navigateur (choisis ton compte du lycée). Cartable attend 5 minutes au plus.
        </p>
      )}

      {etat?.phase === 'connecte' && etat.porteesManquantes.length > 0 && (
        <div className="cx-message erreur">
          <CircleAlert size={16} className="cx-message-icone" />
          <div>
            <div className="cx-message-titre">
              Autorisations non cochées
              <CodeErreur code="CAR-221" />
            </div>
            <div className="cx-message-detail">
              {etat.porteesManquantes.join(', ')}. Déconnecte puis reconnecte Google en cochant tout.
            </div>
          </div>
        </div>
      )}

      {etat && !etat.chiffrementDisponible && phase !== 'non_configure' && (
        <BlocMessage ok={false} titre="Chiffrement Windows indisponible" detail="La connexion ne peut pas être gardée sur ce PC." code="CAR-217" />
      )}

      {erreurEtat && <BlocMessage ok={false} titre={erreurEtat.titre} detail={erreurEtat.detail} code={codeGoogle(erreurEtat.code)} />}
      {retour && <BlocMessage ok={retour.ok} titre={retour.titre} detail={retour.detail} code={retour.code} />}
      {test && (
        <BlocMessage
          ok={test.ok}
          titre={test.titre + (test.ms !== undefined ? ` · ${test.ms} ms` : '')}
          detail={test.detail}
          code={test.code}
        />
      )}

      <div className="cx-actions">
        {phase === 'non_configure' && (
          <button className="bouton principal" disabled={occupe} onClick={() => void lancer(api.importerClient, 'Fichier client importé.')}>
            {occupe ? <LoaderCircle size={15} className="cx-tourne" /> : <FileKey size={15} strokeWidth={1.8} />}
            Importer le fichier client Google
          </button>
        )}

        {(phase === 'deconnecte' || phase === 'erreur') && (
          <>
            <button className="bouton principal" disabled={occupe} onClick={() => void lancer(api.connecter, 'Google est connecté.')}>
              <LogIn size={15} strokeWidth={1.8} />
              {etat?.erreur?.code === 'reconnexion' ? 'Reconnecter' : 'Connecter'}
            </button>
            <button className="bouton" disabled={occupe} onClick={() => void lancer(api.importerClient, 'Fichier client remplacé.')}>
              <FileKey size={15} strokeWidth={1.8} />
              Changer de fichier client
            </button>
          </>
        )}

        {phase === 'connexion' && (
          <button className="bouton" onClick={() => void api.annuler()}>
            <X size={15} strokeWidth={1.8} />
            Annuler
          </button>
        )}

        {phase === 'connecte' && confirmer !== 'deconnecter' && (
          <>
            <button className="bouton principal" disabled={enTest || occupe} onClick={() => void tester()}>
              {enTest ? <LoaderCircle size={15} className="cx-tourne" /> : <PlugZap size={15} strokeWidth={1.8} />}
              Tester
            </button>
            <button className="bouton" disabled={occupe} onClick={() => setConfirmer('deconnecter')}>
              <LogOut size={15} strokeWidth={1.8} />
              Déconnecter
            </button>
          </>
        )}

        {confirmer === 'deconnecter' && (
          <>
            <span className="cx-question">Retirer l’accès de Cartable à ton compte Google ?</span>
            <button className="bouton principal" disabled={occupe} onClick={() => void lancer(api.deconnecter, 'Google est déconnecté.')}>
              {occupe ? <LoaderCircle size={15} className="cx-tourne" /> : <LogOut size={15} strokeWidth={1.8} />}
              Confirmer
            </button>
            <button className="bouton" onClick={() => setConfirmer(null)}>
              Annuler
            </button>
          </>
        )}
      </div>

      {(phase === 'deconnecte' || phase === 'erreur') && (
        <div className="cx-pied">
          {confirmer === 'oublier' ? (
            <>
              <span className="cx-question">Effacer le fichier client de ce PC ?</span>
              <button className="cx-lien" onClick={() => void lancer(api.oublierClient, 'Fichier client effacé.')}>
                Effacer
              </button>
              <button className="cx-lien" onClick={() => setConfirmer(null)}>
                Annuler
              </button>
            </>
          ) : (
            <button className="cx-lien" onClick={() => setConfirmer('oublier')}>
              Oublier le fichier client
            </button>
          )}
        </div>
      )}
    </section>
  )
}
