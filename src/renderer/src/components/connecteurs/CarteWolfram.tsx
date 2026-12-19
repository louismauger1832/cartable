import { useEffect, useState } from 'react'
import { CircleAlert, CircleCheck, ExternalLink, KeyRound, LoaderCircle, PlugZap, Save, Sigma, Trash2 } from 'lucide-react'
import type { EtatWolfram } from '../../../../shared/wolfram'
import { EclatCarte } from '../EclatCarte'
import { CodeErreur } from '../CodeErreur'
import './wolfram.css'

/** Page d'inscription développeur de Wolfram (AppID gratuit), ouverte dans le navigateur par le gestionnaire de fenêtres. */
const URL_DEVELOPPEUR = 'https://developer.wolframalpha.com/'
/** Mêmes seuils que le principal (src/main/wolfram/compteur.ts). */
const SEUIL_AVERTISSEMENT = 1800
/** Même forme que validerCle (src/main/wolfram/requete.ts) : le principal revérifie. */
const FORME_CLE = /^[A-Za-z0-9][A-Za-z0-9-]{5,63}$/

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

/** Message d'une erreur levée par le principal, sans l'enveloppe « Error invoking remote method … ». */
function messageErreur(e: unknown): string {
  const brut = e instanceof Error ? e.message : String(e)
  return brut.replace(/^Error invoking remote method '[^']*': (?:Error: )?/, '')
}

const nombre = (n: number): string => n.toLocaleString('fr-FR')

function useEtatWolfram(): [EtatWolfram | null, (e: EtatWolfram) => void] {
  const [etat, setEtat] = useState<EtatWolfram | null>(null)
  useEffect(() => {
    let actif = true
    void window.cartable.wolfram.etat().then((e) => actif && e && setEtat(e))
    const desabonner = window.cartable.wolfram.surChangement(setEtat)
    return () => {
      actif = false
      desabonner()
    }
  }, [])
  return [etat, setEtat]
}

/** Carte « Wolfram|Alpha » des Connecteurs (J5a) : clé masquée, test, oubli, compteur du mois, lien d'inscription. */
export function CarteWolfram(): React.JSX.Element {
  const [etat, setEtat] = useEtatWolfram()
  const [cle, setCle] = useState('')
  const [remplacer, setRemplacer] = useState(false)
  const [occupe, setOccupe] = useState<'test' | 'autre' | null>(null)
  const [retour, setRetour] = useState<Avis | null>(null)
  const [confirmer, setConfirmer] = useState(false)
  const api = window.cartable.wolfram

  const faire = async (quoi: 'test' | 'autre', action: () => Promise<Avis | null>): Promise<void> => {
    setOccupe(quoi)
    setRetour(null)
    setConfirmer(false)
    try {
      setRetour(await action())
    } catch (e) {
      const message = messageErreur(e)
      // Erreurs levées par le principal à l'enregistrement : clé mal formée ou chiffrement indisponible.
      setRetour({ ok: false, titre: message, code: /chiffr/i.test(message) ? 'CAR-404' : /cl[ée]/i.test(message) ? 'CAR-405' : undefined })
    } finally {
      setOccupe(null)
    }
  }

  const saisie = cle.trim()
  const formeOk = FORME_CLE.test(saisie)

  const enregistrer = (): Promise<void> =>
    faire('autre', async () => {
      if (!formeOk) return { ok: false, code: 'CAR-405', titre: 'Clé mal formée', detail: 'Un AppID Wolfram ne contient que des lettres, des chiffres et des tirets (ex. ABC123-DEF456GHIJ).' }
      const e = await api.enregistrer(saisie)
      if (!e) return null
      setEtat(e)
      setCle('')
      setRemplacer(false)
      return { ok: true, code: 'CAR-400', titre: 'Clé enregistrée, chiffrée sur ce PC.', detail: 'Clique sur « Tester » pour vérifier que Wolfram|Alpha l’accepte.' }
    })
  const tester = (): Promise<void> =>
    faire('test', async () => {
      const r = await api.tester()
      return r && { ok: r.ok, titre: r.titre, detail: r.detail, code: r.code }
    })
  const oublier = (): Promise<void> =>
    faire('autre', async () => {
      const e = await api.oublier()
      if (!e) return null
      setEtat(e)
      return { ok: true, titre: 'Clé effacée de ce PC.', code: 'CAR-401' }
    })

  const configure = etat?.configure ?? false
  const sansChiffrement = etat !== null && !etat.chiffrementDisponible
  const n = etat?.requetesCeMois ?? 0
  const limite = etat?.limiteMois ?? 2000
  const epuise = n >= limite
  const proche = !epuise && n >= SEUIL_AVERTISSEMENT
  const saisir = etat !== null && (!configure || remplacer)

  return (
    <section className="carte bloc cx-carte">
      <EclatCarte />
      <div className="bloc-entete">
        <div className="bloc-icone">
          <Sigma size={17} />
        </div>
        <div className="cx-entete-texte">
          <h2 className="bloc-titre">Wolfram|Alpha</h2>
          <p className="bloc-sous-titre">Secours de la calculatrice quand le calcul local ne suffit pas</p>
        </div>
        {etat && (
          <span className={`cx-statut ${configure ? (epuise ? 'erreur' : 'connecte') : 'non_configure'}`}>
            <span className="cx-statut-point" />
            {configure ? (epuise ? 'Limite du mois atteinte' : 'Configuré') : 'Non configuré'}
            <CodeErreur code={configure ? (epuise ? 'CAR-402' : proche ? 'CAR-403' : 'CAR-400') : 'CAR-401'} />
          </span>
        )}
      </div>

      {etat && (
        <div className="lignes cx-lignes">
          <div className="ligne">
            <span className="ligne-cle">Requêtes ce mois-ci</span>
            <span className="ligne-valeur wf-compteur">
              {nombre(n)} / {nombre(limite)}
            </span>
          </div>
          <div className={`wf-jauge${epuise ? ' epuise' : proche ? ' proche' : ''}`} aria-hidden="true">
            <div className="wf-jauge-plein" style={{ transform: `scaleX(${Math.min(1, n / limite)})` }} />
          </div>
        </div>
      )}

      {saisir && (
        <div className="cx-etape">
          <input
            className="wf-champ"
            type="password"
            aria-label="Clé Wolfram|Alpha (AppID)"
            spellCheck={false}
            autoComplete="off"
            placeholder="AppID Wolfram|Alpha"
            value={cle}
            disabled={sansChiffrement}
            onChange={(e) => {
              setCle(e.target.value)
              setRetour(null)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && saisie && !occupe && !sansChiffrement) void enregistrer()
            }}
          />
          <p className="cx-texte">
            La clé reste chiffrée sur ce PC et ne sert qu’aux questions que tu envoies depuis la calculatrice. L’offre gratuite
            permet {nombre(limite)} questions par mois.
          </p>
          <details className="cx-aide">
            <summary>Comment obtenir une clé ?</summary>
            <ol>
              <li>Crée un compte gratuit sur le portail développeur de Wolfram|Alpha.</li>
              <li>Dans « My Apps », clique sur « Get an AppID » et choisis l’API « Full Results ».</li>
              <li>Copie l’AppID (forme ABC123-DEF456GHIJ) et colle-le ici.</li>
            </ol>
            <a className="wf-lien" href={URL_DEVELOPPEUR} target="_blank" rel="noreferrer">
              <ExternalLink size={13} strokeWidth={1.8} />
              Ouvrir developer.wolframalpha.com
            </a>
          </details>
        </div>
      )}

      {sansChiffrement && <Message ok={false} titre="Chiffrement Windows indisponible" detail="La clé ne peut pas être gardée sur ce PC." code="CAR-404" />}
      {configure && epuise && (
        <Message
          ok={false}
          code="CAR-402"
          titre="Les questions gratuites du mois sont épuisées"
          detail="Cartable n’envoie plus rien à Wolfram|Alpha jusqu’au mois prochain. Le lien de chaque question reste utilisable dans le navigateur."
        />
      )}
      {configure && proche && (
        <Message ok={false} code="CAR-403" titre={`Plus que ${nombre(limite - n)} questions ce mois-ci`} detail="Garde Wolfram|Alpha pour ce que la calculatrice ne sait pas faire." />
      )}
      {retour && <Message {...retour} />}

      <div className="cx-actions">
        {confirmer ? (
          <>
            <span className="cx-question">Effacer la clé Wolfram|Alpha de ce PC ?</span>
            <button className="bouton principal" disabled={occupe !== null} onClick={() => void oublier()}>
              <Trash2 size={15} strokeWidth={1.8} />
              Effacer
            </button>
            <button className="bouton" onClick={() => setConfirmer(false)}>
              Annuler
            </button>
          </>
        ) : (
          <>
            {saisir && (
              <button className="bouton principal" disabled={occupe !== null || !saisie || sansChiffrement} onClick={() => void enregistrer()}>
                {occupe === 'autre' ? <LoaderCircle size={15} className="cx-tourne" /> : <Save size={15} strokeWidth={1.8} />}
                Enregistrer
              </button>
            )}
            {configure && remplacer && (
              <button
                className="bouton"
                onClick={() => {
                  setRemplacer(false)
                  setCle('')
                  setRetour(null)
                }}
              >
                Annuler
              </button>
            )}
            {configure && !remplacer && (
              <>
                <button className="bouton principal" disabled={occupe !== null || epuise} onClick={() => void tester()}>
                  {occupe === 'test' ? <LoaderCircle size={15} className="cx-tourne" /> : <PlugZap size={15} strokeWidth={1.8} />}
                  Tester
                </button>
                <button
                  className="bouton"
                  disabled={occupe !== null}
                  onClick={() => {
                    setRemplacer(true)
                    setRetour(null)
                  }}
                >
                  <KeyRound size={15} strokeWidth={1.8} />
                  Changer de clé
                </button>
                <button className="bouton" disabled={occupe !== null} onClick={() => setConfirmer(true)}>
                  <Trash2 size={15} strokeWidth={1.8} />
                  Oublier
                </button>
              </>
            )}
          </>
        )}
      </div>
    </section>
  )
}
