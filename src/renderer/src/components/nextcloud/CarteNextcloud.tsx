import { useEffect, useState } from 'react'
import { CircleAlert, CircleCheck, Cloud, LoaderCircle, LogIn, LogOut, PlugZap, X } from 'lucide-react'
import { compteEnregistre, type PhaseNextcloud } from '../../../../shared/nextcloud'
import { codeEtatNextcloud, codeNextcloud } from '../../../../shared/codes'
import { CodeErreur } from '../CodeErreur'
import { EclatCarte } from '../EclatCarte'
import { BoutonAction, type Avis } from './Commun'
import { useCopies, useEtatNextcloud } from './useNextcloud'
import './nextcloud.css'

const LIBELLES: Record<PhaseNextcloud, string> = {
  non_configure: 'Non configuré',
  deconnecte: 'Déconnecté',
  attente: 'Connexion en cours…',
  connecte: 'Connecté',
  injoignable: 'Injoignable',
  a_reconnecter: 'À reconnecter'
}
/** Teintes des statuts de connecteurs.css. */
const TEINTES: Record<PhaseNextcloud, string> = {
  non_configure: 'non_configure',
  deconnecte: 'deconnecte',
  attente: 'connexion',
  connecte: 'connecte',
  injoignable: 'erreur',
  a_reconnecter: 'erreur'
}

function Message({ ok, titre, detail, code }: Avis): React.JSX.Element {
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

/** Carte « Nextcloud » des Connecteurs : adresse, connexion dans le navigateur, test, déconnexion. */
export function CarteNextcloud(): React.JSX.Element {
  const etat = useEtatNextcloud()
  /** Éléments que Louis n'a plus que sur ce PC. */
  const seulsIci = useCopies()?.bilan.supprimes ?? 0
  const [adresse, setAdresse] = useState('')
  const [occupe, setOccupe] = useState<'test' | 'autre' | null>(null)
  const [retour, setRetour] = useState<Avis | null>(null)
  const [confirmer, setConfirmer] = useState(false)
  const api = window.cartable.nextcloud

  // Adresse déjà connue : proposée, sans écraser ce que Louis est en train de taper.
  const connue = etat?.adresse ?? ''
  useEffect(() => setAdresse((a) => a || connue), [connue])

  const faire = async (quoi: 'test' | 'autre', action: () => Promise<Avis | null>): Promise<void> => {
    setOccupe(quoi)
    setRetour(null)
    setConfirmer(false)
    try {
      setRetour(await action())
    } finally {
      setOccupe(null)
    }
  }

  const connecter = (): Promise<void> =>
    faire('autre', async () => {
      const r = await api.connecter(adresse)
      if (!r || r.erreur?.code === 'annule') return null
      return r.erreur
        ? { ok: false, titre: r.erreur.titre, detail: r.erreur.detail, code: codeNextcloud(r.erreur.code) }
        : { ok: true, titre: 'Ton Nextcloud est connecté.', detail: 'Tes fichiers sont dans Cours → Cloud.', code: 'CAR-300' }
    })
  const deconnecter = (): Promise<void> =>
    faire('autre', async () => {
      const r = await api.deconnecter()
      if (!r) return null
      return r.erreur
        ? { ok: false, titre: r.erreur.titre, detail: r.erreur.detail, code: codeNextcloud(r.erreur.code) }
        : { ok: true, titre: 'Nextcloud est déconnecté, les copies de ce PC sont effacées.', code: 'CAR-302' }
    })
  const tester = (): Promise<void> =>
    faire('test', async () => {
      const r = await api.tester()
      return r && { ok: r.ok, titre: r.titre + (r.ms !== undefined ? ` · ${r.ms} ms` : ''), detail: r.detail, code: r.code }
    })

  const phase = etat?.phase ?? null
  const enregistre = phase !== null && compteEnregistre(phase)
  const aConnecter = phase === 'non_configure' || phase === 'deconnecte' || phase === 'a_reconnecter'
  const sansChiffrement = etat !== null && !etat.chiffrementDisponible

  return (
    <section className="carte bloc cx-carte rub-cloud">
      <EclatCarte />
      <div className="bloc-entete">
        <div className="bloc-icone">
          <Cloud size={17} />
        </div>
        <div className="cx-entete-texte">
          <h2 className="bloc-titre">Nextcloud</h2>
          <p className="bloc-sous-titre">Ton cloud personnel, dans Cours → Cloud</p>
        </div>
        {phase && (
          <span className={`cx-statut ${TEINTES[phase]}`}>
            <span className="cx-statut-point" />
            {LIBELLES[phase]}
            {etat && <CodeErreur code={codeEtatNextcloud(etat)} />}
          </span>
        )}
      </div>

      {etat && enregistre && (
        <div className="lignes cx-lignes">
          <div className="ligne">
            <span className="ligne-cle">Compte</span>
            <span className="ligne-valeur cx-selection">{etat.compte ?? '—'}</span>
          </div>
          <div className="ligne">
            <span className="ligne-cle">Adresse</span>
            <span className="ligne-valeur cx-selection">{etat.adresse ?? '—'}</span>
          </div>
          {etat.version && (
            <div className="ligne">
              <span className="ligne-cle">Version</span>
              <span className="ligne-valeur">{etat.version}</span>
            </div>
          )}
        </div>
      )}

      {aConnecter && (
        <div className="cx-etape">
          <input
            className="nc-champ"
            type="text"
            inputMode="url"
            aria-label="Adresse du Nextcloud"
            spellCheck={false}
            autoComplete="off"
            placeholder="https://…"
            value={adresse}
            onChange={(e) => {
              setAdresse(e.target.value)
              setRetour(null)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && adresse.trim() && !occupe && !sansChiffrement) void connecter()
            }}
          />
          <p className="cx-texte">
            Tu te connectes dans ton navigateur : Cartable ne voit jamais ton mot de passe. Il reçoit un mot de passe d’application, chiffré sur ce PC et révocable à tout moment.
          </p>
        </div>
      )}

      {phase === 'attente' && (
        <p className="cx-texte cx-attente">
          <LoaderCircle size={15} className="cx-tourne" />
          Autorise Cartable dans ton navigateur. Il attend 5 minutes au plus.
        </p>
      )}

      {sansChiffrement && <Message ok={false} titre="Chiffrement Windows indisponible" detail="La connexion ne peut pas être gardée sur ce PC." code="CAR-322" />}
      {etat?.erreur && !retour && <Message ok={false} titre={etat.erreur.titre} detail={etat.erreur.detail} code={codeNextcloud(etat.erreur.code)} />}
      {retour && <Message {...retour} />}

      <div className="cx-actions">
        {confirmer ? (
          <>
            <span className="cx-question">
              Déconnecter ton Nextcloud ? <strong>Toutes les copies hors ligne de ce PC seront effacées</strong>, {seulsIci > 0 ? <strong> dont {seulsIci} qui n’existe{seulsIci > 1 ? 'nt' : ''} plus sur ton Nextcloud</strong> : ' y compris celles d’éléments supprimés du Nextcloud'}. Tes fichiers sur le Nextcloud ne changent pas.
            </span>
            <BoutonAction className="bouton nc-danger" onClick={() => void deconnecter()}>
              <LogOut size={15} strokeWidth={1.8} />
              Déconnecter et effacer
            </BoutonAction>
            <button className="bouton" onClick={() => setConfirmer(false)}>
              Annuler
            </button>
          </>
        ) : (
          <>
            {aConnecter && (
              <button className="bouton principal" disabled={occupe !== null || !adresse.trim() || sansChiffrement} onClick={() => void connecter()}>
                <LogIn size={15} strokeWidth={1.8} />
                {phase === 'a_reconnecter' ? 'Reconnecter' : 'Connecter'}
              </button>
            )}
            {phase === 'attente' && (
              <button className="bouton" onClick={() => void api.annulerConnexion()}>
                <X size={15} strokeWidth={1.8} />
                Annuler
              </button>
            )}
            {enregistre && (
              <button className={phase === 'a_reconnecter' ? 'bouton' : 'bouton principal'} disabled={occupe !== null} onClick={() => void tester()}>
                {occupe === 'test' ? <LoaderCircle size={15} className="cx-tourne" /> : <PlugZap size={15} strokeWidth={1.8} />}
                Tester
              </button>
            )}
            {enregistre && (
              <button className="bouton" disabled={occupe !== null} onClick={() => setConfirmer(true)}>
                {occupe === 'autre' ? <LoaderCircle size={15} className="cx-tourne" /> : <LogOut size={15} strokeWidth={1.8} />}
                Déconnecter
              </button>
            )}
          </>
        )}
      </div>
    </section>
  )
}
