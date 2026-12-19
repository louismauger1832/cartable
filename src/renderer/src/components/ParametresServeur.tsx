import { useEffect, useState } from 'react'
import { CircleAlert, CircleCheck, KeyRound, LoaderCircle, PlugZap, Server } from 'lucide-react'
import {
  FREQUENCE_DEFAUT_S,
  FREQUENCE_MAX_S,
  FREQUENCE_MIN_S,
  bornerFrequence,
  formaterMs,
  type ConfigServeur,
  type ResultatConfig,
  type ResultatTest
} from '../../../shared/serveur'
import { EclatCarte } from './EclatCarte'
import { CodeErreur } from './CodeErreur'
import './serveur/serveur.css'

type Retour = { ok: boolean; texte: string; code?: string } | null

/**
 * Bloc « Serveur » de la page Paramètres (jalon J2) : adresse, jeton (chiffré par le principal, jamais relu ici),
 * test de connexion, fréquence d'interrogation.
 */
export function ParametresServeur(): React.JSX.Element {
  const [config, setConfig] = useState<ConfigServeur | null>(null)
  const [adresse, setAdresse] = useState('')
  const [jeton, setJeton] = useState('')
  const [frequence, setFrequence] = useState(String(FREQUENCE_DEFAUT_S))
  const [retourAdresse, setRetourAdresse] = useState<Retour>(null)
  const [retourJeton, setRetourJeton] = useState<Retour>(null)
  const [test, setTest] = useState<ResultatTest | null>(null)
  const [enTest, setEnTest] = useState(false)

  useEffect(() => {
    void window.cartable.serveur.config().then((c) => {
      if (!c) return
      setConfig(c)
      setAdresse(c.adresse)
      setFrequence(String(c.frequenceS))
    })
  }, [])

  const appliquer = (r: ResultatConfig | null, poser: (retour: Retour) => void, succes: string): boolean => {
    if (!r) return false
    setConfig(r.config)
    poser(r.ok ? { ok: true, texte: succes } : { ok: false, texte: r.message, code: r.code })
    return r.ok
  }

  const enregistrerAdresse = async (): Promise<void> => {
    const r = await window.cartable.serveur.enregistrerAdresse(adresse)
    if (appliquer(r, setRetourAdresse, adresse.trim() ? 'Adresse enregistrée.' : 'Adresse effacée.') && r) setAdresse(r.config.adresse)
    setTest(null)
  }

  const enregistrerJeton = async (): Promise<void> => {
    const r = await window.cartable.serveur.enregistrerJeton(jeton)
    if (appliquer(r, setRetourJeton, 'Jeton enregistré et chiffré sur ce PC.')) setJeton('')
    setTest(null)
  }

  const effacerJeton = async (): Promise<void> => {
    appliquer(await window.cartable.serveur.effacerJeton(), setRetourJeton, 'Jeton effacé.')
    setTest(null)
  }

  const enregistrerFrequence = async (): Promise<void> => {
    const s = bornerFrequence(frequence)
    setFrequence(String(s))
    if (config && s === config.frequenceS) return
    const r = await window.cartable.serveur.enregistrerFrequence(s)
    if (r) setConfig(r.config)
  }

  const tester = async (): Promise<void> => {
    setEnTest(true)
    setTest(null)
    try {
      setTest(await window.cartable.serveur.tester(adresse))
    } finally {
      setEnTest(false)
    }
  }

  const adresseModifiee = config !== null && adresse.trim() !== config.adresse

  return (
    <section className="carte bloc">
      <EclatCarte />
      <div className="bloc-entete">
        <div className="bloc-icone">
          <Server size={17} />
        </div>
        <div>
          <h2 className="bloc-titre">Serveur</h2>
          <p className="bloc-sous-titre">Encart en haut à gauche (relais Monitoring, via Tailscale)</p>
        </div>
      </div>

      <div className="sv-reglages">
        <div className="sv-champ-groupe">
          <span className="sv-champ-libelle">Adresse du serveur</span>
          <div className="sv-champ-ligne">
            <input
              className="sv-champ"
              type="text"
              inputMode="url"
              aria-label="Adresse du serveur"
              spellCheck={false}
              autoComplete="off"
              placeholder="http://…:port"
              value={adresse}
              onChange={(e) => {
                setAdresse(e.target.value)
                setRetourAdresse(null)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && adresseModifiee) void enregistrerAdresse()
              }}
            />
            <button className="bouton" disabled={!adresseModifiee} onClick={() => void enregistrerAdresse()}>
              Enregistrer
            </button>
          </div>
          {retourAdresse && (
            <span className={`sv-retour${retourAdresse.ok ? '' : ' erreur'}`}>
              {retourAdresse.texte}
              <CodeErreur code={retourAdresse.code} />
            </span>
          )}
        </div>

        <div className="sv-champ-groupe">
          <span className="sv-champ-libelle">
            Jeton Cartable
            <span className={`sv-statut-jeton${config?.jetonEnregistre ? ' ok' : ''}`}>
              <KeyRound size={12} strokeWidth={2} />
              {config?.jetonEnregistre ? 'Enregistré (chiffré sur ce PC)' : 'Aucun jeton'}
            </span>
          </span>
          <div className="sv-champ-ligne">
            <input
              className="sv-champ"
              type="password"
              spellCheck={false}
              autoComplete="off"
              aria-label="Jeton Cartable"
              placeholder={config?.jetonEnregistre ? 'Coller un nouveau jeton pour le remplacer' : 'Colle le jeton Cartable'}
              value={jeton}
              disabled={config !== null && !config.chiffrementDisponible}
              onChange={(e) => {
                setJeton(e.target.value)
                setRetourJeton(null)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && jeton.trim()) void enregistrerJeton()
              }}
            />
            <button className="bouton" disabled={!jeton.trim()} onClick={() => void enregistrerJeton()}>
              Enregistrer
            </button>
            {config?.jetonEnregistre && (
              <button className="bouton" onClick={() => void effacerJeton()}>
                Effacer
              </button>
            )}
          </div>
          {config !== null && !config.chiffrementDisponible && (
            <span className="sv-retour erreur">
              Chiffrement Windows indisponible : le jeton ne peut pas être enregistré.
              <CodeErreur code="CAR-142" />
            </span>
          )}
          {retourJeton && (
            <span className={`sv-retour${retourJeton.ok ? '' : ' erreur'}`}>
              {retourJeton.texte}
              <CodeErreur code={retourJeton.code} />
            </span>
          )}
        </div>

        <div className="sv-champ-groupe">
          <span className="sv-champ-libelle">Vérification toutes les</span>
          <div className="sv-champ-ligne">
            <input
              className="sv-champ sv-champ-court"
              type="number"
              aria-label="Fréquence de vérification en secondes"
              min={FREQUENCE_MIN_S}
              max={FREQUENCE_MAX_S}
              step={5}
              value={frequence}
              onChange={(e) => setFrequence(e.target.value)}
              onBlur={() => void enregistrerFrequence()}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void enregistrerFrequence()
              }}
            />
            <span className="sv-unite">secondes ({FREQUENCE_MIN_S} à {FREQUENCE_MAX_S}, {FREQUENCE_DEFAUT_S} par défaut)</span>
          </div>
        </div>

        <div className="sv-test">
          <button className="bouton principal" disabled={enTest} onClick={() => void tester()}>
            {enTest ? <LoaderCircle size={15} strokeWidth={1.8} className="sv-tourne" /> : <PlugZap size={15} strokeWidth={1.8} />}
            Tester la connexion
          </button>
          {test && (
            <div className={`sv-test-resultat${test.ok ? ' ok' : ' erreur'}`} role="status">
              {test.ok ? <CircleCheck size={16} className="sv-test-icone" /> : <CircleAlert size={16} className="sv-test-icone" />}
              <div>
                <div className="sv-test-titre">
                  {test.titre}
                  {test.ms !== undefined && <span className="sv-test-ms"> · {formaterMs(test.ms)}</span>}
                  <CodeErreur code={test.code} />
                </div>
                {test.detail && <div className="sv-test-detail">{test.detail}</div>}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
