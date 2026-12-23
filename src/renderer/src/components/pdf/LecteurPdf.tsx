import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ChevronDown,
  ChevronUp,
  Columns2,
  Eraser,
  ExternalLink,
  FileWarning,
  Highlighter,
  LoaderCircle,
  Maximize,
  Minimize,
  MoveHorizontal,
  PanelLeft,
  RectangleVertical,
  Search,
  Sparkles,
  SquareDashedMousePointer,
  X,
  ZoomIn,
  ZoomOut
} from 'lucide-react'
import type { PdfOuvert, Surlignage, VueGoogle } from '../../../../shared/google'
import type { ModeLecteur } from './disposition'
import { changerMode, changerPleinEcran, fermerPdf } from './magasin'
import { MoteurPdf, type MemoireLecteur } from './moteur'
import { Miniatures } from './Miniatures'
import { SelecteurZone } from './selectionZone'
import { chargerDocument } from './pdfjs'
import { ACTIONS_DOCUMENT, MODES_CLAUDE, type ActionDocument, type ModeClaude } from '../../../../shared/claude'
import type { Rect } from './captureZone'
import { VisualiseurIA } from './VisualiseurIA'
import type { ZoneExpliquee } from '../../../../shared/claude'
import { capturerZone } from './capture'
import { CodeErreur } from '../CodeErreur'

/** Position et zoom de chaque PDF ouvert, retrouvés quand le lecteur revient (changement de page, plein écran). */
const memoires = new Map<string, MemoireLecteur>()
const CLE_MINIATURES = 'cartable.pdf.miniatures'
/** Contenu affiché à côté du lecteur en côte à côte (page de Cartable). */
const NOMS: Record<VueGoogle, string> = { classroom: 'Cours', gmail: 'Gmail', drive: 'Drive' }

interface Props {
  vue: VueGoogle
  pdf: PdfOuvert
  mode: ModeLecteur
  /** Le côte à côte demandé ne tient pas dans la largeur actuelle. */
  replie: boolean
  pleinEcran: boolean
}

function BoutonOutil(props: {
  titre: string
  onClick: () => void
  actif?: boolean
  disabled?: boolean
  className?: string
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <button
      className={`pdf-bouton${props.actif ? ' actif' : ''}${props.className ? ` ${props.className}` : ''}`}
      title={props.titre}
      aria-label={props.titre}
      aria-pressed={props.actif}
      disabled={props.disabled}
      onClick={props.onClick}
    >
      {props.children}
    </button>
  )
}

/** Lecteur PDF maison (chargé à la demande : pdf.js n'est pas lu au démarrage de Cartable). */
export default function LecteurPdf({ vue, pdf, mode, replie, pleinEcran }: Props): React.JSX.Element {
  const conteneur = useRef<HTMLDivElement>(null)
  const feuille = useRef<HTMLDivElement>(null)
  const champPage = useRef<HTMLInputElement>(null)
  const etiquetteZoom = useRef<HTMLSpanElement>(null)
  const champRecherche = useRef<HTMLInputElement>(null)
  const ecouteursPage = useRef(new Set<(i: number) => void>())
  const pageActuelle = useRef(0)
  const minuterieRecherche = useRef<number | undefined>(undefined)
  const calqueCapture = useRef<HTMLDivElement>(null)
  const minuterieMessage = useRef<number | undefined>(undefined)

  const [moteur, setMoteur] = useState<MoteurPdf | null>(null)
  const [nbPages, setNbPages] = useState(0)
  const [erreur, setErreur] = useState<string | null>(null)
  const [miniatures, setMiniatures] = useState(() => {
    try {
      return localStorage.getItem(CLE_MINIATURES) === '1'
    } catch {
      return false
    }
  })
  const [recherche, setRecherche] = useState(false)
  const [resultats, setResultats] = useState({ total: 0, actif: -1, enCours: false, requete: '' })
  const [selection, setSelection] = useState({ surligner: false, retirer: false })
  /** Capture de zone (P1) : outil actif (tracé), rendu en cours, message bref après un échec. */
  const [capture, setCapture] = useState<'inactive' | 'trace' | 'choix' | 'rendu'>('inactive')
  /** Zone tracée pour Claude, en attente du choix du mode (menu affiché près du relâchement de la souris). */
  const zoneAttente = useRef<{ page: number; zone: Rect; x: number; y: number } | null>(null)
  const dernierPointeur = useRef({ x: 0, y: 0 })
  const [menuClaude, setMenuClaude] = useState(false)
  /** Onglet du haut : le document, ou le Visualiseur IA (zones dont Claude a parlé). */
  const [ongletIA, setOngletIA] = useState(false)
  const [zonesIA, setZonesIA] = useState<ZoneExpliquee[] | null>(null)
  const [messageCapture, setMessageCapture] = useState<string | null>(null)
  /** Où part la zone tracée : sa fenêtre flottante, ou Claude qui l'explique (J7). */
  const [cible, setCible] = useState<'fenetre' | 'claude'>('fenetre')

  // Chargement du document et du moteur ; à la fermeture, la position est retenue et les surlignages écrits.
  useEffect(() => {
    let annule = false
    let m: MoteurPdf | null = null
    let aEcrire: Surlignage[] | null = null
    let minuterie: number | undefined
    const ecrire = (): void => {
      window.clearTimeout(minuterie)
      if (aEcrire) void window.cartable.google.ecrireSurlignages(pdf.cle, aEcrire)
      aEcrire = null
    }
    setErreur(null)
    Promise.all([chargerDocument(pdf.id), window.cartable.google.lireSurlignages(pdf.cle)])
      .then(async ([doc, surlignages]) => {
        if (annule || !conteneur.current || !feuille.current) return
        m = new MoteurPdf(doc, conteneur.current, feuille.current, {
          surPage: (i) => {
            pageActuelle.current = i
            const champ = champPage.current
            if (champ && document.activeElement !== champ) champ.value = String(i + 1)
            for (const e of ecouteursPage.current) e(i)
          },
          surZoom: (z) => {
            if (etiquetteZoom.current) etiquetteZoom.current.textContent = `${Math.round(z * 100)} %`
          },
          surResultats: (total, actif, enCours) => setResultats((r) => ({ ...r, total, actif, enCours })),
          surSelection: (surligner, retirer) => setSelection({ surligner, retirer }),
          surSurlignages: (liste) => {
            aEcrire = liste
            window.clearTimeout(minuterie)
            minuterie = window.setTimeout(ecrire, 400)
          }
        })
        setNbPages(doc.numPages)
        setMoteur(m)
        await m.demarrer(memoires.get(pdf.id) ?? null, surlignages)
        if (!annule) conteneur.current?.focus({ preventScroll: true })
      })
      .catch((e: unknown) => {
        if (!annule) setErreur(e instanceof Error && /password/i.test(e.message) ? 'Ce PDF est protégé par un mot de passe.' : 'Ce PDF est illisible.')
      })
    return () => {
      annule = true
      window.clearTimeout(minuterieRecherche.current) // aucune recherche lancée sur un moteur détruit
      ecrire()
      if (m) {
        memoires.set(pdf.id, m.memoire())
        m.detruire()
      }
      setMoteur(null)
      setSelection({ surligner: false, retirer: false })
      setResultats({ total: 0, actif: -1, enCours: false, requete: '' })
      setCapture('inactive')
    }
  }, [pdf.id, pdf.cle])

  // Outil « Capturer une zone » : le tracé est géré hors de React (aucun rendu pendant le mouvement de la souris).
  useEffect(() => {
    if (capture !== 'trace' || !moteur || !conteneur.current || !feuille.current || !calqueCapture.current) return
    const selecteur = new SelecteurZone({
      conteneur: conteneur.current,
      feuille: feuille.current,
      calque: calqueCapture.current,
      moteur,
      surAnnuler: () => setCapture('inactive'),
      surZone: (page, zone) => {
        if (cible === 'claude') {
          zoneAttente.current = { page, zone, ...dernierPointeur.current }
          setCapture('choix')
          return
        }
        setCapture('rendu')
        const c = conteneur.current
        const r = c?.getBoundingClientRect()
        capturerZone({
          moteur,
          page,
          zone,
          nomPdf: pdf.nom,
          google: !pdf.cle.startsWith('nextcloud:'),
          lecteur: r ? { x: r.left, y: r.top, width: r.width, height: r.height } : { x: 0, y: 0, width: 0, height: 0 },
          vers: cible
        })
          .then((message) => {
            if (message) montrerMessageCapture(message)
          })
          .finally(() => {
            setCapture('inactive')
            conteneur.current?.focus({ preventScroll: true })
          })
      }
    })
    // Position du relâchement (phase de capture : avant le sélecteur) pour placer le menu des modes.
    const noter = (e: PointerEvent): void => {
      dernierPointeur.current = { x: e.clientX, y: e.clientY }
    }
    window.addEventListener('pointerup', noter, true)
    selecteur.demarrer()
    return () => {
      window.removeEventListener('pointerup', noter, true)
      selecteur.arreter()
    }
  }, [capture, moteur, pdf.nom, pdf.cle, cible])

  useEffect(() => () => window.clearTimeout(minuterieMessage.current), [])

  // Zones du Visualiseur IA : lues à l'ouverture du PDF et à chaque fin de réponse de Claude (aucun minuteur).
  useEffect(() => {
    let annule = false
    const lire = (): void => {
      void window.cartable.claude.zones(pdf.cle).then((z) => {
        if (!annule) setZonesIA(z ?? [])
      })
    }
    setZonesIA(null)
    setOngletIA(false)
    lire()
    const fin = window.cartable.claude.surEvenement((e) => {
      if (e.type === 'fin' || e.type === 'debut' || e.type === 'synchro') lire()
    })
    return () => {
      annule = true
      fin()
    }
  }, [pdf.cle])

  const montrerMessageCapture = (message: string): void => {
    setMessageCapture(message)
    window.clearTimeout(minuterieMessage.current)
    minuterieMessage.current = window.setTimeout(() => setMessageCapture(null), 5000)
  }

  /** Mode choisi après le tracé : la zone part vers Claude. */
  const choisirMode = (mode: ModeClaude): void => {
    const z = zoneAttente.current
    zoneAttente.current = null
    if (!z || !moteur) return setCapture('inactive')
    setCapture('rendu')
    const r = conteneur.current?.getBoundingClientRect()
    capturerZone({
      moteur,
      page: z.page,
      zone: z.zone,
      nomPdf: pdf.nom,
      google: !pdf.cle.startsWith('nextcloud:'),
      lecteur: r ? { x: r.left, y: r.top, width: r.width, height: r.height } : { x: 0, y: 0, width: 0, height: 0 },
      vers: 'claude',
      mode,
      cle: pdf.cle
    })
      .then((message) => {
        if (message) montrerMessageCapture(message)
      })
      .finally(() => {
        setCapture('inactive')
        conteneur.current?.focus({ preventScroll: true })
      })
  }

  /** PDF entier vers Claude : fiche, quiz ou plan de révision. */
  const analyserPdf = async (action: ActionDocument): Promise<void> => {
    setMenuClaude(false)
    try {
      const doc = await chargerDocument(pdf.id)
      const octets = await doc.getData()
      const r = await window.cartable.claude.analyserPdf(octets, { document: pdf.nom }, action)
      if (!r.ok) montrerMessageCapture(r.erreur.titre)
    } catch {
      montrerMessageCapture('Envoi à Claude impossible : réessaie.')
    }
  }

  const basculerCapture = (vers: 'fenetre' | 'claude' = 'fenetre'): void => {
    // Même outil déjà actif : on l'annule ; l'autre : on change seulement de destination.
    if (capture === 'trace' && cible === vers) setCapture('inactive')
    else if (capture !== 'rendu') {
      setCible(vers)
      setCapture('trace')
    }
    conteneur.current?.focus({ preventScroll: true })
  }

  const abonnerPage = useCallback((rappel: (i: number) => void) => {
    ecouteursPage.current.add(rappel)
    rappel(pageActuelle.current)
    return () => {
      ecouteursPage.current.delete(rappel)
    }
  }, [])

  const basculerMiniatures = (): void => {
    setMiniatures((v) => {
      try {
        localStorage.setItem(CLE_MINIATURES, v ? '0' : '1')
      } catch {
        /* ignoré */
      }
      return !v
    })
  }

  const ouvrirRecherche = (): void => {
    setRecherche(true)
    requestAnimationFrame(() => {
      champRecherche.current?.focus()
      champRecherche.current?.select()
    })
  }

  const fermerRecherche = (): void => {
    setRecherche(false)
    window.clearTimeout(minuterieRecherche.current)
    setResultats((r) => ({ ...r, requete: '' }))
    void moteur?.chercher('')
    conteneur.current?.focus({ preventScroll: true })
  }

  const surSaisieRecherche = (texte: string): void => {
    setResultats((r) => ({ ...r, requete: texte }))
    window.clearTimeout(minuterieRecherche.current)
    minuterieRecherche.current = window.setTimeout(() => void moteur?.chercher(texte), 250)
  }

  const allerPageSaisie = (): void => {
    const n = parseInt(champPage.current?.value ?? '', 10)
    if (moteur && Number.isFinite(n)) moteur.allerPage(Math.min(Math.max(1, n), moteur.nbPages) - 1)
    if (champPage.current) champPage.current.value = String(pageActuelle.current + 1)
  }

  const surTouche = (e: React.KeyboardEvent): void => {
    if (!moteur) return
    const dansChamp = e.target instanceof HTMLInputElement
    const ctrl = e.ctrlKey || e.metaKey
    if (ctrl && e.shiftKey && e.key.toLowerCase() === 's') {
      e.preventDefault()
      basculerCapture()
    } else if (ctrl && e.shiftKey && e.key.toLowerCase() === 'e') {
      e.preventDefault()
      basculerCapture('claude')
    } else if ((capture === 'trace' || capture === 'choix') && e.key === 'Escape') {
      e.preventDefault()
      zoneAttente.current = null
      setCapture('inactive')
    } else if (ctrl && e.key.toLowerCase() === 'f') {
      e.preventDefault()
      ouvrirRecherche()
    } else if (ctrl && (e.key === '+' || e.key === '=')) {
      e.preventDefault()
      moteur.zoomPlus()
    } else if (ctrl && e.key === '-') {
      e.preventDefault()
      moteur.zoomMoins()
    } else if (ctrl && e.key === '0') {
      e.preventDefault()
      moteur.ajuster('largeur')
    } else if (e.key === 'F3' || (ctrl && e.key.toLowerCase() === 'g')) {
      e.preventDefault()
      moteur.resultatSuivant(e.shiftKey ? -1 : 1)
    } else if (e.key === 'F11') {
      e.preventDefault()
      changerPleinEcran(vue, !pleinEcran)
    } else if (e.key === 'Escape') {
      if (pleinEcran) changerPleinEcran(vue, false)
      else if (recherche) fermerRecherche()
    } else if (!dansChamp && !ctrl && !e.altKey && e.key.toLowerCase() === 'h' && selection.surligner) {
      e.preventDefault()
      moteur.surligner()
    }
  }

  const coteACote = mode === 'cote-a-cote' && !replie
  const pret = moteur !== null

  return (
    <div className="pdf-lecteur" onKeyDown={surTouche}>
      <div className="pdf-onglets" role="tablist" aria-label="Vue du PDF">
        <button type="button" role="tab" aria-selected={!ongletIA} className={!ongletIA ? 'actif' : ''} onClick={() => setOngletIA(false)}>
          Document
        </button>
        <button type="button" role="tab" aria-selected={ongletIA} className={ongletIA ? 'actif' : ''} onClick={() => setOngletIA(true)}>
          <Sparkles size={13} strokeWidth={1.8} /> Visualiseur IA{zonesIA && zonesIA.length > 0 ? ` (${zonesIA.length})` : ''}
        </button>
      </div>
      <div className="pdf-outils" role="toolbar" aria-label="Lecteur PDF">
        <BoutonOutil titre={miniatures ? 'Masquer les miniatures' : 'Miniatures'} actif={miniatures} onClick={basculerMiniatures} disabled={!pret}>
          <PanelLeft size={16} strokeWidth={1.7} />
        </BoutonOutil>
        <span className="pdf-nom" title={pdf.nom}>
          {pdf.nom}
        </span>
        <span className="pdf-pages">
          <input
            ref={champPage}
            className="pdf-champ-page"
            defaultValue="1"
            inputMode="numeric"
            aria-label="Page"
            disabled={!pret}
            onFocus={(e) => e.currentTarget.select()}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                allerPageSaisie()
                conteneur.current?.focus({ preventScroll: true })
              }
            }}
            onBlur={allerPageSaisie}
          />
          <span className="pdf-pages-total">/ {nbPages || '…'}</span>
        </span>
        <span className="pdf-groupe">
          <BoutonOutil titre="Zoom arrière (Ctrl −)" onClick={() => moteur?.zoomMoins()} disabled={!pret}>
            <ZoomOut size={16} strokeWidth={1.7} />
          </BoutonOutil>
          <button className="pdf-zoom" title="Taille réelle (100 %)" onClick={() => moteur?.zoomReel()} disabled={!pret}>
            <span ref={etiquetteZoom}>100 %</span>
          </button>
          <BoutonOutil titre="Zoom avant (Ctrl +)" onClick={() => moteur?.zoomPlus()} disabled={!pret}>
            <ZoomIn size={16} strokeWidth={1.7} />
          </BoutonOutil>
          <BoutonOutil titre="Ajuster à la largeur (Ctrl 0)" onClick={() => moteur?.ajuster('largeur')} disabled={!pret} className="facultatif">
            <MoveHorizontal size={16} strokeWidth={1.7} />
          </BoutonOutil>
          <BoutonOutil titre="Page entière" onClick={() => moteur?.ajuster('page')} disabled={!pret} className="facultatif">
            <RectangleVertical size={16} strokeWidth={1.7} />
          </BoutonOutil>
        </span>
        <span className="pdf-espace" />
        <BoutonOutil
          titre={capture === 'trace' && cible === 'fenetre' ? 'Annuler la capture (Échap)' : 'Capturer une zone (Ctrl Maj S)'}
          actif={capture !== 'inactive' && cible === 'fenetre'}
          onClick={() => basculerCapture('fenetre')}
          disabled={!pret || capture === 'rendu'}
        >
          <SquareDashedMousePointer size={16} strokeWidth={1.7} />
        </BoutonOutil>
        <span className="pdf-claude">
          <BoutonOutil
            titre={capture === 'trace' && cible === 'claude' ? 'Annuler (Échap)' : 'Claude : zone, fiche, quiz, plan de révision'}
            actif={menuClaude || (capture !== 'inactive' && cible === 'claude')}
            onClick={() => (capture === 'trace' && cible === 'claude' ? setCapture('inactive') : setMenuClaude((v) => !v))}
            disabled={!pret || capture === 'rendu'}
          >
            <Sparkles size={16} strokeWidth={1.7} />
          </BoutonOutil>
          {menuClaude && (
            <>
              <div className="pdf-menu-fond" onClick={() => setMenuClaude(false)} />
              <div className="pdf-menu" role="menu">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuClaude(false)
                    basculerCapture('claude')
                  }}
                >
                  Expliquer une zone… <kbd>Ctrl Maj E</kbd>
                </button>
                <div className="pdf-menu-titre">Tout le PDF</div>
                {ACTIONS_DOCUMENT.map((a) => (
                  <button key={a.id} type="button" role="menuitem" onClick={() => void analyserPdf(a.id)}>
                    {a.libelle}
                  </button>
                ))}
              </div>
            </>
          )}
        </span>
        <BoutonOutil titre="Rechercher (Ctrl F)" actif={recherche} onClick={() => (recherche ? fermerRecherche() : ouvrirRecherche())} disabled={!pret}>
          <Search size={16} strokeWidth={1.7} />
        </BoutonOutil>
        <BoutonOutil
          titre={coteACote ? 'Lecteur seul' : replie ? 'Côte à côte (fenêtre trop étroite)' : `Côte à côte avec ${NOMS[vue]}`}
          actif={coteACote}
          disabled={pleinEcran || (mode === 'plein' ? false : replie)}
          onClick={() => changerMode(vue, mode === 'cote-a-cote' ? 'plein' : 'cote-a-cote')}
        >
          <Columns2 size={16} strokeWidth={1.7} />
        </BoutonOutil>
        <BoutonOutil titre={pleinEcran ? 'Quitter le plein écran (Échap)' : 'Plein écran (F11)'} actif={pleinEcran} onClick={() => changerPleinEcran(vue, !pleinEcran)}>
          {pleinEcran ? <Minimize size={16} strokeWidth={1.7} /> : <Maximize size={16} strokeWidth={1.7} />}
        </BoutonOutil>
        {pdf.source && (
          <BoutonOutil titre="Ouvrir dans le navigateur" onClick={() => window.cartable.google.ouvrirSourcePdf(pdf.id)} className="facultatif">
            <ExternalLink size={16} strokeWidth={1.7} />
          </BoutonOutil>
        )}
        <BoutonOutil titre="Fermer le PDF" onClick={() => fermerPdf(vue)}>
          <X size={17} strokeWidth={1.7} />
        </BoutonOutil>
      </div>

      {recherche && (
        <div className="pdf-recherche">
          <Search size={15} strokeWidth={1.7} className="pdf-recherche-icone" />
          <input
            ref={champRecherche}
            className="pdf-recherche-champ"
            placeholder="Rechercher dans le PDF"
            value={resultats.requete}
            onChange={(e) => surSaisieRecherche(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                moteur?.resultatSuivant(e.shiftKey ? -1 : 1)
              }
            }}
          />
          <span className="pdf-recherche-compte" aria-live="polite">
            {resultats.enCours ? 'Recherche…' : resultats.requete.trim() ? (resultats.total ? `${resultats.actif + 1} / ${resultats.total}` : 'Aucun résultat') : ''}
          </span>
          <BoutonOutil titre="Précédent (Maj Entrée)" onClick={() => moteur?.resultatSuivant(-1)} disabled={!resultats.total}>
            <ChevronUp size={16} strokeWidth={1.7} />
          </BoutonOutil>
          <BoutonOutil titre="Suivant (Entrée)" onClick={() => moteur?.resultatSuivant(1)} disabled={!resultats.total}>
            <ChevronDown size={16} strokeWidth={1.7} />
          </BoutonOutil>
          <BoutonOutil titre="Fermer la recherche (Échap)" onClick={fermerRecherche}>
            <X size={15} strokeWidth={1.7} />
          </BoutonOutil>
        </div>
      )}

      <div className="pdf-corps">
        {ongletIA && (
          <VisualiseurIA
            zones={zonesIA}
            surAller={(z) => {
              setOngletIA(false)
              moteur?.allerPage(Math.max(0, z.page - 1))
              conteneur.current?.focus({ preventScroll: true })
            }}
          />
        )}
        {miniatures && moteur && <Miniatures moteur={moteur} abonnerPage={abonnerPage} />}
        <div
          className={`pdf-defilement${capture === 'trace' ? ' pdf-capture-active' : ''}`}
          ref={conteneur}
          tabIndex={0}
          aria-label={`Document ${pdf.nom}`}
        >
          <div className="pdf-feuille" ref={feuille} />
          <div className="pdf-capture-calque" ref={calqueCapture} aria-hidden />
        </div>
        {capture === 'trace' && (
          <div className="pdf-capture-aide" role="status">
            {cible === 'claude' ? 'Trace un rectangle : Claude va te l’expliquer' : 'Trace un rectangle sur une page'} · <kbd>Échap</kbd> pour annuler
          </div>
        )}
        {capture === 'choix' && (
          <>
            <div
              className="pdf-menu-fond"
              onClick={() => {
                zoneAttente.current = null
                setCapture('inactive')
              }}
            />
            <div
              className="pdf-menu flottant"
              role="menu"
              style={{ left: Math.min(dernierPointeur.current.x, window.innerWidth - 250), top: Math.min(dernierPointeur.current.y + 8, window.innerHeight - 140) }}
            >
              <div className="pdf-menu-titre">Que doit faire Claude ?</div>
              {MODES_CLAUDE.map((m) => (
                <button key={m.id} type="button" role="menuitem" onClick={() => choisirMode(m.id)}>
                  {m.libelle}
                </button>
              ))}
            </div>
          </>
        )}
        {capture === 'rendu' && (
          <div className="pdf-capture-aide" role="status">
            <LoaderCircle size={14} className="tourne" /> {cible === 'claude' ? 'Envoi à Claude…' : 'Capture en cours…'}
          </div>
        )}
        {messageCapture && capture === 'inactive' && (
          <div className="pdf-capture-aide alerte" role="alert">
            {messageCapture}
          </div>
        )}
        {!pret && !erreur && (
          <div className="pdf-attente">
            <LoaderCircle size={18} className="tourne" /> Ouverture du PDF…
          </div>
        )}
        {erreur && (
          <div className="pdf-attente pdf-erreur">
            <FileWarning size={20} strokeWidth={1.7} />
            <span>
              {erreur}
              <CodeErreur code={/mot de passe/.test(erreur) ? 'CAR-701' : 'CAR-700'} className="decale" />
            </span>
            {pdf.source && (
              <button className="bouton" onClick={() => window.cartable.google.ouvrirSourcePdf(pdf.id)}>
                <ExternalLink size={15} strokeWidth={1.8} /> Ouvrir dans le navigateur
              </button>
            )}
          </div>
        )}
        {selection.surligner && (
          <div className="pdf-bulle" role="toolbar" aria-label="Sélection">
            <button className="pdf-bulle-bouton" onMouseDown={(e) => e.preventDefault()} onClick={() => moteur?.surligner()}>
              <Highlighter size={15} strokeWidth={1.8} /> Surligner <kbd>H</kbd>
            </button>
            {selection.retirer && (
              <button className="pdf-bulle-bouton" onMouseDown={(e) => e.preventDefault()} onClick={() => moteur?.retirerSurlignage()}>
                <Eraser size={15} strokeWidth={1.8} /> Retirer
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
