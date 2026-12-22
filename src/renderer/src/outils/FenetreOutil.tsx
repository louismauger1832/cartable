import type { ComponentType } from 'react'
import { Calculator, School, Sparkles, type LucideProps } from 'lucide-react'
import { OUTILS } from '../../../shared/outils'
import { curseurActif, type OutilId } from '../../../shared/types'
import { BarreTitre } from '../components/BarreTitre'
import { Curseur } from '../components/Curseur'
import { PageAttente } from '../components/PageAttente'
import { useReglages } from '../hooks/useReglages'
import { useMouvementReduit } from '../hooks/useMouvementReduit'
import { useCompteurFps } from '../hooks/useCompteurFps'
import { CompteurFps } from '../components/CompteurFps'
import { Calculatrice } from './calculatrice/Calculatrice'
import { EcoleDirecte } from './ecole-directe/EcoleDirecte'
import { ClaudeCode } from './claude-code/ClaudeCode'

const CONTENU: Record<OutilId, { icone: ComponentType<LucideProps>; aVenir: string[] }> = {
  calculatrice: {
    icone: Calculator,
    aVenir: [
      'Programmeur : HEX, DEC, OCT, BIN, bits cliquables, opérations logiques',
      'IP : masques, CIDR, réseau, broadcast, découpage en sous-réseaux',
      'Fonctions et suites : courbes, dérivée, variations, toile d’araignée'
    ]
  },
  'ecole-directe': {
    icone: School,
    aVenir: [
      'Notes et moyennes par matière, avec la moyenne de classe',
      'Emploi du temps de la semaine, cours annulés en évidence',
      'Identifiants chiffrés sur ce PC, jamais sur GitHub'
    ]
  },
  'claude-code': {
    icone: Sparkles,
    aVenir: [
      'Professeur particulier : il lit tes cours et t’explique',
      'Zone d’un PDF expliquée en un geste',
      'Lecture seule : il ne modifie rien sur ton PC'
    ]
  }
}

/** Fenêtre séparée d'un outil annexe : même thème, même barre de titre, même curseur. */
export function FenetreOutil({ id }: { id: OutilId }): React.JSX.Element {
  const [reglages] = useReglages()
  const mouvementReduit = useMouvementReduit()
  const compteurFps = useCompteurFps()
  const def = OUTILS[id]
  const contenu = CONTENU[id]

  return (
    <div className="fenetre">
      <BarreTitre sousTitre={def.titre} />
      <main className="contenu-outil">
        {(id === 'calculatrice' && <Calculatrice />) || (id === 'ecole-directe' && <EcoleDirecte />) || (id === 'claude-code' && <ClaudeCode />) || (
          <PageAttente icone={contenu.icone} titre={def.titre} jalon={def.jalon} description={def.description} aVenir={contenu.aVenir} />
        )}
      </main>
      <Curseur actif={curseurActif(reglages, mouvementReduit)} />
      {compteurFps && <CompteurFps />}
    </div>
  )
}
