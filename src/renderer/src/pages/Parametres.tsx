import { useEffect, useState } from 'react'
import { motion } from 'motion/react'
import { CheckCircle2, Download, History, Info, LoaderCircle, MousePointer2, RefreshCw, RotateCw, CloudOff, Wrench } from 'lucide-react'
import { curseurActif, type EtatMaj, type InfosApp, type Reglages } from '../../../shared/types'
import { Interrupteur } from '../components/Interrupteur'
import { CodeErreur } from '../components/CodeErreur'
import { EclatCarte } from '../components/EclatCarte'
import { Connecteurs } from '../components/connecteurs/Connecteurs'
import { JournalChangements } from '../components/JournalChangements'
import journal from '../../../../CHANGELOG.md?raw'

interface Props {
  reglages: Reglages
  ecrireReglages: (partiel: Partial<Reglages>) => void
  mouvementReduit: boolean
}

function heureLisible(iso?: string): string | null {
  if (!iso) return null
  const d = new Date(iso)
  return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
}

function descriptionMaj(etat: EtatMaj): { titre: string; detail?: string; icone: React.JSX.Element } {
  const derniere = heureLisible(etat.derniereVerification)
  switch (etat.phase) {
    case 'desactivee':
      return {
        titre: 'Mises à jour désactivées en développement',
        detail: 'Elles fonctionnent dans la version installée (.exe).',
        icone: <Wrench size={18} className="maj-etat-icone" />
      }
    case 'inactive':
      return { titre: 'Pas encore vérifié', detail: 'La vérification se lance quelques secondes après le démarrage.', icone: <Info size={18} className="maj-etat-icone" /> }
    case 'verification':
      return { titre: 'Recherche d’une mise à jour…', icone: <LoaderCircle size={18} className="maj-etat-icone accent tourne" /> }
    case 'a_jour':
      return {
        titre: 'Cartable est à jour',
        detail: derniere ? `Dernière vérification à ${derniere}.` : undefined,
        icone: <CheckCircle2 size={18} className="maj-etat-icone accent" />
      }
    case 'disponible':
    case 'telechargement':
      return {
        titre: `Téléchargement de la version ${etat.version ?? ''}…`,
        detail: `${etat.progression ?? 0} %`,
        icone: <Download size={18} className="maj-etat-icone accent" />
      }
    case 'prete':
      return {
        titre: `La version ${etat.version ?? ''} est prête`,
        detail: 'Redémarre Cartable pour l’installer.',
        icone: <CheckCircle2 size={18} className="maj-etat-icone accent" />
      }
    case 'erreur':
      return {
        titre: 'Impossible de vérifier les mises à jour',
        detail: [etat.message, derniere ? `(${derniere})` : ''].filter(Boolean).join(' '),
        icone: <CloudOff size={18} className="maj-etat-icone" />
      }
  }
}

function BlocEntete({ icone, titre, sousTitre }: { icone: React.JSX.Element; titre: string; sousTitre?: string }): React.JSX.Element {
  return (
    <div className="bloc-entete">
      <div className="bloc-icone">{icone}</div>
      <div>
        <h2 className="bloc-titre">{titre}</h2>
        {sousTitre && <p className="bloc-sous-titre">{sousTitre}</p>}
      </div>
    </div>
  )
}

export function Parametres({ reglages, ecrireReglages, mouvementReduit }: Props): React.JSX.Element {
  const [infos, setInfos] = useState<InfosApp | null>(null)
  const [maj, setMaj] = useState<EtatMaj>({ phase: 'inactive' })

  useEffect(() => {
    void window.cartable.app.infos().then(setInfos)
    void window.cartable.maj.etat().then((e) => e && setMaj(e))
    return window.cartable.maj.surChangement(setMaj)
  }, [])

  const d = descriptionMaj(maj)
  const enCours = ['verification', 'disponible', 'telechargement'].includes(maj.phase)
  const peutVerifier = maj.phase !== 'desactivee' && !enCours && maj.phase !== 'prete'
  const montrerProgression = maj.phase === 'disponible' || maj.phase === 'telechargement' || maj.phase === 'prete'

  return (
    <div className="page">
      <header className="page-entete page-entete-bande">
        <h1 className="page-titre">Paramètres</h1>
        <p className="page-sous-titre">Comptes connectés, version, mises à jour et apparence de Cartable.</p>
      </header>

      <div className="parametres-grille">
        <Connecteurs />

        <section className="carte bloc">
          <EclatCarte />
          <BlocEntete icone={<Info size={17} />} titre="Application" sousTitre="Ce qui tourne sur ce PC" />
          <div className="lignes">
            <div className="ligne">
              <span className="ligne-cle">Version</span>
              <span className="ligne-valeur">{infos ? infos.version : '…'}</span>
            </div>
            <div className="ligne">
              <span className="ligne-cle">Mode</span>
              <span className="ligne-valeur">{infos ? (infos.empaquetee ? 'Installée' : 'Développement') : '…'}</span>
            </div>
            <div className="ligne">
              <span className="ligne-cle">Electron</span>
              <span className="ligne-valeur">{infos?.electron ?? '…'}</span>
            </div>
            <div className="ligne">
              <span className="ligne-cle">Chromium</span>
              <span className="ligne-valeur">{infos?.chrome ?? '…'}</span>
            </div>
          </div>
        </section>

        <section className="carte bloc">
          <EclatCarte />
          <BlocEntete icone={<RefreshCw size={17} />} titre="Mises à jour" sousTitre="Depuis les Releases GitHub" />
          <div className="maj-etat" aria-live="polite">
            {d.icone}
            <div>
              <div className="maj-etat-titre">
                {d.titre}
                {maj.phase === 'erreur' && <CodeErreur code="CAR-600" className="decale" />}
              </div>
              {d.detail && <div className="maj-etat-detail">{d.detail}</div>}
            </div>
          </div>
          {montrerProgression && (
            <div className="maj-progression" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={maj.progression ?? 0}>
              <motion.div
                className="maj-progression-barre"
                initial={false}
                animate={{ scaleX: (maj.progression ?? 0) / 100 }}
                transition={{ type: 'spring', stiffness: 120, damping: 24 }}
              />
            </div>
          )}
          <div className="maj-actions">
            <button className="bouton" disabled={!peutVerifier} onClick={() => void window.cartable.maj.verifier()}>
              <RefreshCw size={15} strokeWidth={1.8} />
              Vérifier
            </button>
            {maj.phase === 'prete' && (
              <button className="bouton principal" onClick={() => void window.cartable.maj.installer()}>
                <RotateCw size={15} strokeWidth={1.8} />
                Redémarrer et installer
              </button>
            )}
          </div>
        </section>

        <section className="carte bloc parametres-pleine">
          <EclatCarte />
          <BlocEntete icone={<MousePointer2 size={17} />} titre="Apparence" />
          <div className="reglage">
            <div>
              <div className="reglage-titre">Curseur animé</div>
              <div className="reglage-detail">
                {mouvementReduit && reglages.curseurAnime === 'auto'
                  ? 'Désactivé d’office : Windows demande de réduire les animations. Tu peux l’activer quand même.'
                  : 'Point net, anneau à ressort et halo qui éclaire le bord des cartes.'}
              </div>
            </div>
            <Interrupteur
              libelle="Curseur animé"
              actif={curseurActif(reglages, mouvementReduit)}
              surChangement={(v) => ecrireReglages({ curseurAnime: v ? 'oui' : 'non' })}
            />
          </div>
        </section>

        <section className="carte bloc parametres-pleine">
          <EclatCarte />
          <BlocEntete icone={<History size={17} />} titre="Journal des changements" sousTitre="Ce qui a changé à chaque version" />
          <JournalChangements markdown={journal} />
        </section>
      </div>
    </div>
  )
}
