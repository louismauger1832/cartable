import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { PAGES_VALIDES } from '../../shared/constantes'
import { curseurActif, type PageId } from '../../shared/types'
import { BarreTitre } from './components/BarreTitre'
import { BarreLaterale } from './components/BarreLaterale'
import { Curseur } from './components/Curseur'
import { Cours } from './pages/Cours'
import { Gmail } from './pages/Gmail'
import { Accueil } from './pages/Accueil'
import { Agenda } from './pages/Agenda'
import { Drive } from './pages/Drive'
import { Parametres } from './pages/Parametres'
import { useReglages } from './hooks/useReglages'
import { useMouvementReduit } from './hooks/useMouvementReduit'
import { useCompteurFps } from './hooks/useCompteurFps'
import { CompteurFps } from './components/CompteurFps'
import { RechercheGlobale } from './components/recherche/RechercheGlobale'

const TITRES: Record<PageId, string> = {
  accueil: 'Accueil',
  cours: 'Cours',
  gmail: 'Gmail',
  agenda: 'Agenda',
  drive: 'Drive',
  parametres: 'Paramètres'
}

/** Fenêtre principale : barre de titre, barre latérale, page active, curseur. */
export function App(): React.JSX.Element {
  const [page, setPage] = useState<PageId>('accueil')
  const [reglages, ecrireReglages] = useReglages()
  const mouvementReduit = useMouvementReduit()
  const compteurFps = useCompteurFps()

  // Couleur de la rubrique (theme/variables.css) pour toute la fenêtre : une écriture par changement de page.
  useEffect(() => {
    document.documentElement.dataset.rubrique = page
  }, [page])

  // Navigation demandée par le principal (clic sur la notification de mise à jour, mode capture).
  useEffect(
    () =>
      window.cartable.navigation.surAller((p) => {
        if ((PAGES_VALIDES as readonly string[]).includes(p)) setPage(p)
      }),
    []
  )

  return (
    <div className="fenetre">
      <BarreTitre sousTitre={TITRES[page]} agrandissable />
      <div className="corps">
        <BarreLaterale page={page} surPage={setPage} />
        <main className="contenu">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={page}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0, transition: { duration: 0.16, ease: [0.22, 1, 0.36, 1] } }}
              exit={{ opacity: 0, y: -4, transition: { duration: 0.09, ease: 'easeIn' } }}
              style={{ minHeight: '100%' }}
            >
              {page === 'accueil' && <Accueil />}
              {page === 'cours' && <Cours />}
              {page === 'gmail' && <Gmail />}
              {page === 'agenda' && <Agenda />}
              {page === 'drive' && <Drive />}
              {page === 'parametres' && (
                <Parametres reglages={reglages} ecrireReglages={ecrireReglages} mouvementReduit={mouvementReduit} />
              )}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
      <RechercheGlobale />
      <Curseur actif={curseurActif(reglages, mouvementReduit)} />
      {compteurFps && <CompteurFps />}
    </div>
  )
}
