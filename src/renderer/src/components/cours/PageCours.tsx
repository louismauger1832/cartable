import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  CircleAlert,
  Cloud as IconeCloud,
  ExternalLink,
  Folder,
  FolderOpen,
  GraduationCap,
  Inbox,
  ListTodo,
  LoaderCircle,
  Plug,
  RefreshCw,
  Search,
  WifiOff,
  X
} from 'lucide-react'
import { libelleProfesseurs, type Devoir, type DonneesCours, type EtatCours, type Matiere, type Support } from '../../../../shared/cours'
import { codeGoogle } from '../../../../shared/codes'
import { EclatCarte } from '../EclatCarte'
import { CodeErreur } from '../CodeErreur'
import { Cloud } from '../nextcloud/Cloud'
import { useFermetureCloud } from '../nextcloud/useNextcloud'
import { LigneDevoir, LigneSupport, Surligne } from './Elements'
import {
  compterAFaire,
  grouperResultats,
  ilYa,
  indexerRecherche,
  pluriel,
  rechercher,
  rechercherLieux,
  rubriquesDe,
  sectionsDevoirs,
  termesDe,
  type GroupeResultats,
  type Rubrique
} from './logique'
import { useCours, useMaintenant } from './useCours'
import { useChoix } from './useChoix'
import { oublierReplies, useReplies } from './useReplies'
import './cours.css'

type Selection = 'tous' | string

/** Résultats d'une recherche : matières trouvées par leur nom ou leur professeur, et éléments rangés par rubrique. */
interface Trouvailles {
  matieres: Matiere[]
  groupes: GroupeResultats[]
  nombre: number
}

/** Choix gardés quand on quitte l'onglet puis qu'on y revient. */
const memoireVue: { selection: Selection; cloud: boolean } = { selection: 'tous', cloud: false }

/** Rendus et notés : les plus récents d'abord, le reste sur demande. */
const TERMINES_VISIBLES = 15
/** Publications non choisies montrées d'emblée. */
const AUTRES_VISIBLES = 12
const SANS_TERMES: readonly string[] = []

const apiCours = (): typeof window.cartable.cours => window.cartable.cours

/** Tuile « Cloud » de l'Accueil : la page Cours s'ouvrira sur la section Cloud. */
export function montrerCloud(): void {
  memoireVue.cloud = true
}

/** Lettre affichée dans la pastille d'une matière (première lettre ou chiffre du nom). */
function initiale(nom: string): string {
  const c = nom.match(/[\p{L}\p{N}]/u)
  return c ? c[0].toLocaleUpperCase('fr-FR') : '·'
}

/** Couleur d'une matière pour les pastilles et les teintes (variables CSS --teinte et --couleur-matiere). */
function teinte(couleur: string): React.CSSProperties {
  return { ['--teinte' as string]: couleur, ['--couleur-matiere' as string]: couleur }
}

/**
 * Onglet Cours : Classroom dessiné par Cartable (matières, rubriques du professeur, recherche), et la section
 * « Cloud » (Nextcloud, J3c) sous les matières, disponible même sans Google connecté.
 */
export function PageCours(): React.JSX.Element {
  const { etat, donnees } = useCours()
  const maintenant = useMaintenant()
  const [cloud, setCloudBrut] = useState(memoireVue.cloud)
  useFermetureCloud()
  const setCloud = (c: boolean): void => {
    memoireVue.cloud = c
    setCloudBrut(c)
  }

  if (donnees) return <Cours donnees={donnees} etat={etat} maintenant={maintenant} cloud={cloud} setCloud={setCloud} />
  return (
    <div className="cours">
      <div className="cours-grille">
        <aside className="carte cours-colonne">
          <EclatCarte />
          <nav className="cours-matieres" aria-label="Matières">
            <BoutonMatiere actif={!cloud} surClic={() => setCloud(false)} compte={0} enRetard={0}>
              <span className="pastille petite">
                <GraduationCap size={15} strokeWidth={2} />
              </span>
              <span className="cours-matiere-textes">
                <span className="cours-matiere-nom">Google Classroom</span>
              </span>
            </BoutonMatiere>
          </nav>
          <EntreeCloud actif={cloud} surClic={() => setCloud(true)} />
        </aside>
        <section className={`cours-panneau${cloud ? ' rub-cloud' : ''}`}>
          {cloud ? <Cloud maintenant={maintenant} /> : etat && <EtatSansDonnees etat={etat} />}
        </section>
      </div>
    </div>
  )
}

/** Section « Cloud », sous la liste des matières et séparée d'elle par un trait. */
function EntreeCloud({ actif, surClic }: { actif: boolean; surClic: () => void }): React.JSX.Element {
  return (
    <div className="nc-entree rub-cloud">
      <BoutonMatiere actif={actif} surClic={surClic} compte={0} enRetard={0}>
        <span className="pastille petite">
          <IconeCloud size={15} strokeWidth={2} />
        </span>
        <span className="cours-matiere-textes">
          <span className="cours-matiere-nom">Cloud</span>
        </span>
      </BoutonMatiere>
    </div>
  )
}

// ---------- États sans données ----------

function Vide({
  icone: Icone,
  titre,
  texte,
  code,
  children
}: {
  icone: typeof Inbox
  titre: string
  texte?: string
  /** Code d'état (J5c). */
  code?: string
  children?: React.ReactNode
}): React.JSX.Element {
  return (
    <div className="cours-centre cours-vide-zone">
      <motion.section
        className="carte cours-vide"
        initial={{ opacity: 0, scale: 0.985 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
      >
        <EclatCarte />
        <div className="cours-vide-icone">
          <Icone size={30} strokeWidth={1.6} />
        </div>
        <h1 className="cours-vide-titre">
          {titre}
          <CodeErreur code={code} className="cours-code" />
        </h1>
        {texte && <p className="cours-vide-detail">{texte}</p>}
        {children && <div className="cours-vide-actions">{children}</div>}
      </motion.section>
    </div>
  )
}

function NonConnecte(): React.JSX.Element {
  // La mémoire des rubriques repliées ne survit pas à la déconnexion.
  useEffect(oublierReplies, [])
  return (
    <Vide icone={GraduationCap} titre="Connecte ton compte Google" texte="Paramètres → Connecteurs : connecte le compte du lycée pour voir tes cours Classroom ici." code="CAR-202">
      <button className="bouton principal" onClick={() => apiCours().allerConnecteurs()}>
        <Plug size={15} strokeWidth={1.8} /> Ouvrir les Connecteurs
      </button>
    </Vide>
  )
}

function EtatSansDonnees({ etat }: { etat: EtatCours | null }): React.JSX.Element {
  if (!etat || (!etat.connecte && !etat.reconnexion)) return <NonConnecte />
  if (etat.reconnexion) {
    return (
      <Vide icone={GraduationCap} titre="Reconnecte Google" texte="L’autorisation de Cartable a expiré. Reconnecte le compte du lycée dans Paramètres → Connecteurs." code="CAR-208">
        <button className="bouton principal" onClick={() => apiCours().allerConnecteurs()}>
          <Plug size={15} strokeWidth={1.8} /> Ouvrir les Connecteurs
        </button>
      </Vide>
    )
  }
  if (etat.actualisation || !etat.erreur) {
    return (
      <div className="cours-chargement" aria-busy>
        <LoaderCircle size={16} className="tourne" /> Chargement de tes cours…
      </div>
    )
  }
  return (
    <Vide icone={etat.erreur.code === 'reseau' ? WifiOff : CircleAlert} titre={etat.erreur.titre} texte={etat.erreur.detail} code={codeGoogle(etat.erreur.code)}>
      <button className="bouton principal" onClick={() => void apiCours().actualiser(true)}>
        <RefreshCw size={15} strokeWidth={1.8} /> Réessayer
      </button>
    </Vide>
  )
}

// ---------- Vue principale ----------

function Cours({
  donnees,
  etat,
  maintenant,
  cloud,
  setCloud
}: {
  donnees: DonneesCours
  etat: EtatCours | null
  maintenant: number
  cloud: boolean
  setCloud: (c: boolean) => void
}): React.JSX.Element {
  const [selection, setSelectionBrute] = useState<Selection>(memoireVue.selection)
  const { replies, replier } = useReplies()
  /** Rubrique à montrer dès que la page de sa matière est affichée (clic dans les résultats). */
  const cible = useRef<string | null>(null)
  const [requete, setRequete] = useState('')
  const requeteDiferee = useDeferredValue(requete)
  const champ = useRef<HTMLInputElement>(null)
  const defilement = useRef<HTMLDivElement>(null)

  const setSelection = (s: Selection): void => {
    memoireVue.selection = s
    setSelectionBrute(s)
    setCloud(false)
    setRequete('')
  }
  const voirRubrique = (g: GroupeResultats): void => {
    cible.current = g.cle
    replier([g.cle], false)
    setSelection(g.matiere.id)
  }

  const matieres = useMemo(() => new Map(donnees.matieres.map((m) => [m.id, m])), [donnees])
  // Matière disparue (classe archivée) : retour à « Tous les devoirs ».
  const matiere = selection === 'tous' ? undefined : matieres.get(selection)
  const vue: Selection = matiere ? selection : 'tous'

  const choix = useChoix()
  const rubriques = useMemo(() => (matiere ? rubriquesDe(donnees, matiere.id) : []), [donnees, matiere])
  const compteurs = useMemo(() => compterAFaire(donnees.devoirs, maintenant, choix), [donnees, maintenant, choix])
  const index = useMemo(() => indexerRecherche(donnees), [donnees])
  const termes = useMemo(() => (requeteDiferee.trim() ? termesDe(requeteDiferee) : SANS_TERMES), [requeteDiferee])
  const resultats = useMemo((): Trouvailles | null => {
    if (!termes.length) return null
    const trouves = rechercher(index, requeteDiferee)
    const lieux = rechercherLieux(donnees, requeteDiferee)
    return {
      matieres: lieux.matieres,
      groupes: grouperResultats(donnees, trouves, lieux.rubriques),
      nombre: trouves.length + lieux.matieres.length + lieux.rubriques.length
    }
  }, [donnees, index, termes, requeteDiferee])

  // Ctrl+F : recherche ; Échap dans le champ : l'effacer.
  useEffect(() => {
    const touche = (e: KeyboardEvent): void => {
      // Déjà traité (recherche du lecteur PDF ouvert à côté, qui a le focus) : on laisse faire.
      if (e.defaultPrevented) return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        champ.current?.focus()
        champ.current?.select()
      }
    }
    window.addEventListener('keydown', touche)
    return () => window.removeEventListener('keydown', touche)
  }, [])

  const totalAFaire = useMemo(() => {
    let n = 0
    for (const c of compteurs.values()) n += c.aFaire + c.enRetard
    return n
  }, [compteurs])

  // La recherche passe devant, comme pour une matière.
  const dansCloud = cloud && !resultats
  const cleContenu = resultats ? 'recherche' : vue

  return (
    <div className="cours">
      <div className="cours-grille">
        <aside className="carte cours-colonne">
          <EclatCarte />
          <div className="cours-recherche">
            <Search size={15} strokeWidth={1.8} className="cours-recherche-icone" />
            <input
              ref={champ}
              className="cours-recherche-champ"
              type="search"
              placeholder="Rechercher un cours"
              value={requete}
              spellCheck={false}
              onChange={(e) => setRequete(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setRequete('')
              }}
              aria-label="Rechercher dans les devoirs, supports, rubriques et professeurs"
            />
            {requete && (
              <button className="cours-recherche-effacer" onClick={() => setRequete('')} aria-label="Effacer la recherche">
                <X size={14} strokeWidth={1.8} />
              </button>
            )}
          </div>

          <nav className="cours-matieres" aria-label="Matières">
            <BoutonMatiere actif={vue === 'tous' && !resultats && !cloud} surClic={() => setSelection('tous')} compte={totalAFaire} enRetard={0}>
              <span className="pastille petite">
                <ListTodo size={15} strokeWidth={2} />
              </span>
              <span className="cours-matiere-textes">
                <span className="cours-matiere-nom">Tous les devoirs</span>
              </span>
            </BoutonMatiere>
            <div className="cours-colonne-titre">Matières</div>
            {donnees.matieres.length === 0 && <p className="cours-colonne-vide">Aucune classe active.</p>}
            {donnees.matieres.map((m) => {
              const c = compteurs.get(m.id)
              return (
                <BoutonMatiere
                  key={m.id}
                  actif={vue === m.id && !resultats && !cloud}
                  surClic={() => setSelection(m.id)}
                  compte={c ? c.aFaire + c.enRetard : 0}
                  enRetard={c?.enRetard ?? 0}
                  couleur={m.couleur}
                >
                  <span className="pastille petite" aria-hidden>
                    {initiale(m.nom)}
                  </span>
                  <span className="cours-matiere-textes">
                    <span className="cours-matiere-nom">{m.nom}</span>
                    <SousMatiere matiere={m} />
                  </span>
                </BoutonMatiere>
              )
            })}
          </nav>
          <EntreeCloud
            actif={dansCloud}
            surClic={() => {
              setRequete('')
              setCloud(true)
            }}
          />

          <PiedColonne etat={etat} maintenant={maintenant} />
        </aside>

        <section className={`cours-panneau${dansCloud ? ' rub-cloud' : ''}`}>
          {dansCloud ? (
            <Cloud maintenant={maintenant} />
          ) : (
            <>
              <Bandeau etat={etat} maintenant={maintenant} />
              <Entete
                resultats={resultats ? resultats.nombre : null}
                requete={requeteDiferee}
                matiere={matiere}
                totalAFaire={totalAFaire}
                compte={matiere ? compteurs.get(matiere.id) : undefined}
              />
              {matiere && !resultats && <BarreRubriques rubriques={rubriques} replies={replies} replier={replier} />}
              <div className="cours-defilement" ref={defilement}>
                {/* Nouvelle vue toujours ouverte en haut (avant le saut éventuel vers une rubrique, fait par VueMatiere). */}
                <AnimatePresence mode="wait" initial={false} onExitComplete={() => defilement.current?.scrollTo(0, 0)}>
                  <motion.div
                    key={cleContenu}
                    className="cours-contenu"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0, transition: { duration: 0.14, ease: [0.22, 1, 0.36, 1] } }}
                    exit={{ opacity: 0, transition: { duration: 0.07 } }}
                  >
                    {resultats ? (
                      <VueRecherche
                        resultats={resultats}
                        termes={termes}
                        maintenant={maintenant}
                        voirMatiere={setSelection}
                        voirRubrique={voirRubrique}
                      />
                    ) : matiere ? (
                      <VueMatiere matiere={matiere} rubriques={rubriques} replies={replies} replier={replier} cible={cible} maintenant={maintenant} />
                    ) : (
                      <VueTravaux devoirs={donnees.devoirs} matieres={matieres} maintenant={maintenant} />
                    )}
                  </motion.div>
                </AnimatePresence>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  )
}

/** Sous le nom de la matière : le professeur, sinon (accès refusé ou bloqué par le lycée) la section. */
function SousMatiere({ matiere: m }: { matiere: Matiere }): React.JSX.Element | null {
  const professeurs = libelleProfesseurs(m.professeurs)
  if (!professeurs && !m.section) return null
  return (
    <span className="cours-matiere-section" title={m.professeurs.length > 1 ? m.professeurs.join('\n') : undefined}>
      {professeurs ?? m.section}
    </span>
  )
}

function BoutonMatiere({
  actif,
  surClic,
  compte,
  enRetard,
  couleur,
  children
}: {
  actif: boolean
  surClic: () => void
  compte: number
  enRetard: number
  /** Couleur de la matière (pastille, professeur, fond actif). */
  couleur?: string
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <button
      className={`cours-matiere${actif ? ' actif' : ''}`}
      onClick={surClic}
      aria-current={actif ? 'page' : undefined}
      style={couleur ? teinte(couleur) : undefined}
    >
      {actif && <motion.span layoutId="cours-matiere-actif" className="cours-matiere-fond" transition={{ type: 'spring', stiffness: 520, damping: 42 }} />}
      {children}
      {compte > 0 && (
        <span className={`cours-compteur${enRetard > 0 ? ' retard' : ''}`} title={enRetard > 0 ? `${pluriel(enRetard, 'devoir')} en retard` : undefined}>
          {compte}
        </span>
      )}
    </button>
  )
}

function PiedColonne({ etat, maintenant }: { etat: EtatCours | null; maintenant: number }): React.JSX.Element {
  const enCours = !!etat?.actualisation
  const texte = enCours ? 'Mise à jour…' : etat?.misAJour ? `Mis à jour ${ilYa(etat.misAJour, maintenant)}` : 'Pas encore à jour'
  return (
    <div className="cours-colonne-pied">
      <span className="cours-maj">{texte}</span>
      <button
        className="cours-actualiser"
        onClick={() => void apiCours().actualiser(true)}
        disabled={enCours || !etat?.connecte}
        title="Actualiser"
        aria-label="Actualiser"
      >
        <RefreshCw size={14} strokeWidth={1.8} className={enCours ? 'tourne' : undefined} />
      </button>
    </div>
  )
}

function Bandeau({ etat, maintenant }: { etat: EtatCours | null; maintenant: number }): React.JSX.Element | null {
  if (!etat) return null
  if (etat.reconnexion) {
    return (
      <div className="cours-bandeau" role="status">
        <CircleAlert size={15} strokeWidth={1.8} />
        <span>
          Reconnecte Google pour mettre à jour tes cours (affichage de la dernière copie).
          <CodeErreur code="CAR-208" className="cours-code" />
        </span>
        <button className="cours-lien-bouton" onClick={() => apiCours().allerConnecteurs()}>
          Connecteurs
        </button>
      </div>
    )
  }
  if (etat.erreur && !etat.actualisation) {
    return (
      <div className="cours-bandeau" role="status">
        {etat.erreur.code === 'reseau' ? <WifiOff size={15} strokeWidth={1.8} /> : <CircleAlert size={15} strokeWidth={1.8} />}
        <span>
          {etat.erreur.titre}
          {etat.misAJour ? ` : copie du ${ilYa(etat.misAJour, maintenant).replace(/^le /, '')}` : ''}
          <CodeErreur code={codeGoogle(etat.erreur.code)} className="cours-code" />
        </span>
        <button className="cours-lien-bouton" onClick={() => void apiCours().actualiser(true)}>
          Réessayer
        </button>
      </div>
    )
  }
  if (etat.avertissements.length > 0) {
    return (
      <div className="cours-bandeau discret" role="status" title={etat.avertissements.join('\n')}>
        <CircleAlert size={14} strokeWidth={1.8} />
        <span>
          Certaines données n’ont pas pu être mises à jour ({etat.avertissements.length}).
          <CodeErreur code="CAR-504" className="cours-code" />
        </span>
      </div>
    )
  }
  return null
}

function Entete({
  resultats,
  requete,
  matiere,
  totalAFaire,
  compte
}: {
  resultats: number | null
  requete: string
  matiere: Matiere | undefined
  totalAFaire: number
  compte: { aFaire: number; enRetard: number } | undefined
}): React.JSX.Element {
  if (resultats !== null) {
    return (
      <header className="cours-entete">
        <div className="cours-entete-ligne">
          <span className="pastille grande" aria-hidden>
            <Search size={19} strokeWidth={2} />
          </span>
          <div className="cours-entete-textes">
            <h1 className="cours-titre">Recherche</h1>
            <p className="cours-sous-titre-page">
              {resultats === 0 ? 'Aucun résultat' : pluriel(resultats, 'résultat')} pour « {requete.trim()} » dans toutes les matières
            </p>
          </div>
        </div>
      </header>
    )
  }
  if (!matiere) {
    return (
      <header className="cours-entete">
        <div className="cours-entete-ligne">
          <span className="pastille grande" aria-hidden>
            <ListTodo size={19} strokeWidth={2} />
          </span>
          <div className="cours-entete-textes">
            <h1 className="cours-titre">Tous les devoirs</h1>
            <p className="cours-sous-titre-page">
              {totalAFaire === 0 ? 'Rien à rendre pour l’instant' : `${pluriel(totalAFaire, 'devoir')} à rendre`} · seulement ceux que tu as choisis
            </p>
          </div>
        </div>
      </header>
    )
  }
  const aRendre = compte ? compte.aFaire + compte.enRetard : 0
  return (
    <header className="cours-entete" style={teinte(matiere.couleur)}>
      <div className="cours-entete-ligne">
        <span className="pastille grande" aria-hidden>
          {initiale(matiere.nom)}
        </span>
        <div className="cours-entete-textes">
          <h1 className="cours-titre">{matiere.nom}</h1>
          <p className="cours-sous-titre-page">
            {matiere.professeurs.length > 0 && (
              <span className="cours-entete-prof" title={matiere.professeurs.length > 1 ? matiere.professeurs.join('\n') : undefined}>
                {libelleProfesseurs(matiere.professeurs)}
              </span>
            )}
            {[matiere.section, aRendre ? `${pluriel(aRendre, 'devoir')} à rendre` : null].filter(Boolean).join(' · ')}
          </p>
        </div>
        {matiere.lien && (
          <button className="cours-lien-bouton" onClick={() => void apiCours().ouvrirLien(matiere.lien as string)}>
            <ExternalLink size={13} strokeWidth={1.7} /> Classroom
          </button>
        )}
      </div>
    </header>
  )
}

/** Amène la rubrique en haut de la zone de défilement, et signale brièvement son titre. */
function montrerRubrique(cle: string): void {
  const el = document.getElementById(`rubrique-${cle}`)
  if (!el) return
  el.scrollIntoView({ block: 'start' })
  // Les lignes hors écran n'ont qu'une hauteur estimée : on recale une fois la zone d'arrivée dessinée.
  requestAnimationFrame(() => el.scrollIntoView({ block: 'start' }))
  el.querySelector('.cours-rubrique-eclair')?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 900, easing: 'ease-out' })
}

/** Rubriques de la matière : un clic déplie la rubrique et y va. « Tout déplier / Tout replier » au bout. */
function BarreRubriques({
  rubriques,
  replies,
  replier
}: {
  rubriques: Rubrique[]
  replies: ReadonlySet<string>
  replier: (cles: readonly string[], replie: boolean) => void
}): React.JSX.Element | null {
  const dossiers = rubriques.filter((r) => r.theme)
  if (dossiers.length === 0) return null
  const toutReplie = dossiers.every((r) => replies.has(r.cle))
  return (
    <div className="cours-barre">
      <nav className="cours-barre-liste" aria-label="Rubriques">
        {dossiers.map((r) => (
          <button
            key={r.cle}
            className="cours-barre-rubrique"
            title={r.theme?.nom}
            onClick={() => {
              replier([r.cle], false)
              // Après le rendu qui déplie la rubrique.
              requestAnimationFrame(() => montrerRubrique(r.cle))
            }}
          >
            <span className="cours-barre-nom">{r.theme?.nom}</span>
            <span className="cours-barre-nombre">{r.elements.length}</span>
          </button>
        ))}
      </nav>
      <button className="cours-lien-bouton" onClick={() => replier(dossiers.map((r) => r.cle), !toutReplie)}>
        {toutReplie ? <ChevronsUpDown size={14} strokeWidth={1.8} /> : <ChevronsDownUp size={14} strokeWidth={1.8} />}
        {toutReplie ? 'Tout déplier' : 'Tout replier'}
      </button>
    </div>
  )
}

// ---------- Contenus ----------

function Section({ titre, nombre, accent, outil, children }: { titre: string; nombre: number; accent?: 'retard'; outil?: React.ReactNode; children: React.ReactNode }): React.JSX.Element {
  return (
    <section className={`carte cours-section${accent ? ` ${accent}` : ''}`}>
      <EclatCarte />
      <h2 className="cours-section-titre">
        {titre}
        <span className="cours-section-nombre">{nombre}</span>
        {outil}
      </h2>
      <div className="cours-lignes">{children}</div>
    </section>
  )
}

function VueTravaux({
  devoirs,
  matieres,
  maintenant
}: {
  devoirs: Devoir[]
  matieres: Map<string, Matiere>
  maintenant: number
}): React.JSX.Element {
  const choix = useChoix()
  const s = useMemo(() => sectionsDevoirs(devoirs, maintenant, choix), [devoirs, maintenant, choix])
  // Classe dont on montre les publications ('' : toutes).
  const [classe, setClasse] = useState('')
  const [toutesAutres, setToutesAutres] = useState(false)
  const classes = [...matieres.values()].filter((m) => s.autres.some((d) => d.matiereId === m.id))
  const filtre = classes.some((m) => m.id === classe) ? classe : ''
  const autres = filtre ? s.autres.filter((d) => d.matiereId === filtre) : s.autres
  const autresVisibles = toutesAutres ? autres : autres.slice(0, AUTRES_VISIBLES)
  const [tousTermines, setTousTermines] = useState(false)
  if (devoirs.length === 0) return <ContenuVide texte="Aucun travail pour l’instant." />
  const termines = tousTermines ? s.termines : s.termines.slice(0, TERMINES_VISIBLES)
  const ligne = (d: Devoir): React.JSX.Element => (
    <LigneDevoir
      key={`${d.matiereId}/${d.id}`}
      devoir={d}
      matiere={matieres.get(d.matiereId)}
      avecMatiere
      termes={SANS_TERMES}
      maintenant={maintenant}
    />
  )
  return (
    <>
      {s.enRetard.length > 0 && (
        <Section titre="En retard" nombre={s.enRetard.length} accent="retard">
          {s.enRetard.map(ligne)}
        </Section>
      )}
      <Section titre="À rendre" nombre={s.aFaire.length}>
        {s.aFaire.length ? (
          s.aFaire.map(ligne)
        ) : (
          <p className="cours-vide-texte">
            {s.autres.length ? 'Rien pour l’instant. Clique sur « À rendre » à côté d’une publication pour l’ajouter ici.' : 'Tout est rendu. Bien joué.'}
          </p>
        )}
      </Section>
      {s.autres.length > 0 && (
        <Section
          titre="Publiés par tes profs"
          nombre={autres.length}
          outil={
            classes.length > 1 && (
              <select className="cours-filtre" value={filtre} aria-label="Choisir une classe" onChange={(e) => setClasse(e.target.value)}>
                <option value="">Toutes les classes</option>
                {classes.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.nom}
                  </option>
                ))}
              </select>
            )
          }
        >
          {autresVisibles.map(ligne)}
          {autres.length > autresVisibles.length && (
            <button className="cours-plus" onClick={() => setToutesAutres(true)}>
              Afficher les {autres.length - autresVisibles.length} autres
            </button>
          )}
        </Section>
      )}
      {s.termines.length > 0 && (
        <Section titre="Rendus et notés" nombre={s.termines.length}>
          {termines.map(ligne)}
          {!tousTermines && s.termines.length > TERMINES_VISIBLES && (
            <button className="cours-plus" onClick={() => setTousTermines(true)}>
              Afficher les {s.termines.length - TERMINES_VISIBLES} autres
            </button>
          )}
        </Section>
      )}
    </>
  )
}

/** Page d'une matière : éléments sans rubrique, puis toutes les rubriques du professeur en dossiers à déplier. */
function VueMatiere({
  matiere,
  rubriques,
  replies,
  replier,
  cible,
  maintenant
}: {
  matiere: Matiere
  rubriques: Rubrique[]
  replies: ReadonlySet<string>
  replier: (cles: readonly string[], replie: boolean) => void
  cible: React.RefObject<string | null>
  maintenant: number
}): React.JSX.Element {
  // Arrivée depuis un résultat de recherche : aller à sa rubrique.
  useEffect(() => {
    const cle = cible.current
    cible.current = null
    if (cle) montrerRubrique(cle)
  }, [cible])

  if (rubriques.length === 0) return <ContenuVide texte="Le professeur n’a encore rien publié dans cette matière." />
  const ligne = (e: Rubrique['elements'][number]): React.JSX.Element =>
    e.type === 'devoir' ? (
      <LigneDevoir key={`d/${e.element.id}`} devoir={e.element} matiere={matiere} avecMatiere={false} termes={SANS_TERMES} maintenant={maintenant} />
    ) : (
      <LigneSupport key={`s/${e.element.id}`} support={e.element} matiere={matiere} avecMatiere={false} termes={SANS_TERMES} maintenant={maintenant} />
    )
  const sans = rubriques.find((r) => !r.theme)
  const dossiers = rubriques.filter((r) => r.theme)
  return (
    <>
      {sans && (
        <div id={`rubrique-${sans.cle}`}>
          <Section titre="Sans rubrique" nombre={sans.elements.length}>
            {sans.elements.map(ligne)}
          </Section>
        </div>
      )}
      {dossiers.length > 0 && (
        <section className="carte cours-rubriques">
          <EclatCarte />
          {dossiers.map((r) => {
            const replie = replies.has(r.cle)
            return (
              <div key={r.cle} id={`rubrique-${r.cle}`} className="cours-rubrique">
                <h2>
                  <button className="cours-rubrique-tete" aria-expanded={!replie} onClick={() => replier([r.cle], !replie)}>
                    <span className="cours-rubrique-eclair" aria-hidden />
                    <ChevronRight size={16} strokeWidth={1.8} className="cours-rubrique-chevron" />
                    <span className="cours-rubrique-icone" style={{ color: matiere.couleur }}>
                      {replie ? <Folder size={18} strokeWidth={1.7} /> : <FolderOpen size={18} strokeWidth={1.7} />}
                    </span>
                    <span className="cours-rubrique-nom">{r.theme?.nom}</span>
                    <span className="cours-section-nombre">{r.elements.length}</span>
                  </button>
                </h2>
                {!replie && (
                  <motion.div className="cours-rubrique-contenu" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.14 }}>
                    {r.elements.length ? r.elements.map(ligne) : <p className="cours-rubrique-vide">Rien dans cette rubrique</p>}
                  </motion.div>
                )}
              </div>
            )
          })}
        </section>
      )}
    </>
  )
}

/** Résultats dans leur rubrique, toujours dépliée ; le titre de la rubrique y mène dans la page de la matière. */
function VueRecherche({
  resultats,
  termes,
  maintenant,
  voirMatiere,
  voirRubrique
}: {
  resultats: Trouvailles
  termes: readonly string[]
  maintenant: number
  voirMatiere: (id: string) => void
  voirRubrique: (g: GroupeResultats) => void
}): React.JSX.Element {
  if (resultats.nombre === 0) return <ContenuVide texte="Rien ne correspond. Essaie un autre mot (les accents ne comptent pas)." />
  return (
    <>
      {resultats.matieres.length > 0 && (
        <Section titre="Matières" nombre={resultats.matieres.length}>
          {resultats.matieres.map((m) => (
            <button key={m.id} className="cours-trouvee" onClick={() => voirMatiere(m.id)} style={teinte(m.couleur)}>
              <span className="pastille petite" aria-hidden>
                {initiale(m.nom)}
              </span>
              <span className="cours-trouvee-nom">
                <Surligne texte={m.nom} termes={termes} />
              </span>
              <span className="cours-trouvee-prof">
                <Surligne texte={m.professeurs.join(', ') || (m.section ?? '')} termes={termes} />
              </span>
              <ChevronRight size={15} strokeWidth={1.8} className="cours-trouvee-fleche" />
            </button>
          ))}
        </Section>
      )}
      {resultats.groupes.length > 0 && (
        <section className="carte cours-rubriques">
          <EclatCarte />
          {resultats.groupes.map((g) => (
            <div key={g.cle} className="cours-rubrique">
              <h2>
                <button className="cours-rubrique-tete" onClick={() => voirRubrique(g)} title="Voir dans la matière">
                  <span className="cours-rubrique-icone" style={{ color: g.matiere.couleur }}>
                    <FolderOpen size={18} strokeWidth={1.7} />
                  </span>
                  <span className="cours-rubrique-nom">
                    <span className="cours-rubrique-matiere">{g.matiere.nom}</span>
                    {g.theme ? <Surligne texte={g.theme.nom} termes={termes} /> : 'Sans rubrique'}
                  </span>
                  <span className="cours-section-nombre">{g.entrees.length}</span>
                  <ChevronRight size={15} strokeWidth={1.8} className="cours-trouvee-fleche" />
                </button>
              </h2>
              <div className="cours-rubrique-contenu">
                {g.entrees.length === 0 && <p className="cours-rubrique-vide">Rien dans cette rubrique</p>}
                {g.entrees.map((r) =>
                  r.type === 'devoir' ? (
                    <LigneDevoir key={`d/${r.element.id}`} devoir={r.element as Devoir} matiere={g.matiere} avecMatiere={false} termes={termes} maintenant={maintenant} />
                  ) : (
                    <LigneSupport key={`s/${r.element.id}`} support={r.element as Support} matiere={g.matiere} avecMatiere={false} termes={termes} maintenant={maintenant} />
                  )
                )}
              </div>
            </div>
          ))}
        </section>
      )}
    </>
  )
}

function ContenuVide({ texte }: { texte: string }): React.JSX.Element {
  return (
    <div className="cours-contenu-vide">
      <Inbox size={22} strokeWidth={1.6} />
      <span>{texte}</span>
    </div>
  )
}
