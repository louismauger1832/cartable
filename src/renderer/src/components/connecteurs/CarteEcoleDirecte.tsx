import { useEffect, useState } from 'react'
import { BookOpen, CircleAlert, CircleCheck, ExternalLink, LoaderCircle, LogIn, LogOut, RefreshCw, ShieldQuestion, UserRound, X } from 'lucide-react'
import type { ErreurED, EtatED, PhaseED } from '../../../../shared/ecoledirecte'
import { EclatCarte } from '../EclatCarte'
import { CodeErreur } from '../CodeErreur'
import './ecoledirecte.css'

/**
 * Carte « École Directe » des Connecteurs (jalon J6) : statut avec code CAR-6xx, identifiant + mot de passe masqué
 * (chiffrés par le principal, jamais relus ici), question de double authentification (choix parmi les propositions),
 * Actualiser (sert aussi de test), ouverture de la fenêtre École Directe, Déconnecter (oubli total).
 * Rien d'animé (240 Hz) hormis l'icône de chargement commune (cx-tourne).
 */

const LIBELLES: Record<PhaseED, string> = {
  non_configure: 'Non configuré',
  connexion: 'Connexion en cours…',
  double_auth: 'Question de sécurité',
  connecte: 'Connecté',
  erreur: 'Erreur'
}

const CODES_PHASE: Record<PhaseED, string> = {
  non_configure: 'CAR-601',
  connexion: 'CAR-603',
  double_auth: 'CAR-604',
  connecte: 'CAR-602',
  erreur: 'CAR-610'
}

/** Code de la pastille : celui de l'erreur en cours, sinon celui de la phase. */
export function codeEtatEcoleDirecte(etat: Pick<EtatED, 'phase' | 'erreur'>): string {
  return etat.erreur?.code ?? CODES_PHASE[etat.phase]
}

type Avis = { ok: boolean; titre: string; detail?: string; code?: string }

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

const avisErreur = (e: ErreurED): Avis => ({ ok: false, titre: e.titre, detail: e.detail, code: e.code })

function dateLisible(iso: string | null): string {
  if (!iso) return 'jamais'
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' })
}

function useEtatED(): [EtatED | null, (e: EtatED) => void] {
  const [etat, setEtat] = useState<EtatED | null>(null)
  useEffect(() => {
    let actif = true
    void window.cartable.ecoleDirecte.etat().then((e) => actif && e && setEtat(e))
    const desabonner = window.cartable.ecoleDirecte.surChangement(setEtat)
    return () => {
      actif = false
      desabonner()
    }
  }, [])
  return [etat, setEtat]
}

export function CarteEcoleDirecte(): React.JSX.Element {
  const [etat, setEtat] = useEtatED()
  const [identifiant, setIdentifiant] = useState('')
  const [motDePasse, setMotDePasse] = useState('')
  const [choix, setChoix] = useState<string | null>(null)
  const [changer, setChanger] = useState(false)
  const [occupe, setOccupe] = useState(false)
  const [retour, setRetour] = useState<Avis | null>(null)
  const [confirmer, setConfirmer] = useState(false)
  const api = window.cartable.ecoleDirecte

  const faire = async (action: () => Promise<Avis | null>): Promise<void> => {
    setOccupe(true)
    setRetour(null)
    setConfirmer(false)
    try {
      setRetour(await action())
    } catch {
      setRetour({ ok: false, titre: 'Action impossible', detail: 'Le processus principal n’a pas répondu.', code: 'CAR-610' })
    } finally {
      setOccupe(false)
    }
  }

  const appliquer = (e: EtatED | null): EtatED | null => {
    if (e) setEtat(e)
    return e
  }

  const connecter = (): Promise<void> =>
    faire(async () => {
      // Le mot de passe saisi ne reste pas dans la page, quelle que soit l'issue : vidé avant même l'envoi.
      const saisi = motDePasse
      setMotDePasse('')
      const e = appliquer(await api.connecter(identifiant.trim(), saisi))
      if (e?.phase === 'connecte' && !e.erreur) {
        setChanger(false)
        setIdentifiant('')
        return { ok: true, titre: 'Connecté à École Directe', detail: 'Identifiant et mot de passe gardés chiffrés sur ce PC.', code: 'CAR-602' }
      }
      return null
    })

  const repondre = (): Promise<void> =>
    faire(async () => {
      if (!choix) return null
      const e = appliquer(await api.repondre(choix))
      setChoix(null)
      if (e?.phase === 'connecte' && !e.erreur) {
        setChanger(false)
        setIdentifiant('')
        return { ok: true, titre: 'Connecté à École Directe', detail: 'La question de sécurité ne sera plus redemandée sur ce PC (sauf si École Directe l’exige).', code: 'CAR-602' }
      }
      return null
    })

  const actualiser = (): Promise<void> =>
    faire(async () => {
      const r = await api.actualiser()
      if (!r) return null
      if (!r.ok) return avisErreur(r.erreur)
      const d = r.donnees
      return {
        ok: true,
        titre: 'Données École Directe actualisées',
        detail: `${d.notes.length} notes, ${d.edt.length} cours sur deux semaines, ${d.vieScolaire.length} événements de vie scolaire.`,
        code: 'CAR-617'
      }
    })

  const annuler = (): Promise<void> =>
    faire(async () => {
      appliquer(await api.annuler())
      setChoix(null)
      return null
    })

  const deconnecter = (): Promise<void> =>
    faire(async () => {
      appliquer(await api.deconnecter())
      setChanger(false)
      setIdentifiant('')
      setMotDePasse('')
      return { ok: true, titre: 'École Directe oublié', detail: 'Identifiant, mot de passe, clés de sécurité et données effacés de ce PC.', code: 'CAR-601' }
    })

  const phase = etat?.phase ?? null
  const sansChiffrement = etat !== null && !etat.chiffrementDisponible
  const connecte = phase === 'connecte'
  const enAttente = phase === 'connexion'
  const formulaire = phase === 'non_configure' || phase === 'erreur' || (connecte && changer)
  // L'erreur de l'état n'est montrée que si aucun retour plus précis ne l'est déjà.
  const erreurEtat = etat?.erreur && !(retour && !retour.ok) ? etat.erreur : null
  const saisieOk = identifiant.trim() !== '' && motDePasse !== ''

  return (
    <section className="carte bloc cx-carte">
      <EclatCarte />
      <div className="bloc-entete">
        <div className="bloc-icone">
          <BookOpen size={17} />
        </div>
        <div className="cx-entete-texte">
          <h2 className="bloc-titre">École Directe</h2>
          <p className="bloc-sous-titre">Notes, moyennes, emploi du temps et vie scolaire</p>
        </div>
        {etat && phase && (
          <span className={`cx-statut ${phase === 'double_auth' ? 'connexion' : phase}`}>
            <span className="cx-statut-point" />
            {LIBELLES[phase]}
            <CodeErreur code={codeEtatEcoleDirecte(etat)} />
          </span>
        )}
      </div>

      {etat?.compte && (connecte || phase === 'double_auth') && (
        <div className="lignes cx-lignes">
          <div className="ligne">
            <span className="ligne-cle">Élève</span>
            <span className="ligne-valeur cx-selection">{etat.compte.nom}</span>
          </div>
          {etat.compte.classe && (
            <div className="ligne">
              <span className="ligne-cle">Classe</span>
              <span className="ligne-valeur cx-selection">{etat.compte.classe}</span>
            </div>
          )}
          {etat.compte.etablissement && (
            <div className="ligne">
              <span className="ligne-cle">Établissement</span>
              <span className="ligne-valeur cx-selection">{etat.compte.etablissement}</span>
            </div>
          )}
          <div className="ligne">
            <span className="ligne-cle">Dernière actualisation</span>
            <span className="ligne-valeur">{etat.enCours ? 'en cours…' : dateLisible(etat.derniereMaj)}</span>
          </div>
        </div>
      )}

      {formulaire && (
        <div className="cx-etape">
          <input
            className="ed-champ"
            type="text"
            aria-label="Identifiant École Directe"
            placeholder="Identifiant École Directe"
            spellCheck={false}
            autoComplete="off"
            value={identifiant}
            disabled={sansChiffrement || occupe}
            onChange={(e) => {
              setIdentifiant(e.target.value)
              setRetour(null)
            }}
          />
          <input
            className="ed-champ"
            type="password"
            aria-label="Mot de passe École Directe"
            placeholder="Mot de passe"
            spellCheck={false}
            autoComplete="off"
            value={motDePasse}
            disabled={sansChiffrement || occupe}
            onChange={(e) => {
              setMotDePasse(e.target.value)
              setRetour(null)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && saisieOk && !occupe && !sansChiffrement) void connecter()
            }}
          />
          <p className="cx-texte">
            Ton identifiant et ton mot de passe restent chiffrés sur ce PC et ne servent qu’à te reconnecter à École Directe.
            Cartable ne lit tes données que quand tu le demandes (fenêtre École Directe, « Actualiser », Agenda).
          </p>
        </div>
      )}

      {enAttente && (
        <p className="cx-texte cx-attente">
          <LoaderCircle size={15} className="cx-tourne" />
          Connexion à École Directe…
        </p>
      )}

      {phase === 'double_auth' && etat?.question && (
        <div className="cx-etape">
          <p className="cx-texte ed-question">
            <ShieldQuestion size={15} strokeWidth={1.8} />
            {etat.question.question}
          </p>
          <div className="ed-propositions" role="radiogroup" aria-label="Réponses proposées">
            {etat.question.propositions.map((p) => (
              <label key={p} className={`ed-proposition${choix === p ? ' choisie' : ''}`}>
                <input type="radio" name="ed-reponse" value={p} checked={choix === p} disabled={occupe} onChange={() => setChoix(p)} />
                {p}
              </label>
            ))}
          </div>
        </div>
      )}

      {sansChiffrement && <Message ok={false} titre="Chiffrement Windows indisponible" detail="Les identifiants ne peuvent pas être gardés sur ce PC." code="CAR-611" />}
      {erreurEtat && <Message {...avisErreur(erreurEtat)} />}
      {retour && <Message {...retour} />}

      <div className="cx-actions">
        {confirmer ? (
          <>
            <span className="cx-question">Oublier École Directe sur ce PC (identifiants, clés et données) ?</span>
            <button className="bouton principal" disabled={occupe} onClick={() => void deconnecter()}>
              <LogOut size={15} strokeWidth={1.8} />
              Déconnecter
            </button>
            <button className="bouton" onClick={() => setConfirmer(false)}>
              Annuler
            </button>
          </>
        ) : (
          <>
            {formulaire && (
              <button className="bouton principal" disabled={occupe || !saisieOk || sansChiffrement} onClick={() => void connecter()}>
                {occupe ? <LoaderCircle size={15} className="cx-tourne" /> : <LogIn size={15} strokeWidth={1.8} />}
                Se connecter
              </button>
            )}
            {connecte && changer && (
              <button
                className="bouton"
                onClick={() => {
                  setChanger(false)
                  setIdentifiant('')
                  setMotDePasse('')
                  setRetour(null)
                }}
              >
                Annuler
              </button>
            )}
            {phase === 'double_auth' && (
              <>
                <button className="bouton principal" disabled={occupe || !choix} onClick={() => void repondre()}>
                  {occupe ? <LoaderCircle size={15} className="cx-tourne" /> : <CircleCheck size={15} strokeWidth={1.8} />}
                  Valider
                </button>
                <button className="bouton" disabled={occupe} onClick={() => void annuler()}>
                  <X size={15} strokeWidth={1.8} />
                  Annuler
                </button>
              </>
            )}
            {enAttente && (
              <button className="bouton" onClick={() => void annuler()}>
                <X size={15} strokeWidth={1.8} />
                Annuler
              </button>
            )}
            {connecte && !changer && (
              <>
                <button className="bouton principal" disabled={occupe || etat?.enCours} onClick={() => void actualiser()}>
                  {occupe || etat?.enCours ? <LoaderCircle size={15} className="cx-tourne" /> : <RefreshCw size={15} strokeWidth={1.8} />}
                  Actualiser
                </button>
                <button className="bouton" onClick={() => void window.cartable.outils.ouvrir('ecole-directe')}>
                  <ExternalLink size={15} strokeWidth={1.8} />
                  Ouvrir
                </button>
                <button
                  className="bouton"
                  disabled={occupe}
                  onClick={() => {
                    setChanger(true)
                    setRetour(null)
                  }}
                >
                  <UserRound size={15} strokeWidth={1.8} />
                  Changer de compte
                </button>
              </>
            )}
            {phase !== null && phase !== 'non_configure' && !enAttente && (
              <button className="bouton" disabled={occupe} onClick={() => setConfirmer(true)}>
                <LogOut size={15} strokeWidth={1.8} />
                Déconnecter
              </button>
            )}
          </>
        )}
      </div>
    </section>
  )
}
