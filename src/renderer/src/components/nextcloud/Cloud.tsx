import { useEffect, useState } from 'react'
import { motion } from 'motion/react'
import { Cloud as IconeCloud, CloudDownload, LoaderCircle, MessageCircleQuestion, Plug, RotateCw, X } from 'lucide-react'
import { aTelecharger, compteEnregistre, type ElementCloud, type EtatCopies, type EtatEnvoi, type EtatNextcloud, type Reponse, type ResultatTelechargement } from '../../../../shared/nextcloud'
import { codeEtatNextcloud, codeNextcloud } from '../../../../shared/codes'
import { EclatCarte } from '../EclatCarte'
import { CodeErreur } from '../CodeErreur'
import { formaterTaille, ilYA } from '../drive/logique'
import '../drive/drive.css'
import { Avancement, Bandeau, Vide, type Avis } from './Commun'
import { Confirmation, QuestionEnvoi } from './Dialogues'
import { BoutonVerifier, MesFichiers } from './MesFichiers'
import { Parcourir } from './Parcourir'
import { fraction, phraseATelecharger, phraseEnvoi, phraseTache } from './logique'
import { useCopies, useEnvois, useEtatNextcloud } from './useNextcloud'
import './nextcloud.css'

type Vue = 'fichiers' | 'parcourir'
const memoire: { vue: Vue } = { vue: 'fichiers' }

const api = (): typeof window.cartable.nextcloud => window.cartable.nextcloud

/** Section « Cloud » de l'onglet Cours : copies hors ligne et explorateur du Nextcloud. */
export function Cloud({ maintenant }: { maintenant: number }): React.JSX.Element | null {
  const etat = useEtatNextcloud()
  const copies = useCopies()
  const envois = useEnvois()
  const [vue, setVueBrute] = useState(memoire.vue)
  const [avis, setAvis] = useState<Avis | null>(null)
  const [aConfirmer, setAConfirmer] = useState<{ taille: number; repondre: (accord: boolean) => void } | null>(null)
  /** Question d'envoi fermée sans réponse : l'envoi reste en pause. */
  const [questionFermee, setQuestionFermee] = useState<string | null>(null)

  // Ouverture de la section : comparaison en lecture seule (rien n'est téléchargé).
  useEffect(() => void api().verifierCopies(), [])

  if (!etat || !copies) return null
  const enregistre = compteEnregistre(etat.phase)
  if (!enregistre && copies.elements === 0 && copies.stockage === 'ok') return <NonConnecte etat={etat} />

  const setVue = (v: Vue): void => {
    memoire.vue = v
    setVueBrute(v)
    setAvis(null)
  }

  /** Lance un téléchargement demandé par un clic ; au-delà de 500 Mo, Louis confirme d'abord la taille. */
  const telecharger = async (demander: (jeton?: string) => Promise<Reponse<ResultatTelechargement> | null>, lance: Avis | null, jeton?: string): Promise<boolean> => {
    setAvis(null)
    const r = await demander(jeton)
    if (!r) return false
    if (!r.ok) {
      if (r.erreur.code !== 'annule') setAvis({ ok: false, titre: r.erreur.titre, detail: r.erreur.detail, code: codeNextcloud(r.erreur.code) })
      return false
    }
    const v = r.valeur
    if (v.type === 'a-confirmer') {
      return new Promise((suite) => {
        setAConfirmer({
          taille: v.taille,
          repondre: (accord) => {
            setAConfirmer(null)
            if (accord) void telecharger(demander, lance, v.jeton).then(suite)
            else suite(false)
          }
        })
      })
    }
    setAvis(v.type === 'rien' ? { ok: true, titre: 'Rien à télécharger : tes copies sont à jour.' } : lance)
    return true
  }
  const mettreAJour = (id: string | null): void => void telecharger((jeton) => api().mettreAJourCopie(id, jeton), null)
  const ajouter = (e: ElementCloud): Promise<boolean> =>
    telecharger((jeton) => api().ajouterCopie(e.id, jeton), { ok: true, titre: `« ${e.nom} » se télécharge.`, detail: 'Tu le retrouveras dans Mes fichiers.' })

  const question = envois.find((e) => e.question !== null && e.question.id !== questionFermee)
  const envoisFinis = envois.filter((e) => e.phase === 'termine' || e.phase === 'echec' || e.phase === 'annule').length

  return (
    <div className="nc">
      <header className="cours-entete">
        <div className="cours-entete-ligne">
          <div className="cours-entete-textes">
            <h1 className="cours-titre">Cloud</h1>
            <p className="cours-sous-titre-page">{sousTitre(etat, copies, maintenant)}</p>
          </div>
          {vue === 'fichiers' && <BoutonVerifier copies={copies} desactive={!enregistre} />}
        </div>
        <div className="cours-onglets" role="tablist">
          <OngletCloud actif={vue === 'fichiers'} surClic={() => setVue('fichiers')} libelle="Mes fichiers" />
          <OngletCloud actif={vue === 'parcourir'} surClic={() => setVue('parcourir')} libelle="Parcourir le Nextcloud" />
        </div>
      </header>

      {avis && <Bandeau avis={avis} surFermer={() => setAvis(null)} />}
      <Connexion etat={etat} />
      <Copies copies={copies} connecte={enregistre} mettreAJour={mettreAJour} />
      {envois.map((e) => (
        <LigneEnvoi key={e.id} envoi={e} surRepondre={e.question && e.question.id === questionFermee ? () => setQuestionFermee(null) : undefined} />
      ))}

      <section className="carte nc-carte">
        <EclatCarte />
        {vue === 'fichiers' ? (
          <MesFichiers copies={copies} connecte={enregistre} maintenant={maintenant} surAvis={setAvis} mettreAJour={mettreAJour} surAjouter={() => setVue('parcourir')} />
        ) : enregistre ? (
          <Parcourir maintenant={maintenant} envoisFinis={envoisFinis} surAvis={setAvis} ajouter={ajouter} />
        ) : (
          <Vide icone={IconeCloud} titre="Nextcloud n’est pas connecté" texte="Connecte-le dans Paramètres → Connecteurs." code="CAR-302">
            <BoutonConnecteurs />
          </Vide>
        )}
      </section>

      {question && <QuestionEnvoi key={question.question?.id} envoi={question} surFermer={() => setQuestionFermee(question.question?.id ?? null)} />}
      {aConfirmer && (
        <Confirmation
          titre={`Télécharger ${formaterTaille(aConfirmer.taille)} ?`}
          action="Télécharger"
          surFermer={() => aConfirmer.repondre(false)}
          surConfirmer={() => aConfirmer.repondre(true)}
        >
          <p>C’est plus de 500 Mo. Les copies sont chiffrées et gardées sur ce PC.</p>
        </Confirmation>
      )}
    </div>
  )
}

function sousTitre(etat: EtatNextcloud, copies: EtatCopies, maintenant: number): string {
  const { verification: v } = copies
  return [
    etat.compte && `Nextcloud de ${etat.compte}`,
    copies.elements > 0 && `${formaterTaille(copies.octets)} hors ligne`,
    v.enCours ? 'comparaison avec le Nextcloud…' : v.derniere && `comparé ${ilYA(v.derniere, maintenant)}`
  ]
    .filter(Boolean)
    .join(' · ')
}

function BoutonConnecteurs(): React.JSX.Element {
  return (
    <button className="bouton principal" onClick={() => api().allerConnecteurs()}>
      <Plug size={15} strokeWidth={1.8} /> Ouvrir les Connecteurs
    </button>
  )
}

function NonConnecte({ etat }: { etat: EtatNextcloud }): React.JSX.Element {
  const enCours = etat.phase === 'attente'
  return (
    <div className="cours-centre nc-centre">
      <section className="carte cours-vide">
        <EclatCarte />
        <div className="cours-vide-icone">{enCours ? <LoaderCircle size={30} className="tourne" /> : <IconeCloud size={30} strokeWidth={1.6} />}</div>
        <h1 className="cours-vide-titre">{enCours ? 'Connexion en cours…' : 'Connecte ton Nextcloud'}</h1>
        <p className="cours-vide-detail">
          {enCours ? 'Termine la connexion dans ton navigateur, puis reviens ici.' : 'Paramètres → Connecteurs : connecte ton Nextcloud pour retrouver tes fichiers ici, même sans connexion.'}
        </p>
        <div className="cours-vide-actions">
          <BoutonConnecteurs />
        </div>
      </section>
    </div>
  )
}

function OngletCloud({ actif, surClic, libelle }: { actif: boolean; surClic: () => void; libelle: string }): React.JSX.Element {
  return (
    <button className={`cours-onglet${actif ? ' actif' : ''}`} role="tab" aria-selected={actif} onClick={surClic}>
      {actif && <motion.span layoutId="nc-onglet-actif" className="cours-onglet-fond" transition={{ type: 'spring', stiffness: 520, damping: 42 }} />}
      <span className="cours-onglet-texte">{libelle}</span>
    </button>
  )
}

/** Serveur injoignable ou compte à reconnecter : les copies restent lisibles. */
function Connexion({ etat }: { etat: EtatNextcloud }): React.JSX.Element | null {
  if (etat.phase === 'connecte' || etat.phase === 'attente') return null
  const titre = etat.erreur?.titre ?? 'Nextcloud n’est pas connecté'
  return (
    <Bandeau avis={{ ok: false, titre, detail: [etat.erreur?.detail, 'Tes copies hors ligne restent lisibles.'].filter(Boolean).join(' '), code: codeEtatNextcloud(etat) }}>
      {etat.phase === 'injoignable' ? (
        <button className="bouton" onClick={() => void api().tester()}>
          <RotateCw size={14} strokeWidth={1.8} /> Réessayer
        </button>
      ) : (
        <BoutonConnecteurs />
      )}
    </Bandeau>
  )
}

/** Téléchargement en cours, différences trouvées, soucis de stockage. Rien ne se lance sans un clic. */
function Copies({ copies, connecte, mettreAJour }: { copies: EtatCopies; connecte: boolean; mettreAJour: (id: string | null) => void }): React.JSX.Element | null {
  const [recommencer, setRecommencer] = useState(false)
  const { tache, bilan, stockage } = copies

  if (stockage === 'index-illisible') {
    return (
      <>
        <Bandeau avis={{ ok: false, titre: 'La liste de tes copies est illisible sur ce PC', detail: 'Rien n’a été effacé. Tes fichiers du Nextcloud ne sont pas concernés.', code: 'CAR-323' }}>
          <button className="bouton" onClick={() => setRecommencer(true)}>
            Repartir de zéro…
          </button>
        </Bandeau>
        {recommencer && (
          <Confirmation
            titre="Effacer les copies illisibles de ce PC ?"
            action="Effacer de ce PC"
            danger
            surFermer={() => setRecommencer(false)}
            surConfirmer={() => {
              setRecommencer(false)
              void api().recommencerCopies()
            }}
          >
            <p>Tu pourras ensuite ajouter de nouveau tes dossiers. Rien ne change sur ton Nextcloud.</p>
          </Confirmation>
        )}
      </>
    )
  }
  if (tache) {
    return (
      <div className="nc-bandeau" role="status">
        <LoaderCircle size={16} className="tourne" />
        <div className="nc-bandeau-texte">
          <strong>{tache.libelle}</strong>
          <span>{[phraseTache(tache), tache.enCours].filter(Boolean).join(' · ')}</span>
          <Avancement valeur={fraction(tache.faits, tache.total, tache.octets, tache.octetsTotal)} libelle={tache.libelle} />
        </div>
        <button className="bouton" onClick={() => void api().annulerCopie()}>
          <X size={14} strokeWidth={1.8} /> Annuler
        </button>
      </div>
    )
  }
  const attente = aTelecharger(bilan) > 0
  const verif = copies.verification.erreur
  return (
    <>
      {copies.erreur && <Bandeau avis={{ ok: false, titre: copies.erreur.titre, detail: copies.erreur.detail, code: codeNextcloud(copies.erreur.code) }} />}
      {copies.autreCompte && (
        <Bandeau avis={{ ok: false, titre: 'Ces copies viennent d’un autre compte Nextcloud', detail: 'Tu peux les lire, mais pas les mettre à jour. Retire-les de Cartable pour en ajouter d’autres.', code: 'CAR-309' }} />
      )}
      {/* Serveur injoignable ou compte refusé : déjà dit par l'état de la connexion. */}
      {verif && !['injoignable', 'reconnexion', 'maintenance', 'certificat', 'redirection', 'non_connecte'].includes(verif.code) && (
        <Bandeau avis={{ ok: false, titre: 'Comparaison avec le Nextcloud incomplète', detail: verif.titre, code: codeNextcloud(verif.code) }} />
      )}
      {attente && !copies.autreCompte && (
        <div className="nc-bandeau" role="status">
          <CloudDownload size={16} strokeWidth={1.8} />
          <div className="nc-bandeau-texte">
            <strong>{phraseATelecharger(bilan)}</strong>
            <span>{stockage === 'cle-illisible' ? 'Des copies ne se déchiffrent plus sur ce PC. Rien n’a été effacé.' : 'Rien n’est téléchargé tant que tu ne cliques pas.'}</span>
          </div>
          <button className="bouton principal" disabled={!connecte} onClick={() => mettreAJour(null)}>
            {bilan.illisibles === aTelecharger(bilan) ? 'Télécharger à nouveau' : 'Tout mettre à jour'}
          </button>
        </div>
      )}
    </>
  )
}

const FINIS: ReadonlySet<EtatEnvoi['phase']> = new Set(['termine', 'echec', 'annule'])

function LigneEnvoi({ envoi: e, surRepondre }: { envoi: EtatEnvoi; surRepondre?: () => void }): React.JSX.Element {
  const fini = FINIS.has(e.phase)
  return (
    <div className={`nc-bandeau${e.phase === 'echec' ? ' alerte' : ''}`} role="status">
      {fini ? <IconeCloud size={16} strokeWidth={1.8} /> : <LoaderCircle size={16} className={e.phase === 'conflit' ? undefined : 'tourne'} />}
      <div className="nc-bandeau-texte">
        <strong>Envoi vers « {e.destination} »</strong>
        <span>{[phraseEnvoi(e), e.phase === 'envoi' && e.enCours].filter(Boolean).join(' · ')}</span>
        {e.erreur && (
          <span>
            {[e.erreur.titre, e.erreur.detail].filter(Boolean).join('. ')}
            <CodeErreur code={codeNextcloud(e.erreur.code)} className="nc-code" />
          </span>
        )}
        {e.echecs.length > 0 && (
          <ul className="nc-echecs">
            {e.echecs.map((x) => (
              <li key={x.nom}>
                {x.nom} : {x.titre}
              </li>
            ))}
          </ul>
        )}
        {e.remarques.length > 0 && (
          <ul className="nc-echecs">
            {e.remarques.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        )}
        {e.nbEchecs > e.echecs.length && <span className="nc-echec">et {e.nbEchecs - e.echecs.length} autres</span>}
        {e.nettoyageImpossible && <span>Des morceaux d’envoi temporaires restent sur le Nextcloud : il les efface lui-même au bout d’un jour environ.</span>}
        {!fini && e.phase !== 'attente' && <Avancement valeur={fraction(e.fichiers.faits, e.fichiers.total, e.octets.faits, e.octets.total)} libelle="Envoi" />}
      </div>
      {surRepondre && (
        <button className="bouton principal" onClick={surRepondre}>
          <MessageCircleQuestion size={14} strokeWidth={1.8} /> Répondre
        </button>
      )}
      {e.phase === 'echec' && (
        <button className="bouton" onClick={() => void api().reessayerEnvoi(e.id)}>
          <RotateCw size={14} strokeWidth={1.8} /> Réessayer
        </button>
      )}
      {fini ? (
        <button className="drive-bouton" onClick={() => void api().fermerEnvoi(e.id)} aria-label="Fermer" title="Fermer">
          <X size={14} strokeWidth={1.8} />
        </button>
      ) : (
        <button className="bouton" title={e.finalisation ? 'Le fichier en cours sera terminé, les suivants ne partiront pas' : undefined} onClick={() => void api().annulerEnvoi(e.id)}>
          <X size={14} strokeWidth={1.8} /> Annuler
        </button>
      )}
    </div>
  )
}
