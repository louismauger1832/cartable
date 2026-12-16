import { StrictMode, Suspense, lazy } from 'react'
import { createRoot } from 'react-dom/client'
import { MotionConfig } from 'motion/react'
import '@fontsource/outfit/400.css'
import '@fontsource/outfit/500.css'
import '@fontsource/outfit/600.css'
import './theme/global.css'
import './theme/app.css'
import { App } from './App'
import { FenetreOutil } from './outils/FenetreOutil'
import { estOutilId } from '../../shared/outils'

// Fenêtre flottante d'une capture du lecteur PDF (P1), chargée à la demande : « #capture=<id> ».
const FenetreCapture = lazy(() => import('./outils/capture/FenetreCapture').then((m) => ({ default: m.FenetreCapture })))

// prefers-reduced-motion ne coupe que le curseur maison (contrat J1) : les transitions de l'interface restent.
// La fenêtre principale n'a pas de hash ; une fenêtre outil est chargée avec « #outil=<id> ».
const parametres = new URLSearchParams(window.location.hash.slice(1))
const outil = parametres.get('outil')
const capture = parametres.has('capture')

createRoot(document.getElementById('racine')!).render(
  <StrictMode>
    <MotionConfig reducedMotion="never">
      {capture ? (
        <Suspense fallback={null}>
          <FenetreCapture />
        </Suspense>
      ) : estOutilId(outil) ? (
        <FenetreOutil id={outil} />
      ) : (
        <App />
      )}
    </MotionConfig>
  </StrictMode>
)
