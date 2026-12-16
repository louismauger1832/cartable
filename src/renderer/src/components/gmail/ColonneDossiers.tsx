import { useCallback, useEffect, useState } from 'react'
import { ChevronRight, Folder, FolderOpen, Inbox } from 'lucide-react'
import { BOITE_RECEPTION, type ArbreGmail, type Dossier } from '../../../../shared/gmail'
import { cheminsParents, empreinteChemin, teinteDe, trouverDossier } from './format'

/** Seulement des empreintes : le stockage des pages n'est pas chiffré, les noms des professeurs n'y vont pas. */
const CLE_DEPLIES = 'cartable.gmail.deplies'

export function oublierDeplies(): void {
  try {
    localStorage.removeItem(CLE_DEPLIES)
  } catch {
    // Stockage indisponible : rien n'y était gardé.
  }
}

function lireDeplies(): Set<string> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(CLE_DEPLIES) ?? '[]')
    return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && /^[0-9a-f]{16}$/.test(x)) : [])
  } catch {
    return new Set()
  }
}

function Compteur({ dossier, deplie }: { dossier: Dossier; deplie: boolean }): React.JSX.Element | null {
  if (dossier.nonLus > 0) return <span className="gm-compteur">{dossier.nonLus}</span>
  // Replié : les non-lus des sous-dossiers restent visibles, en plus discret.
  if (!deplie && dossier.nonLusTotal > 0) return <span className="gm-compteur discret">{dossier.nonLusTotal}</span>
  return null
}

function Noeud({
  dossier,
  teinte,
  niveau,
  choisi,
  deplies,
  basculer,
  surChoix
}: {
  dossier: Dossier
  /** Couleur du professeur (dossier de premier niveau), reprise par ses sous-dossiers. */
  teinte: string
  niveau: number
  choisi: string
  deplies: Set<string>
  basculer: (chemin: string) => void
  surChoix: (id: string) => void
}): React.JSX.Element {
  const aEnfants = dossier.enfants.length > 0
  const deplie = deplies.has(empreinteChemin(dossier.chemin))
  const actif = dossier.id !== null && dossier.id === choisi
  const Icone = deplie && aEnfants ? FolderOpen : Folder
  return (
    <li>
      <div className={`gm-dossier${actif ? ' actif' : ''}`} style={{ paddingLeft: 4 + niveau * 14, ['--teinte' as string]: teinte }}>
        {aEnfants ? (
          <button type="button" className={`gm-chevron${deplie ? ' deplie' : ''}`} onClick={() => basculer(dossier.chemin)} aria-label={deplie ? 'Replier' : 'Déplier'} aria-expanded={deplie}>
            <ChevronRight size={14} />
          </button>
        ) : (
          <span className="gm-chevron-vide" />
        )}
        <button
          type="button"
          className={`gm-dossier-bouton${dossier.nonLus > 0 ? ' non-lu' : ''}`}
          onClick={() => (dossier.id ? surChoix(dossier.id) : basculer(dossier.chemin))}
          title={dossier.chemin}
        >
          {niveau === 0 ? (
            <span className="pastille petite gm-dossier-pastille" aria-hidden>
              <Icone size={14} strokeWidth={2} />
            </span>
          ) : (
            <Icone size={15} className="gm-dossier-icone" />
          )}
          <span className="gm-dossier-nom">{dossier.nom}</span>
          <Compteur dossier={dossier} deplie={deplie} />
        </button>
      </div>
      {aEnfants && deplie && (
        <ul className="gm-sous-dossiers">
          {dossier.enfants.map((e) => (
            <Noeud key={e.chemin} dossier={e} teinte={teinte} niveau={niveau + 1} choisi={choisi} deplies={deplies} basculer={basculer} surChoix={surChoix} />
          ))}
        </ul>
      )}
    </li>
  )
}

/** Colonne de gauche : Boîte de réception, puis les libellés de Louis (un par professeur) et leurs sous-libellés. */
export function ColonneDossiers({ arbre, choisi, surChoix }: { arbre: ArbreGmail | null; choisi: string; surChoix: (id: string) => void }): React.JSX.Element {
  const [deplies, setDeplies] = useState<Set<string>>(lireDeplies)

  const ecrire = (s: Set<string>): Set<string> => {
    try {
      localStorage.setItem(CLE_DEPLIES, JSON.stringify([...s]))
    } catch {
      // Stockage indisponible : l'état déplié n'est simplement pas gardé.
    }
    return s
  }

  const basculer = useCallback((chemin: string) => {
    const cle = empreinteChemin(chemin)
    setDeplies((avant) => {
      const s = new Set(avant)
      if (s.has(cle)) s.delete(cle)
      else s.add(cle)
      return ecrire(s)
    })
  }, [])

  // Le dossier choisi reste visible : ses parents sont dépliés.
  useEffect(() => {
    const d = arbre ? trouverDossier(arbre.libelles, choisi) : null
    if (!d) return
    const parents = cheminsParents(d.chemin).map(empreinteChemin)
    setDeplies((avant) => (parents.every((p) => avant.has(p)) ? avant : ecrire(new Set([...avant, ...parents]))))
  }, [arbre, choisi])

  const boiteActive = choisi === BOITE_RECEPTION
  const boiteNonLus = arbre?.boiteNonLus ?? 0
  return (
    <nav className="gm-defilement gm-dossiers" aria-label="Dossiers Gmail">
      <div className={`gm-dossier boite${boiteActive ? ' actif' : ''}`}>
        <button type="button" className={`gm-dossier-bouton${boiteNonLus > 0 ? ' non-lu' : ''}`} onClick={() => surChoix(BOITE_RECEPTION)}>
          <span className="pastille petite gm-dossier-pastille" aria-hidden>
            <Inbox size={15} strokeWidth={2} />
          </span>
          <span className="gm-dossier-nom">Boîte de réception</span>
          {boiteNonLus > 0 && <span className="gm-compteur">{boiteNonLus}</span>}
        </button>
      </div>
      <p className="gm-section">Dossiers</p>
      {arbre && arbre.libelles.length === 0 && <p className="gm-section-vide">Aucun libellé dans ton Gmail.</p>}
      <ul className="gm-arbre">
        {arbre?.libelles.map((d) => (
          <Noeud key={d.chemin} dossier={d} teinte={teinteDe(d.nom)} niveau={0} choisi={choisi} deplies={deplies} basculer={basculer} surChoix={surChoix} />
        ))}
      </ul>
    </nav>
  )
}
