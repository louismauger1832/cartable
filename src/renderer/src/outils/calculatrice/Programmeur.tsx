import { memo, useCallback, useEffect, useReducer, useRef, useState } from 'react'
import { motion } from 'motion/react'
import { Binary, Delete, Grid3x3, History, PanelRightClose, Trash2 } from 'lucide-react'
import { EclatCarte } from '../../components/EclatCarte'
import { BoutonCopier, RESSORT_INDICATEUR, Segmente, useCopie } from './communs'
import { ClavierBits } from './ClavierBits'
import { etatInitial, ligneExpression, parenthesesOuvertes, reduire, type Action } from './logique/etat'
import {
  BASES,
  BITS,
  formater,
  lireValeur,
  nonSigne,
  RADIX,
  TAILLES,
  texteJetons,
  type Base,
  type OpBinaire,
  type TailleMot
} from './logique/programmeur'

type Envoyer = (a: Action) => void

// ---------- Clavier ----------

interface Touche {
  /** Identifiant (aussi utilisé pour l'éclair visuel quand on tape au clavier physique). */
  id: string
  libelle: React.ReactNode
  action?: Action
  special?: 'copier'
  chiffre?: number
  genre?: 'chiffre' | 'op' | 'logique' | 'egal' | 'commande'
  large?: boolean
  titre?: string
}

const op = (o: OpBinaire, libelle: string, genre: Touche['genre'] = 'op', titre?: string): Touche => ({
  id: o,
  libelle,
  action: { type: 'operateur', op: o },
  genre,
  titre
})
const chiffre = (c: number): Touche => ({ id: c.toString(16).toUpperCase(), libelle: c.toString(16).toUpperCase(), chiffre: c, action: { type: 'chiffre', chiffre: c }, genre: 'chiffre' })

/** Grille 7 colonnes × 6 lignes : opérations logiques à gauche, puis la disposition du mode Programmeur de Windows. */
const GRILLE: Touche[][] = [
  [op('AND', 'AND', 'logique'), op('NAND', 'NAND', 'logique'), chiffre(10), op('<<', '<<', 'op', 'Décalage à gauche (<)'), op('>>', '>>', 'op', 'Décalage arithmétique à droite (>)'), { id: 'CE', libelle: 'CE', action: { type: 'effacerEntree' }, genre: 'commande', titre: 'Effacer l’entrée (Suppr)' }, { id: '⌫', libelle: <Delete size={18} strokeWidth={1.7} />, action: { type: 'retour' }, genre: 'commande', titre: 'Retour arrière' }],
  [op('OR', 'OR', 'logique'), op('NOR', 'NOR', 'logique'), chiffre(11), { id: '(', libelle: '(', action: { type: 'ouvrir' }, genre: 'op' }, { id: ')', libelle: ')', action: { type: 'fermer' }, genre: 'op' }, op('%', '%', 'op', 'Reste de la division entière'), op('/', '÷', 'op', 'Division entière')],
  [op('XOR', 'XOR', 'logique'), { id: 'NOT', libelle: 'NOT', action: { type: 'non' }, genre: 'logique', titre: 'NOT (~)' }, chiffre(12), chiffre(7), chiffre(8), chiffre(9), op('*', '×')],
  [op('ROL', 'ROL', 'logique', 'Rotation à gauche de n bits'), op('ROR', 'ROR', 'logique', 'Rotation à droite de n bits'), chiffre(13), chiffre(4), chiffre(5), chiffre(6), op('-', '−')],
  [{ id: 'effacer', libelle: 'C', action: { type: 'effacer' }, genre: 'commande', large: true, titre: 'Tout effacer (Échap)' }, chiffre(14), chiffre(1), chiffre(2), chiffre(3), op('+', '+')],
  [{ id: 'copier', libelle: 'Copier', special: 'copier', genre: 'commande', large: true, titre: 'Copier la valeur (Ctrl+C)' }, chiffre(15), { id: '±', libelle: '±', action: { type: 'oppose' }, genre: 'op', titre: 'Opposé (F9)' }, chiffre(0), { id: '.', libelle: '.', genre: 'chiffre', titre: 'Pas de virgule en mode Programmeur' }, { id: '=', libelle: '=', action: { type: 'egal' }, genre: 'egal' }]
]

interface ClavierProps {
  base: Base
  ouvertes: number
  envoyer: Envoyer
  copierValeur: () => void
}

/** Clavier principal. Mémoïsé : redessiné seulement quand la base ou le nombre de parenthèses change. */
const Clavier = memo(function Clavier({ base, ouvertes, envoyer, copierValeur }: ClavierProps): React.JSX.Element {
  return (
    <div className="clavier">
      {GRILLE.flat().map((t) => {
        const desactive = t.id === '.' || (t.chiffre !== undefined && t.chiffre >= RADIX[base])
        return (
          <button
            key={t.id}
            type="button"
            data-touche={t.id}
            className={`touche touche-${t.genre ?? 'op'}${t.large ? ' large' : ''}`}
            disabled={desactive}
            title={t.titre}
            onClick={() => (t.special === 'copier' ? copierValeur() : t.action && envoyer(t.action))}
          >
            <span className="touche-texte">{t.libelle}</span>
            {t.id === '(' && ouvertes > 0 && <span className="touche-compte">{ouvertes}</span>}
          </button>
        )
      })}
    </div>
  )
})

// ---------- Clavier physique ----------

const TOUCHES_OP: Record<string, OpBinaire> = {
  '+': '+',
  '-': '-',
  '*': '*',
  '/': '/',
  '%': '%',
  '&': 'AND',
  '|': 'OR',
  '^': 'XOR',
  '<': '<<',
  '>': '>>'
}
const TOUCHES_BASE: Record<string, Base> = { F5: 'HEX', F6: 'DEC', F7: 'OCT', F8: 'BIN' }
const TOUCHES_TAILLE: Record<string, TailleMot> = { F12: 'QWORD', F2: 'DWORD', F3: 'WORD', F4: 'BYTE' }

/** Traduit une touche du clavier physique en action (et en touche à faire briller). */
function depuisClavier(e: KeyboardEvent): { action: Action; touche?: string } | null {
  const k = e.key
  if (/^[0-9a-fA-F]$/.test(k)) {
    const c = parseInt(k, 16)
    return { action: { type: 'chiffre', chiffre: c }, touche: c.toString(16).toUpperCase() }
  }
  if (k in TOUCHES_OP) return { action: { type: 'operateur', op: TOUCHES_OP[k] }, touche: TOUCHES_OP[k] }
  switch (k) {
    case '~':
      return { action: { type: 'non' }, touche: 'NOT' }
    case '(':
      return { action: { type: 'ouvrir' }, touche: '(' }
    case ')':
      return { action: { type: 'fermer' }, touche: ')' }
    case 'Enter':
    case '=':
      return { action: { type: 'egal' }, touche: '=' }
    case 'Escape':
      return { action: { type: 'effacer' }, touche: 'effacer' }
    case 'Delete':
      return { action: { type: 'effacerEntree' }, touche: 'CE' }
    case 'Backspace':
      return { action: { type: 'retour' }, touche: '⌫' }
    case 'F9':
      return { action: { type: 'oppose' }, touche: '±' }
  }
  if (k in TOUCHES_BASE) return { action: { type: 'base', base: TOUCHES_BASE[k] } }
  if (k in TOUCHES_TAILLE) return { action: { type: 'taille', taille: TOUCHES_TAILLE[k] } }
  return null
}

// ---------- Écran ----------

const NOM_BASE: Record<Base, string> = { HEX: 'Hexadécimal', DEC: 'Décimal', OCT: 'Octal', BIN: 'Binaire' }

function classeTaille(longueur: number): string {
  if (longueur > 56) return ' enorme'
  if (longueur > 36) return ' tres-long'
  if (longueur > 24) return ' long'
  return ''
}

// ---------- Composant ----------

type Vue = 'clavier' | 'bits'

export function Programmeur({ actif }: { actif: boolean }): React.JSX.Element {
  const [etat, envoyer] = useReducer(reduire, undefined, etatInitial)
  const [vue, setVue] = useState<Vue>('clavier')
  const [historiqueOuvert, setHistoriqueOuvert] = useState(true)
  const [copieEcran, copierEcran] = useCopie()
  const zoneClavier = useRef<HTMLDivElement>(null)

  // Dernier état lu par les rappels stables (copie, clavier physique) sans les recréer à chaque touche.
  const dernierEtat = useRef(etat)
  useEffect(() => {
    dernierEtat.current = etat
  }, [etat])

  const copierValeur = useCallback(() => {
    const e = dernierEtat.current
    if (e.erreur === null) copierEcran(formater(e.courant.valeur, e.base, e.taille, false))
  }, [copierEcran])

  const basculerBit = useCallback((index: number) => envoyer({ type: 'bit', index }), [])

  useEffect(() => {
    if (!actif) return
    const briller = (id: string): void => {
      const el = zoneClavier.current?.querySelector<HTMLElement>(`[data-touche="${CSS.escape(id)}"]`)
      if (!el || (el as HTMLButtonElement).disabled) return
      el.classList.remove('appuyee')
      void el.offsetWidth // relance l'animation si la touche est répétée
      el.classList.add('appuyee')
    }
    const surTouche = (e: KeyboardEvent): void => {
      const cible = e.target as HTMLElement | null
      if (cible?.closest('input, textarea, [contenteditable="true"]')) return
      if (e.ctrlKey || e.metaKey) {
        if (e.key === 'c' || e.key === 'C') {
          if (window.getSelection()?.toString()) return
          e.preventDefault()
          copierValeur()
          briller('copier')
        } else if (e.key === 'v' || e.key === 'V') {
          e.preventDefault()
          void navigator.clipboard.readText().then((texte) => {
            const s = dernierEtat.current
            const v = lireValeur(texte.trim(), s.base, s.taille)
            if (v !== null) envoyer({ type: 'saisir', valeur: v })
          })
        }
        return
      }
      if (e.altKey) return
      const r = depuisClavier(e)
      if (!r) return
      e.preventDefault()
      envoyer(r.action)
      if (r.touche) briller(r.touche)
    }
    window.addEventListener('keydown', surTouche)
    return () => window.removeEventListener('keydown', surTouche)
  }, [actif, copierValeur])

  const { base, taille } = etat
  const bits = BITS[taille]
  const texteValeur = etat.erreur ?? formater(etat.courant.valeur, base, taille)
  const expression = etat.erreur ? '' : ligneExpression(etat)
  const ouvertes = parenthesesOuvertes(etat.jetons)

  return (
    <div className={`prog${historiqueOuvert ? ' avec-historique' : ''}`}>
      <div className="prog-principal">
        <section className="carte prog-ecran">
          <EclatCarte />
          <div className="prog-expression" title={expression}>
            {expression || ' '}
          </div>
          <button
            type="button"
            className={`prog-valeur${classeTaille(texteValeur.length)}${etat.erreur ? ' erreur' : ''}${copieEcran ? ' copie' : ''}`}
            title={etat.erreur ? undefined : 'Cliquer pour copier'}
            onClick={copierValeur}
          >
            {texteValeur}
            <span className="prog-valeur-copie" aria-hidden>
              Copié
            </span>
          </button>
          <div className="prog-bases" role="radiogroup" aria-label="Base de saisie">
            {BASES.map((b) => {
              const texte = formater(etat.courant.valeur, b, taille)
              return (
                <div
                  key={b}
                  role="radio"
                  aria-checked={b === base}
                  tabIndex={0}
                  className={`prog-base${b === base ? ' actif' : ''}`}
                  title={`${NOM_BASE[b]} : cliquer pour saisir dans cette base`}
                  onClick={() => envoyer({ type: 'base', base: b })}
                  onKeyDown={(e) => {
                    if (e.key === ' ') {
                      e.preventDefault()
                      envoyer({ type: 'base', base: b })
                    }
                  }}
                >
                  {b === base && <motion.span layoutId="calc-base-active" className="prog-base-indicateur" transition={RESSORT_INDICATEUR} />}
                  <span className="prog-base-nom">{b}</span>
                  <span className="prog-base-valeur">{etat.erreur ? '' : texte}</span>
                  {!etat.erreur && <BoutonCopier texte={formater(etat.courant.valeur, b, taille, false)} titre={`Copier en ${NOM_BASE[b].toLowerCase()}`} />}
                </div>
              )
            })}
          </div>
        </section>

        <div className="prog-barre">
          <Segmente
            groupe="taille"
            valeur={taille}
            surChoix={(t) => envoyer({ type: 'taille', taille: t })}
            options={TAILLES.map((t) => ({ id: t, libelle: t, titre: `${BITS[t]} bits signés` }))}
          />
          <Segmente
            groupe="vue"
            valeur={vue}
            surChoix={setVue}
            options={[
              { id: 'clavier', libelle: <Grid3x3 size={15} strokeWidth={1.8} />, titre: 'Clavier complet' },
              { id: 'bits', libelle: <Binary size={15} strokeWidth={1.8} />, titre: 'Clavier de bits' }
            ]}
          />
          <span className="prog-barre-espace" />
          <button
            type="button"
            className={`calc-bouton-icone${historiqueOuvert ? ' actif' : ''}`}
            title={historiqueOuvert ? 'Masquer l’historique' : 'Afficher l’historique'}
            aria-pressed={historiqueOuvert}
            onClick={() => setHistoriqueOuvert((o) => !o)}
          >
            {historiqueOuvert ? <PanelRightClose size={17} strokeWidth={1.7} /> : <History size={17} strokeWidth={1.7} />}
          </button>
        </div>

        <section className="carte prog-clavier" ref={zoneClavier}>
          <EclatCarte />
          {vue === 'clavier' ? (
            <Clavier base={base} ouvertes={ouvertes} envoyer={envoyer} copierValeur={copierValeur} />
          ) : (
            <ClavierBits motif={nonSigne(etat.courant.valeur, taille)} bits={bits} surBascule={basculerBit} />
          )}
        </section>
      </div>

      {historiqueOuvert && (
        <motion.aside
          className="carte prog-historique"
          initial={{ opacity: 0, x: 12 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
        >
          <EclatCarte />
          <div className="prog-historique-entete">
            <History size={15} strokeWidth={1.8} />
            <span>Historique</span>
            <span className="prog-barre-espace" />
            {etat.historique.length > 0 && (
              <button type="button" className="calc-bouton-icone petit" title="Vider l’historique" onClick={() => envoyer({ type: 'viderHistorique' })}>
                <Trash2 size={14} strokeWidth={1.8} />
              </button>
            )}
          </div>
          {etat.historique.length === 0 ? (
            <p className="prog-historique-vide">Pas encore de calcul. Tes résultats s’afficheront ici ; clique sur l’un d’eux pour le reprendre.</p>
          ) : (
            <ul className="prog-historique-liste">
              {etat.historique.map((h) => (
                <li key={h.id} className="prog-historique-entree">
                  <button type="button" className="prog-historique-rappel" title="Reprendre ce résultat" onClick={() => envoyer({ type: 'rappel', id: h.id })}>
                    <span className="prog-historique-expr">
                      {texteJetons(h.jetons, base, h.taille, true)} =
                    </span>
                    <span className="prog-historique-res">{formater(h.resultat, base, h.taille)}</span>
                    {h.taille !== taille && <span className="prog-historique-taille">{h.taille}</span>}
                  </button>
                  <BoutonCopier texte={formater(h.resultat, base, h.taille, false)} titre="Copier le résultat" />
                </li>
              ))}
            </ul>
          )}
        </motion.aside>
      )}
    </div>
  )
}
