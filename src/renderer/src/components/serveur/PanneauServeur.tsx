import { useEffect, useRef } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { BatteryCharging, BatteryMedium, Cpu, Globe, KeyRound, PlugZap, RefreshCw, Server, Settings, TriangleAlert, WifiOff, X } from 'lucide-react'
import {
  ECHECS_AVANT_HORS_TENSION,
  codeEncart,
  phraseEchecs,
  formaterHeure,
  formaterMs,
  formaterPourcent,
  formaterUnite,
  formaterUptime,
  fractionJauge,
  libelleEncart,
  libelleEtatBatterie,
  libellePastille,
  tonSite,
  type BatterieServeur,
  type InstantaneServeur,
  type ServiceServeur,
  type SiteServeur,
  type SystemeServeur
} from '../../../../shared/serveur'
import { extraireCode } from '../../../../shared/codes'
import { COULEUR_ETAT } from '../ServerBadge'
import { CodeErreur } from '../CodeErreur'
import iconeHorsReseau from '../../assets/tailscale-hors-reseau.svg'
import './serveur.css'
import { useRecouvrementTantQue } from '../pdf/recouvrement'

// Ressort au temps réel écoulé (motion) : suit la fréquence de l'écran, 240 Hz visé. Transform + opacité seulement.
const RESSORT_PANNEAU = { type: 'spring', stiffness: 520, damping: 42, mass: 0.9 } as const

interface Props {
  ouvert: boolean
  instantane: InstantaneServeur
  fermer: () => void
  /** Mène aux Paramètres (bloc Serveur). */
  configurer: () => void
}

function Jauge({ valeur, alerte = false }: { valeur: number | null; alerte?: boolean }): React.JSX.Element {
  return (
    <span className="sv-jauge" aria-hidden>
      <span className={`sv-jauge-barre${alerte ? ' alerte' : ''}`} style={{ transform: `scaleX(${fractionJauge(valeur)})` }} />
    </span>
  )
}

function Section({ icone, titre, resume, children }: { icone: React.JSX.Element; titre: string; resume?: string; children: React.ReactNode }): React.JSX.Element {
  return (
    <section className="sv-section">
      <header className="sv-section-entete">
        <span className="sv-section-icone">{icone}</span>
        <h3 className="sv-section-titre">{titre}</h3>
        {resume && <span className="sv-section-resume">{resume}</span>}
      </header>
      {children}
    </section>
  )
}

function Indisponible(): React.JSX.Element {
  return <p className="sv-vide">Sonde indisponible sur le serveur.</p>
}

function Sites({ sites }: { sites: SiteServeur[] | null }): React.JSX.Element {
  if (!sites) return <Indisponible />
  if (sites.length === 0) return <p className="sv-vide">Aucun site suivi.</p>
  return (
    <ul className="sv-liste">
      {sites.map((s) => {
        const ton = tonSite(s)
        return (
          <li key={s.id} className={`sv-site ${ton}`} title={s.url || undefined}>
            <span className={`sv-point ${ton}`} aria-hidden />
            <span className="sv-site-nom">{s.nom}</span>
            {ton === 'annonce' && <span className="sv-etiquette">{libellePastille(s.pastille)}</span>}
            {ton === 'inconnu' && <span className="sv-etiquette">État inconnu</span>}
            {/* Code envoyé par le relais pour ce site (ex. SRV-…), affiché tel quel. */}
            <CodeErreur code={s.code_erreur} />
            <span className="sv-site-mesure">
              {s.code ?? '—'} · {formaterMs(s.ms)}
            </span>
          </li>
        )
      })}
    </ul>
  )
}

function Services({ services }: { services: ServiceServeur[] | null }): React.JSX.Element {
  if (!services) return <Indisponible />
  if (services.length === 0) return <p className="sv-vide">Aucun service suivi.</p>
  const arretes = services.filter((s) => s.actif === false)
  // « actif » illisible dans la réponse (J5c) : puce grise, état inconnu.
  const actifs = services.filter((s) => s.actif !== false)
  return (
    <>
      {arretes.length > 0 && (
        <ul className="sv-liste">
          {arretes.map((s) => (
            <li key={s.nom} className="sv-site panne">
              <span className="sv-point panne" aria-hidden />
              <span className="sv-site-nom">{s.nom}</span>
              <span className="sv-site-mesure">{s.etat_brut ?? 'arrêté'}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="sv-puces">
        {actifs.map((s) => (
          <span key={s.nom} className="sv-puce" title={s.actif === null ? 'État inconnu' : (s.etat_brut ?? undefined)}>
            <span className={`sv-point${s.actif ? ' ok' : ''}`} aria-hidden />
            {s.nom}
          </span>
        ))}
      </div>
    </>
  )
}

function Ligne({ cle, valeur }: { cle: string; valeur: React.ReactNode }): React.JSX.Element {
  return (
    <div className="sv-ligne">
      <span className="sv-ligne-cle">{cle}</span>
      <span className="sv-ligne-valeur">{valeur}</span>
    </div>
  )
}

function Batterie({ batterie }: { batterie: BatterieServeur | null }): React.JSX.Element {
  if (!batterie) return <Indisponible />
  const basse = batterie.pourcent !== null && batterie.pourcent <= 20 && batterie.secteur === false
  const m = batterie.maintien
  return (
    <>
      <div className="sv-batterie">
        <span className={`sv-batterie-pourcent${basse ? ' alerte' : ''}`}>{formaterPourcent(batterie.pourcent)}</span>
        <span className="sv-batterie-source">
          {batterie.secteur === null ? 'Source inconnue' : batterie.secteur ? 'Sur secteur' : 'Sur batterie'}
        </span>
      </div>
      <Jauge valeur={batterie.pourcent} alerte={basse} />
      <div className="sv-lignes">
        <Ligne cle="État" valeur={libelleEtatBatterie(batterie.etat)} />
        <Ligne
          cle="Énergie"
          valeur={`${formaterUnite(batterie.energie_wh, 'Wh')} / ${formaterUnite(batterie.energie_pleine_wh, 'Wh')}`}
        />
        <Ligne cle="Puissance" valeur={formaterUnite(batterie.puissance_w, 'W', 2)} />
        <Ligne
          cle="Maintien"
          valeur={
            m ? (
              <>
                {m.bas ?? '—'}–{m.haut ?? '—'} %{m.phase ? <span className="sv-ligne-note"> · {m.phase}</span> : null}
              </>
            ) : (
              '—'
            )
          }
        />
      </div>
    </>
  )
}

function Systeme({ systeme }: { systeme: SystemeServeur | null }): React.JSX.Element {
  if (!systeme) return <Indisponible />
  const jauges: Array<[string, number | null]> = [
    ['CPU', systeme.cpu],
    ['RAM', systeme.ram],
    ['Disque', systeme.disque]
  ]
  return (
    <>
      <div className="sv-jauges">
        {jauges.map(([nom, v]) => (
          <div key={nom} className="sv-jauge-ligne">
            <span className="sv-ligne-cle">{nom}</span>
            <Jauge valeur={v} alerte={v !== null && v >= 90} />
            <span className="sv-ligne-valeur">{formaterPourcent(v)}</span>
          </div>
        ))}
      </div>
      <div className="sv-lignes">
        <Ligne cle="Allumé depuis" valeur={formaterUptime(systeme.uptime_s)} />
        <Ligne cle="Température" valeur={formaterUnite(systeme.temperature_c, '°C')} />
        <Ligne cle="Consommation" valeur={formaterUnite(systeme.conso_w, 'W')} />
      </div>
    </>
  )
}

/** Message principal selon l'état (au-dessus du détail). */
function Message({ instantane, configurer }: { instantane: InstantaneServeur; configurer: () => void }): React.JSX.Element | null {
  const { etat, erreur, echecs, donnees, erreurSansReponse } = instantane
  const code = codeEncart(instantane)
  switch (etat) {
    case 'inconnu':
      return (
        <div className="sv-message">
          <Settings size={17} className="sv-message-icone" />
          <div>
            <p className="sv-message-titre">
              Le serveur n’est pas encore configuré
              <CodeErreur code={code} className="sv-titre-code" />
            </p>
            <p className="sv-message-detail">Saisis son adresse et le jeton Cartable dans les Paramètres.</p>
            <button className="bouton principal sv-message-bouton" onClick={configurer}>
              Configurer le serveur
            </button>
          </div>
        </div>
      )
    case 'jeton_refuse':
      return (
        <div className="sv-message">
          <KeyRound size={17} className="sv-message-icone" />
          <div>
            <p className="sv-message-titre">
              Jeton refusé
              <CodeErreur code={code} className="sv-titre-code" />
            </p>
            <p className="sv-message-detail">
              Le serveur répond mais n’accepte pas le jeton{erreur ? ` (${erreur.replace(/^jeton refusé /i, '')})` : ''}. Vérifie-le
              dans les Paramètres.
            </p>
            <button className="bouton sv-message-bouton" onClick={configurer}>
              Ouvrir les Paramètres
            </button>
          </div>
        </div>
      )
    case 'hors_reseau':
      return (
        <div className="sv-message">
          <img src={iconeHorsReseau} alt="" className="sv-message-image" />
          <div>
            <p className="sv-message-titre">
              Ce PC n’est pas sur Tailscale
              <CodeErreur code={code} className="sv-titre-code" />
            </p>
            <p className="sv-message-detail">Le serveur n’est pas en cause : reconnecte Tailscale sur ce PC.</p>
          </div>
        </div>
      )
    case 'hors_tension':
      return (
        <div className="sv-message rouge">
          <PlugZap size={17} className="sv-message-icone" />
          <div>
            {/* « Ne répond plus » seulement en l'absence réelle de réponse ; sinon la vraie cause (HTTP 500, réponse illisible…). */}
            <p className="sv-message-titre">
              {erreurSansReponse ? 'Le serveur ne répond plus' : 'Le serveur répond, mais pas comme prévu'}
              <CodeErreur code={code} className="sv-titre-code" />
            </p>
            <p className="sv-message-detail">{phraseEchecs(echecs, erreur)}. Nouvel essai à chaque vérification.</p>
          </div>
        </div>
      )
    case 'attente':
      return (
        <div className="sv-message">
          <RefreshCw size={17} className="sv-message-icone" />
          <div>
            <p className="sv-message-titre">
              Vérification en cours…
              <CodeErreur code="CAR-103" className="sv-titre-code" />
            </p>
            {echecs > 0 && (
              <p className="sv-message-detail">
                {phraseEchecs(echecs, erreur)} : rouge au {ECHECS_AVANT_HORS_TENSION}e.
                <CodeErreur code={instantane.codeErreur} className="sv-titre-code" />
              </p>
            )}
          </div>
        </div>
      )
    case 'ok':
    case 'alerte':
      return (
        <>
          {etat === 'alerte' && donnees && donnees.problemes.length > 0 && (
            <div className="sv-message orange">
              <TriangleAlert size={17} className="sv-message-icone" />
              <ul className="sv-problemes">
                {donnees.problemes.map((p, i) => {
                  // Un problème qui commence par un code du relais (« SRV-101 : … ») : code affiché tel quel, à part.
                  const { code: codeRelais, texte } = extraireCode(p)
                  return (
                    <li key={i}>
                      <span>{texte}</span>
                      <CodeErreur code={codeRelais} />
                    </li>
                  )
                })}
              </ul>
            </div>
          )}
          {echecs > 0 && (
            <p className="sv-note">
              {phraseEchecs(echecs, erreur)} : rouge au {ECHECS_AVANT_HORS_TENSION}e.
              <CodeErreur code={instantane.codeErreur} />
            </p>
          )}
        </>
      )
  }
}

/** Panneau de détail qui glisse au-dessus du contenu, à côté de la barre. Fermeture : clic dehors ou Échap. */
export function PanneauServeur({ ouvert, instantane, fermer, configurer }: Props): React.JSX.Element {
  // Les vues Google (WebContentsView) passent au-dessus du DOM : on les remplace par leur image tant que le panneau est ouvert.
  useRecouvrementTantQue(ouvert)
  const ref = useRef<HTMLElement>(null)

  useEffect(() => {
    if (!ouvert) return
    // Focus dans le panneau à l'ouverture (clavier, lecteurs d'écran).
    ref.current?.focus({ preventScroll: true })
    const auClic = (e: PointerEvent): void => {
      const cible = e.target as Element | null
      if (!cible || ref.current?.contains(cible)) return
      if (cible.closest('.serveur-bouton')) return // l'encart bascule lui-même le panneau
      if (cible.closest('.code-erreur-bulle')) return // bulle d'un code (portail), ouverte depuis le panneau
      fermer()
    }
    const auClavier = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') fermer()
    }
    document.addEventListener('pointerdown', auClic, true)
    document.addEventListener('keydown', auClavier)
    return () => {
      document.removeEventListener('pointerdown', auClic, true)
      document.removeEventListener('keydown', auClavier)
    }
  }, [ouvert, fermer])

  const { etat, donnees, enCours } = instantane
  const l = libelleEncart(instantane)
  const perimees = donnees !== null && etat !== 'ok' && etat !== 'alerte'
  const sites = donnees?.sites ?? null
  const services = donnees?.services ?? null
  const sitesEnPanne = sites?.filter((s) => tonSite(s) === 'panne').length ?? 0
  const servicesActifs = services?.filter((s) => s.actif === true).length ?? 0

  return (
    <AnimatePresence>
      {ouvert && (
        <motion.aside
          ref={ref}
          className="sv-panneau"
          role="dialog"
          aria-label="Détail du serveur"
          tabIndex={-1}
          initial={{ opacity: 0, x: -28 }}
          animate={{ opacity: 1, x: 0, transition: RESSORT_PANNEAU }}
          exit={{ opacity: 0, x: -20, transition: { duration: 0.12, ease: 'easeIn' } }}
        >
          <header className="sv-entete">
            <div className="sv-entete-etat">
              {etat === 'hors_reseau' ? (
                <img src={iconeHorsReseau} alt="" className="sv-entete-image" />
              ) : (
                <span className="sv-entete-pastille" style={{ ['--couleur-etat' as string]: COULEUR_ETAT[etat] }} />
              )}
              <div>
                <h2 className="sv-entete-titre">
                  {etat === 'inconnu' ? 'Serveur non configuré' : l.titre === 'Serveur' ? `Serveur : ${l.detail.toLowerCase()}` : l.titre}
                </h2>
                <p className="sv-entete-detail">
                  <CodeErreur code={codeEncart(instantane)} className="sv-entete-code" /> Vérifié à {formaterHeure(instantane.derniereVerification)}
                  {instantane.dureeRequeteMs !== null && !perimees ? ` · ${formaterMs(instantane.dureeRequeteMs)}` : ''}
                </p>
              </div>
            </div>
            <div className="sv-entete-actions">
              <button
                className="sv-icone-bouton"
                onClick={() => void window.cartable.serveur.actualiser()}
                disabled={enCours || etat === 'inconnu'}
                aria-label="Actualiser"
                title="Actualiser"
              >
                <RefreshCw size={16} strokeWidth={1.8} className={enCours ? 'sv-tourne' : undefined} />
              </button>
              <button className="sv-icone-bouton" onClick={fermer} aria-label="Fermer" title="Fermer (Échap)">
                <X size={16} strokeWidth={1.8} />
              </button>
            </div>
          </header>

          <div className="sv-corps">
            <Message instantane={instantane} configurer={configurer} />

            {donnees && (
              <div className={`sv-donnees${perimees ? ' perimees' : ''}`}>
                {perimees && <p className="sv-note">Dernières données reçues à {formaterHeure(instantane.derniereReponse)}.</p>}
                {!perimees && instantane.avertissements.length > 0 && (
                  <p className="sv-note" title={instantane.avertissements.join('\n')}>
                    {instantane.avertissements.length > 1
                      ? `${instantane.avertissements.length} parties de la réponse étaient illisibles : ignorées ou « inconnues ».`
                      : 'Une partie de la réponse était illisible : ignorée ou « inconnue ».'}
                    <CodeErreur code="CAR-124" />
                  </p>
                )}
                <Section
                  icone={<Globe size={15} />}
                  titre="Sites"
                  resume={sites ? (sitesEnPanne > 0 ? `${sitesEnPanne} en panne` : `${sites.length} suivis`) : undefined}
                >
                  <Sites sites={sites} />
                </Section>
                <Section
                  icone={<Server size={15} />}
                  titre="Services"
                  resume={services ? `${servicesActifs} actifs sur ${services.length}` : undefined}
                >
                  <Services services={services} />
                </Section>
                <Section
                  icone={donnees.batterie?.secteur ? <BatteryCharging size={15} /> : <BatteryMedium size={15} />}
                  titre="Batterie"
                >
                  <Batterie batterie={donnees.batterie} />
                </Section>
                <Section icone={<Cpu size={15} />} titre="Système">
                  <Systeme systeme={donnees.systeme} />
                </Section>
                <p className="sv-pied">
                  Mesure du serveur à {formaterHeure(donnees.horodatage)}
                  {donnees.duree_mesure_ms !== null ? ` (${formaterMs(donnees.duree_mesure_ms)})` : ''}
                </p>
              </div>
            )}

            {!donnees && etat !== 'inconnu' && etat !== 'attente' && (
              <p className="sv-vide">
                <WifiOff size={14} /> Aucune donnée reçue pour l’instant.
              </p>
            )}
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  )
}
