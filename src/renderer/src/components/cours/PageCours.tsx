import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  CircleAlert,
  Cloud as IconeCloud,
  ExternalLink,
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
import type { Devoir, DonneesCours, EtatCours, Matiere, Support } from '../../../../shared/cours'
import { EclatCarte } from '../EclatCarte'
import { Cloud } from '../nextcloud/Cloud'
import { useFermetureCloud } from '../nextcloud/useNextcloud'
import { LigneDevoir, LigneSupport } from './Elements'
import { compterAFaire, groupesSupports, ilYa, indexerRecherche, pluriel, rechercher, sectionsDevoirs, termesDe } from './logique'
import { useCours, useMaintenant } from './useCours'
import './cours.css'

type Selection = 'tous' | string
type Onglet = 'travaux' | 'supports'

/** Choix gardés quand on quitte l'onglet puis qu'on y revient. */
const memoireVue: { selection: Selection; onglet: Onglet; cloud: boolean } = { selection: 'tous', onglet: 'travaux', cloud: false }

/** Rendus et notés : les plus récents d'abord, le reste sur demande. */
const TERMINES_VISIBLES = 15
const SANS_TERMES: readonly string[] = []

const apiCours = (): typeof window.cartable.cours => window.cartable.cours

/**
 * Onglet Cours : Classroom dessiné par Cartable (matières, travaux et devoirs, supports de cours, recherche), et la section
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
              <span className="cours-matiere-icone">
                <GraduationCap size={15} strokeWidth={1.8} />
              </span>
              <span className="cours-matiere-textes">
                <span className="cours-matiere-nom">Google Classroom</span>
              </span>
            </BoutonMatiere>
          </nav>
          <EntreeCloud actif={cloud} surClic={() => setCloud(true)} />
        </aside>
        <section className="cours-panneau">
          {cloud ? <Cloud maintenant={maintenant} /> : etat && <EtatSansDonnees etat={etat} />}
        </section>
      </div>
    </div>
  )
}

/** Section « Cloud », sous la liste des matières et séparée d'elle par un trait. */
function EntreeCloud({ actif, surClic }: { actif: boolean; surClic: () => void }): React.JSX.Element {
  return (
    <div className="nc-entree">
      <BoutonMatiere actif={actif} surClic={surClic} compte={0} enRetard={0}>
        <span className="cours-matiere-icone">
          <IconeCloud size={15} strokeWidth={1.8} />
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
  children
}: {
  icone: typeof Inbox
  titre: string
  texte?: string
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
        <h1 className="cours-vide-titre">{titre}</h1>
        {texte && <p className="cours-vide-detail">{texte}</p>}
        {children && <div className="cours-vide-actions">{children}</div>}
      </motion.section>
    </div>
  )
}

function EtatSansDonnees({ etat }: { etat: EtatCours | null }): React.JSX.Element {
  if (!etat || (!etat.connecte && !etat.reconnexion)) {
    return (
      <Vide icone={GraduationCap} titre="Connecte ton compte Google" texte="Paramètres → Connecteurs : connecte le compte du lycée pour voir tes cours Classroom ici.">
        <button className="bouton principal" onClick={() => apiCours().allerConnecteurs()}>
          <Plug size={15} strokeWidth={1.8} /> Ouvrir les Connecteurs
        </button>
      </Vide>
    )
  }
  if (etat.reconnexion) {
    return (
      <Vide icone={GraduationCap} titre="Reconnecte Google" texte="L’autorisation de Cartable a expiré. Reconnecte le compte du lycée dans Paramètres → Connecteurs.">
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
    <Vide icone={etat.erreur.code === 'reseau' ? WifiOff : CircleAlert} titre={etat.erreur.titre} texte={etat.erreur.detail}>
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
  const [onglet, setOngletBrut] = useState<Onglet>(memoireVue.onglet)
  const [requete, setRequete] = useState('')
  const requeteDiferee = useDeferredValue(requete)
  const champ = useRef<HTMLInputElement>(null)

  const setSelection = (s: Selection): void => {
    memoireVue.selection = s
    setSelectionBrute(s)
    setCloud(false)
    setRequete('')
  }
  const setOnglet = (o: Onglet): void => {
    memoireVue.onglet = o
    setOngletBrut(o)
  }

  const matieres = useMemo(() => new Map(donnees.matieres.map((m) => [m.id, m])), [donnees])
  // Matière disparue (classe archivée) : retour à « Tous les devoirs ».
  const matiere = selection === 'tous' ? undefined : matieres.get(selection)
  const vue: Selection = matiere ? selection : 'tous'

  const devoirsMatiere = useMemo(() => (matiere ? donnees.devoirs.filter((d) => d.matiereId === matiere.id) : donnees.devoirs), [donnees, matiere])
  const supportsMatiere = useMemo(() => (matiere ? donnees.supports.filter((s) => s.matiereId === matiere.id) : []), [donnees, matiere])
  const compteurs = useMemo(() => compterAFaire(donnees.devoirs, maintenant), [donnees, maintenant])
  const index = useMemo(() => indexerRecherche(donnees), [donnees])
  const termes = useMemo(() => (requeteDiferee.trim() ? termesDe(requeteDiferee) : SANS_TERMES), [requeteDiferee])
  const resultats = useMemo(() => (termes.length ? rechercher(index, requeteDiferee) : null), [index, termes, requeteDiferee])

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
  const cleContenu = resultats ? 'recherche' : `${vue}/${matiere ? onglet : 'travaux'}`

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
              aria-label="Rechercher dans les devoirs et supports"
            />
            {requete && (
              <button className="cours-recherche-effacer" onClick={() => setRequete('')} aria-label="Effacer la recherche">
                <X size={14} strokeWidth={1.8} />
              </button>
            )}
          </div>

          <nav className="cours-matieres" aria-label="Matières">
            <BoutonMatiere actif={vue === 'tous' && !resultats && !cloud} surClic={() => setSelection('tous')} compte={totalAFaire} enRetard={0}>
              <span className="cours-matiere-icone">
                <ListTodo size={15} strokeWidth={1.8} />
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
                >
                  <span className="cours-matiere-point" style={{ background: m.couleur }} />
                  <span className="cours-matiere-textes">
                    <span className="cours-matiere-nom">{m.nom}</span>
                    {m.section && <span className="cours-matiere-section">{m.section}</span>}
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

        <section className="cours-panneau">
          {dansCloud ? (
            <Cloud maintenant={maintenant} />
          ) : (
            <>
              <Bandeau etat={etat} maintenant={maintenant} />
              <Entete
                resultats={resultats ? resultats.length : null}
                requete={requeteDiferee}
                matiere={matiere}
                donnees={donnees}
                onglet={onglet}
                setOnglet={setOnglet}
                totalAFaire={totalAFaire}
                compte={matiere ? compteurs.get(matiere.id) : undefined}
              />
              <div className="cours-defilement">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={cleContenu}
                    className="cours-contenu"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0, transition: { duration: 0.14, ease: [0.22, 1, 0.36, 1] } }}
                    exit={{ opacity: 0, transition: { duration: 0.07 } }}
                  >
                    {resultats ? (
                      <VueRecherche resultats={resultats.map((r) => r.entree)} termes={termes} maintenant={maintenant} />
                    ) : matiere ? (
                      onglet === 'travaux' ? (
                        <VueTravaux devoirs={devoirsMatiere} matieres={matieres} avecMatiere={false} maintenant={maintenant} />
                      ) : (
                        <VueSupports
                          supports={supportsMatiere}
                          donnees={donnees}
                          matiere={matiere}
                          maintenant={maintenant}
                        />
                      )
                    ) : (
                      <VueTravaux devoirs={donnees.devoirs} matieres={matieres} avecMatiere maintenant={maintenant} />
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

function BoutonMatiere({
  actif,
  surClic,
  compte,
  enRetard,
  children
}: {
  actif: boolean
  surClic: () => void
  compte: number
  enRetard: number
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <button className={`cours-matiere${actif ? ' actif' : ''}`} onClick={surClic} aria-current={actif ? 'page' : undefined}>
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
        <span>Reconnecte Google pour mettre à jour tes cours (affichage de la dernière copie).</span>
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
        <span>Certaines données n’ont pas pu être mises à jour ({etat.avertissements.length}).</span>
      </div>
    )
  }
  return null
}

function Entete({
  resultats,
  requete,
  matiere,
  donnees,
  onglet,
  setOnglet,
  totalAFaire,
  compte
}: {
  resultats: number | null
  requete: string
  matiere: Matiere | undefined
  donnees: DonneesCours
  onglet: Onglet
  setOnglet: (o: Onglet) => void
  totalAFaire: number
  compte: { aFaire: number; enRetard: number } | undefined
}): React.JSX.Element {
  if (resultats !== null) {
    return (
      <header className="cours-entete">
        <div className="cours-entete-ligne">
          <div>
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
          <div>
            <h1 className="cours-titre">Tous les devoirs</h1>
            <p className="cours-sous-titre-page">
              {totalAFaire === 0 ? 'Rien à rendre pour l’instant' : `${pluriel(totalAFaire, 'devoir')} à rendre`} · toutes matières, triés par échéance
            </p>
          </div>
        </div>
      </header>
    )
  }
  const nbTravaux = donnees.devoirs.reduce((n, d) => n + (d.matiereId === matiere.id ? 1 : 0), 0)
  const nbSupports = donnees.supports.reduce((n, s) => n + (s.matiereId === matiere.id ? 1 : 0), 0)
  const aRendre = compte ? compte.aFaire + compte.enRetard : 0
  return (
    <header className="cours-entete">
      <div className="cours-entete-ligne">
        <span className="cours-entete-point" style={{ background: matiere.couleur }} />
        <div className="cours-entete-textes">
          <h1 className="cours-titre">{matiere.nom}</h1>
          <p className="cours-sous-titre-page">
            {[matiere.section, aRendre ? `${pluriel(aRendre, 'devoir')} à rendre` : 'Rien à rendre'].filter(Boolean).join(' · ')}
          </p>
        </div>
        {matiere.lien && (
          <button className="cours-lien-bouton" onClick={() => void apiCours().ouvrirLien(matiere.lien as string)}>
            <ExternalLink size={13} strokeWidth={1.7} /> Classroom
          </button>
        )}
      </div>
      <div className="cours-onglets" role="tablist">
        <Onglet actif={onglet === 'travaux'} surClic={() => setOnglet('travaux')} libelle="Travaux et devoirs" nombre={nbTravaux} />
        <Onglet actif={onglet === 'supports'} surClic={() => setOnglet('supports')} libelle="Supports de cours" nombre={nbSupports} />
      </div>
    </header>
  )
}

function Onglet({ actif, surClic, libelle, nombre }: { actif: boolean; surClic: () => void; libelle: string; nombre: number }): React.JSX.Element {
  return (
    <button className={`cours-onglet${actif ? ' actif' : ''}`} role="tab" aria-selected={actif} onClick={surClic}>
      {actif && <motion.span layoutId="cours-onglet-actif" className="cours-onglet-fond" transition={{ type: 'spring', stiffness: 520, damping: 42 }} />}
      <span className="cours-onglet-texte">{libelle}</span>
      <span className="cours-onglet-nombre">{nombre}</span>
    </button>
  )
}

// ---------- Contenus ----------

function Section({ titre, nombre, accent, children }: { titre: string; nombre: number; accent?: 'retard'; children: React.ReactNode }): React.JSX.Element {
  return (
    <section className={`carte cours-section${accent ? ` ${accent}` : ''}`}>
      <EclatCarte />
      <h2 className="cours-section-titre">
        {titre}
        <span className="cours-section-nombre">{nombre}</span>
      </h2>
      <div className="cours-lignes">{children}</div>
    </section>
  )
}

function VueTravaux({
  devoirs,
  matieres,
  avecMatiere,
  maintenant
}: {
  devoirs: Devoir[]
  matieres: Map<string, Matiere>
  avecMatiere: boolean
  maintenant: number
}): React.JSX.Element {
  const s = useMemo(() => sectionsDevoirs(devoirs, maintenant), [devoirs, maintenant])
  const [tousTermines, setTousTermines] = useState(false)
  if (devoirs.length === 0) return <ContenuVide texte="Aucun travail pour l’instant." />
  const termines = tousTermines ? s.termines : s.termines.slice(0, TERMINES_VISIBLES)
  const ligne = (d: Devoir): React.JSX.Element => (
    <LigneDevoir
      key={`${d.matiereId}/${d.id}`}
      devoir={d}
      matiere={matieres.get(d.matiereId)}
      avecMatiere={avecMatiere}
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
      <Section titre="À faire" nombre={s.aFaire.length}>
        {s.aFaire.length ? s.aFaire.map(ligne) : <p className="cours-vide-texte">Tout est rendu. Bien joué.</p>}
      </Section>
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

function VueSupports({
  supports,
  donnees,
  matiere,
  maintenant
}: {
  supports: Support[]
  donnees: DonneesCours
  matiere: Matiere
  maintenant: number
}): React.JSX.Element {
  const groupes = useMemo(
    () => groupesSupports(supports, donnees.themes.filter((t) => t.matiereId === matiere.id)),
    [supports, donnees, matiere]
  )
  if (supports.length === 0) return <ContenuVide texte="Aucun support de cours dans cette matière." />
  return (
    <>
      {groupes.map((g) => (
        <Section key={g.theme?.id ?? '-'} titre={g.theme?.nom ?? 'Sans thème'} nombre={g.supports.length}>
          {g.supports.map((s) => (
            <LigneSupport key={s.id} support={s} matiere={matiere} avecMatiere={false} termes={SANS_TERMES} maintenant={maintenant} />
          ))}
        </Section>
      ))}
    </>
  )
}

function VueRecherche({
  resultats,
  termes,
  maintenant
}: {
  resultats: ReturnType<typeof indexerRecherche>
  termes: readonly string[]
  maintenant: number
}): React.JSX.Element {
  if (resultats.length === 0) return <ContenuVide texte="Rien ne correspond. Essaie un autre mot (les accents ne comptent pas)." />
  const devoirs = resultats.filter((r) => r.type === 'devoir')
  const supports = resultats.filter((r) => r.type === 'support')
  return (
    <>
      {devoirs.length > 0 && (
        <Section titre="Travaux et devoirs" nombre={devoirs.length}>
          {devoirs.map((r) => (
            <LigneDevoir
              key={`${r.element.matiereId}/${r.element.id}`}
              devoir={r.element as Devoir}
              matiere={r.matiere}
              avecMatiere
              termes={termes}
              maintenant={maintenant}
            />
          ))}
        </Section>
      )}
      {supports.length > 0 && (
        <Section titre="Supports de cours" nombre={supports.length}>
          {supports.map((r) => (
            <LigneSupport
              key={`${r.element.matiereId}/${r.element.id}`}
              support={r.element as Support}
              matiere={r.matiere}
              avecMatiere
              termes={termes}
              maintenant={maintenant}
            />
          ))}
        </Section>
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
