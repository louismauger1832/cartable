import { memo, useState } from 'react'
import { motion } from 'motion/react'
import {
  BookOpen,
  ChevronDown,
  CirclePlay,
  ClipboardList,
  ExternalLink,
  File,
  FileText,
  Folder,
  Link2,
  ListChecks,
  LoaderCircle,
  MessageCircleQuestionMark,
  NotebookPen,
  Paperclip,
  type LucideIcon,
  Check,
  Plus
} from 'lucide-react'
import {
  decouperLiens,
  etatDuRendu,
  libelleEtat,
  type Devoir,
  type Matiere,
  type PieceJointe,
  type Support
} from '../../../../shared/cours'
import { DossierDrive } from './DossierDrive'
import { choisirDevoir, useEstChoisi } from './useChoix'
import { classeEtat, dateCourte, echeanceProche, estPdf, libelleEcheance, ouvrableDansLecteur, segmentsSurlignes } from './logique'

const api = (): typeof window.cartable.cours => window.cartable.cours

/** Texte avec les passages recherchés surlignés. */
export function Surligne({ texte, termes }: { texte: string; termes: readonly string[] }): React.JSX.Element {
  if (termes.length === 0) return <>{texte}</>
  return (
    <>
      {segmentsSurlignes(texte, termes).map((s, i) =>
        s.surligne ? (
          <mark key={i} className="cours-surligne">
            {s.texte}
          </mark>
        ) : (
          <span key={i}>{s.texte}</span>
        )
      )}
    </>
  )
}

/** Description Classroom : retours à la ligne gardés, adresses cliquables (ouvertes dans le navigateur). */
export function Description({ texte, termes }: { texte: string; termes: readonly string[] }): React.JSX.Element | null {
  if (!texte) return null
  return (
    <p className="cours-description">
      {decouperLiens(texte).map((m, i) =>
        m.lien ? (
          <a
            key={i}
            href={m.url}
            className="cours-lien"
            onClick={(e) => {
              e.preventDefault()
              void api().ouvrirLien(m.url)
            }}
          >
            {m.texte}
          </a>
        ) : (
          <Surligne key={i} texte={m.texte} termes={termes} />
        )
      )}
    </p>
  )
}

const ICONES: Record<PieceJointe['type'], LucideIcon> = {
  drive: File,
  dossier: Folder,
  youtube: CirclePlay,
  lien: Link2,
  formulaire: ClipboardList
}

function genrePiece(p: PieceJointe): string {
  if (estPdf(p)) return 'PDF'
  switch (p.type) {
    case 'drive':
      return 'Drive'
    case 'dossier':
      return 'Dossier Drive'
    case 'youtube':
      return 'YouTube'
    case 'lien':
      return 'Lien'
    case 'formulaire':
      return 'Formulaire'
  }
}

/** Une pièce jointe : Drive → lecteur PDF de Cartable si possible, dossier → déplié sur place, sinon navigateur. */
function PieceJointeBouton({ piece }: { piece: PieceJointe }): React.JSX.Element {
  const [ouverture, setOuverture] = useState(false)
  const [refus, setRefus] = useState<string | null>(null)
  /** Dossier découvert à l'ouverture (Classroom ne le signale pas toujours). */
  const [dossier, setDossier] = useState<string | null>(null)
  const lecteur = ouvrableDansLecteur(piece)
  const Icone = estPdf(piece) ? FileText : ICONES[piece.type]

  const ouvrirDehors = (): void => {
    void api().ouvrirLien(piece.url)
  }
  const ouvrir = async (): Promise<void> => {
    if (!lecteur || !piece.driveId) return ouvrirDehors()
    if (ouverture) return
    setOuverture(true)
    setRefus(null)
    try {
      const r = await api().ouvrirDrive(piece.driveId)
      if (r && !r.ok) {
        if (r.raison === 'dossier') setDossier(r.dossierId)
        else setRefus(r.message)
      }
    } finally {
      setOuverture(false)
    }
  }

  if (dossier || (piece.type === 'dossier' && piece.driveId)) {
    return (
      <li className="cours-pj-zone dossier">
        <DossierDrive id={dossier ?? (piece.driveId as string)} nom={piece.titre} ouvertAuDepart={dossier !== null} />
      </li>
    )
  }

  return (
    <li className="cours-pj-zone">
      <div className="cours-pj">
        <button className="cours-pj-principal" onClick={() => void ouvrir()} title={lecteur ? 'Ouvrir dans le lecteur' : 'Ouvrir dans le navigateur'}>
          <span className={`cours-pj-icone type-${piece.type}`}>
            {ouverture ? <LoaderCircle size={15} className="tourne" /> : <Icone size={15} strokeWidth={1.7} />}
          </span>
          <span className="cours-pj-textes">
            <span className="cours-pj-titre">{piece.titre}</span>
            <span className="cours-pj-genre">{genrePiece(piece)}</span>
          </span>
          {!lecteur && <ExternalLink size={13} strokeWidth={1.7} className="cours-pj-externe" />}
        </button>
        {lecteur && (
          <button className="cours-pj-dehors" onClick={ouvrirDehors} title="Ouvrir dans le navigateur" aria-label="Ouvrir dans le navigateur">
            <ExternalLink size={13} strokeWidth={1.7} />
          </button>
        )}
      </div>
      {refus && (
        <motion.div className="cours-pj-refus" initial={{ opacity: 0, y: -3 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.16 }}>
          <span>{refus}</span>
          <button className="cours-lien-bouton" onClick={ouvrirDehors}>
            Ouvrir dans le navigateur
          </button>
        </motion.div>
      )}
    </li>
  )
}

export function PiecesJointes({ pieces, titre }: { pieces: PieceJointe[]; titre?: string }): React.JSX.Element | null {
  if (pieces.length === 0) return null
  return (
    <div className="cours-pjs">
      {titre && <div className="cours-sous-titre">{titre}</div>}
      <ul className="cours-pjs-liste">
        {pieces.map((p, i) => (
          <PieceJointeBouton key={`${p.url}#${i}`} piece={p} />
        ))}
      </ul>
    </div>
  )
}

function Detail({ children }: { children: React.ReactNode }): React.JSX.Element {
  return (
    <motion.div
      className="cours-ligne-detail"
      initial={{ opacity: 0, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  )
}

function BoutonClassroom({ lien }: { lien: string | null }): React.JSX.Element | null {
  if (!lien) return null
  return (
    <button className="cours-lien-bouton" onClick={() => void api().ouvrirLien(lien)}>
      <ExternalLink size={13} strokeWidth={1.7} /> Ouvrir dans Classroom
    </button>
  )
}

/** Questions et QCM : icône et mention propres (un devoir ordinaire n'en a pas besoin). */
const GENRES: Record<Devoir['genre'], { icone: LucideIcon; libelle: string | null }> = {
  devoir: { icone: NotebookPen, libelle: null },
  question: { icone: MessageCircleQuestionMark, libelle: 'Question' },
  qcm: { icone: ListChecks, libelle: 'QCM' }
}

interface PropsLigne {
  matiere: Matiere | undefined
  /** Afficher le nom de la matière (vues « Tous les devoirs » et recherche). */
  avecMatiere: boolean
  termes: readonly string[]
  maintenant: number
}

export const LigneDevoir = memo(function LigneDevoir({ devoir: d, matiere, avecMatiere, termes, maintenant }: PropsLigne & { devoir: Devoir }): React.JSX.Element {
  const [ouvert, setOuvert] = useState(false)
  const etat = etatDuRendu(d, maintenant)
  const choisi = useEstChoisi(d)
  const nonRendu = etat === 'a_faire' || etat === 'en_retard'
  const proche = choisi && echeanceProche(d, maintenant)
  const nbPieces = d.piecesJointes.length
  const { icone: Icone, libelle: genre } = GENRES[d.genre]
  const style = { '--couleur-matiere': matiere?.couleur ?? 'var(--texte-3)' } as React.CSSProperties

  return (
    <div className={`cours-ligne${ouvert ? ' ouverte' : ''}`} style={style}>
      <div className="cours-ligne-rang">
      <button className="cours-ligne-tete" onClick={() => setOuvert((o) => !o)} aria-expanded={ouvert}>
        <span className="cours-ligne-icone">
          <Icone size={16} strokeWidth={1.7} />
        </span>
        <span className="cours-ligne-textes">
          <span className="cours-ligne-titre">
            <Surligne texte={d.titre} termes={termes} />
          </span>
          <span className="cours-ligne-meta">
            {avecMatiere && matiere && <span className="cours-ligne-matiere">{matiere.nom}</span>}
            {genre && <span>{genre}</span>}
            <span className={proche ? 'cours-proche' : undefined}>{libelleEcheance(d, etat, maintenant, choisi)}</span>
            {nbPieces > 0 && (
              <span className="cours-ligne-pj">
                <Paperclip size={12} strokeWidth={1.8} /> {nbPieces}
              </span>
            )}
          </span>
        </span>
        {(!nonRendu || (choisi && etat === 'en_retard')) && <span className={`cours-etat ${classeEtat(etat)}`}>{libelleEtat(etat, d)}</span>}
        <ChevronDown size={16} strokeWidth={1.7} className="cours-chevron" />
      </button>
      {nonRendu && (
        <button
          type="button"
          className={`cours-choix${choisi ? ' choisi' : ''}`}
          aria-pressed={choisi}
          title={choisi ? 'Retirer de mes devoirs à rendre' : 'Ajouter à mes devoirs à rendre'}
          onClick={() => choisirDevoir(d, !choisi)}
        >
          {choisi ? <Check size={13} strokeWidth={2.2} /> : <Plus size={13} strokeWidth={2} />} À rendre
        </button>
      )}
      </div>
      {ouvert && (
        <Detail>
          <Description texte={d.description} termes={termes} />
          {!d.description && nbPieces === 0 && <p className="cours-vide-texte">Pas de consignes écrites.</p>}
          <PiecesJointes pieces={d.piecesJointes} titre={nbPieces ? 'Documents du professeur' : undefined} />
          {d.rendu && d.rendu.piecesJointes.length > 0 && <PiecesJointes pieces={d.rendu.piecesJointes} titre="Ton travail" />}
          <div className="cours-ligne-actions">
            {d.points !== null && etat !== 'note' && <span className="cours-ligne-info">Noté sur {d.points}</span>}
            <span className="cours-ligne-info">Publié le {dateCourte(d.creation, maintenant)}</span>
            <span className="cours-espace" />
            <BoutonClassroom lien={d.rendu?.lien ?? d.lien} />
          </div>
        </Detail>
      )}
    </div>
  )
})

export const LigneSupport = memo(function LigneSupport({ support: s, matiere, avecMatiere, termes, maintenant }: PropsLigne & { support: Support }): React.JSX.Element {
  const [ouvert, setOuvert] = useState(false)
  const nbPieces = s.piecesJointes.length
  const style = { '--couleur-matiere': matiere?.couleur ?? 'var(--texte-3)' } as React.CSSProperties

  return (
    <div className={`cours-ligne${ouvert ? ' ouverte' : ''}`} style={style}>
      <button className="cours-ligne-tete" onClick={() => setOuvert((o) => !o)} aria-expanded={ouvert}>
        <span className="cours-ligne-icone support">
          <BookOpen size={16} strokeWidth={1.7} />
        </span>
        <span className="cours-ligne-textes">
          <span className="cours-ligne-titre">
            <Surligne texte={s.titre} termes={termes} />
          </span>
          <span className="cours-ligne-meta">
            {avecMatiere && matiere && <span className="cours-ligne-matiere">{matiere.nom}</span>}
            <span>Publié le {dateCourte(s.creation, maintenant)}</span>
            {nbPieces > 0 && (
              <span className="cours-ligne-pj">
                <Paperclip size={12} strokeWidth={1.8} /> {nbPieces}
              </span>
            )}
          </span>
        </span>
        <ChevronDown size={16} strokeWidth={1.7} className="cours-chevron" />
      </button>
      {ouvert && (
        <Detail>
          <Description texte={s.description} termes={termes} />
          <PiecesJointes pieces={s.piecesJointes} />
          {!s.description && nbPieces === 0 && <p className="cours-vide-texte">Ce support est vide.</p>}
          <div className="cours-ligne-actions">
            <span className="cours-espace" />
            <BoutonClassroom lien={s.lien} />
          </div>
        </Detail>
      )}
    </div>
  )
})
