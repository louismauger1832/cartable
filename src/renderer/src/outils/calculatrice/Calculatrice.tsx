import { useState } from 'react'
import { Binary, ChartSpline, ListOrdered, Network } from 'lucide-react'
import { Segmente } from './communs'
import { Programmeur } from './Programmeur'
import { IP } from './IP'
import { Fonctions } from './fonctions/Fonctions'
import { Suites } from './suites/Suites'
import './calculatrice.css'

type Onglet = 'programmeur' | 'ip' | 'fonctions' | 'suites'

const ONGLETS = [
  { id: 'programmeur', libelle: <><Binary size={15} strokeWidth={1.8} /> Programmeur</> },
  { id: 'ip', libelle: <><Network size={15} strokeWidth={1.8} /> IP</> },
  { id: 'fonctions', libelle: <><ChartSpline size={15} strokeWidth={1.8} /> Fonctions</> },
  { id: 'suites', libelle: <><ListOrdered size={15} strokeWidth={1.8} /> Suites</> }
] as const

/**
 * Contenu de la fenêtre Calculatrice (J4 : Programmeur et IP ; J5a : Fonctions ; J5b : Suites).
 * Les deux vues restent montées (masquées par `hidden`) pour garder leur état quand on change d'onglet.
 */
export function Calculatrice(): React.JSX.Element {
  const [onglet, setOnglet] = useState<Onglet>('programmeur')
  return (
    <div className="calc">
      <div className="calc-onglets">
        <Segmente groupe="onglet" className="calc-seg-onglets" valeur={onglet} surChoix={setOnglet} options={ONGLETS} />
      </div>
      <div className="calc-vue" hidden={onglet !== 'programmeur'}>
        <Programmeur actif={onglet === 'programmeur'} />
      </div>
      <div className="calc-vue" hidden={onglet !== 'ip'}>
        <IP />
      </div>
      <div className="calc-vue" hidden={onglet !== 'fonctions'}>
        <Fonctions />
      </div>
      <div className="calc-vue" hidden={onglet !== 'suites'}>
        <Suites />
      </div>
    </div>
  )
}
