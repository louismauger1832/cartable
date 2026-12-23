import { useEffect, useMemo, useRef, useState } from 'react'
import { BookOpen, Cloud, HardDrive, LoaderCircle, Mail, Search, Sparkles } from 'lucide-react'
import type { DonneesCours, PieceJointe } from '../../../../shared/cours'
import { aller, ouvrirMail } from '../agenda/aller'
import './recherche.css'

type Source = 'cours' | 'drive' | 'gmail' | 'cloud' | 'claude'

interface Trouve {
  cle: string
  source: Source
  titre: string
  detail: string
  ouvrir: () => void
}

const SOURCES: { id: Source; nom: string; icone: typeof Search }[] = [
  { id: 'cours', nom: 'Cours', icone: BookOpen },
  { id: 'drive', nom: 'Drive', icone: HardDrive },
  { id: 'gmail', nom: 'Gmail', icone: Mail },
  { id: 'cloud', nom: 'Cloud', icone: Cloud },
  { id: 'claude', nom: 'Claude', icone: Sparkles }
]

const plat = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** Devoirs et supports Classroom dont le titre ou la description contient tous les mots cherchés. */
export function chercherCours(donnees: DonneesCours | null, texte: string): { id: string; titre: string; detail: string; pdf: PieceJointe | null }[] {
  if (!donnees) return []
  const mots = plat(texte).split(/\s+/).filter(Boolean)
  if (!mots.length) return []
  const matiere = new Map(donnees.matieres.map((m) => [m.id, m.nom]))
  return [...donnees.devoirs.map((d) => ({ ...d, genreTexte: 'Devoir' })), ...donnees.supports.map((s) => ({ ...s, genreTexte: 'Support' }))]
    .filter((x) => {
      const t = plat(`${x.titre} ${x.description} ${x.piecesJointes.map((p) => p.titre).join(' ')}`)
      return mots.every((m) => t.includes(m))
    })
    .slice(0, 8)
    .map((x) => ({
      id: x.id,
      titre: x.titre,
      detail: `${x.genreTexte} · ${matiere.get(x.matiereId) ?? 'Classroom'}`,
      pdf: x.piecesJointes.find((p) => p.driveId && /\.pdf$/i.test(p.titre)) ?? null
    }))
}

/**
 * Recherche globale (Ctrl K) : cours, Drive, Gmail, Cloud et conversations Claude en un seul champ. Chaque source
 * répond à son rythme (les plus rapides s'affichent d'abord) ; ↑ ↓ pour choisir, Entrée pour ouvrir, Échap pour fermer.
 */
export function RechercheGlobale(): React.JSX.Element | null {
  const [ouvert, setOuvert] = useState(false)
  const [texte, setTexte] = useState('')
  const [resultats, setResultats] = useState<Partial<Record<Source, Trouve[]>>>({})
  const [enCours, setEnCours] = useState<Set<Source>>(new Set())
  const [choix, setChoix] = useState(0)
  const champ = useRef<HTMLInputElement>(null)
  const cours = useRef<DonneesCours | null>(null)
  const tour = useRef(0)

  useEffect(() => {
    const touche = (e: KeyboardEvent): void => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setOuvert((o) => !o)
      }
    }
    window.addEventListener('keydown', touche)
    return () => window.removeEventListener('keydown', touche)
  }, [])

  useEffect(() => {
    if (!ouvert) return
    setTexte('')
    setResultats({})
    setChoix(0)
    requestAnimationFrame(() => champ.current?.focus())
    void window.cartable.cours.donnees().then((d) => (cours.current = d))
  }, [ouvert])

  // Recherche après 250 ms sans frappe ; une recherche plus récente rend les anciennes réponses caduques.
  useEffect(() => {
    if (!ouvert) return
    const q = texte.trim()
    const n = ++tour.current
    if (q.length < 2) {
      setResultats({})
      setEnCours(new Set())
      return
    }
    const fermer = (): void => setOuvert(false)
    const poser = (source: Source, liste: Trouve[]): void => {
      if (n !== tour.current) return
      setResultats((r) => ({ ...r, [source]: liste }))
      setEnCours((s) => {
        const x = new Set(s)
        x.delete(source)
        return x
      })
    }
    const minuterie = window.setTimeout(() => {
      setEnCours(new Set(['drive', 'gmail', 'cloud', 'claude']))
      poser(
        'cours',
        chercherCours(cours.current, q).map((c) => ({
          cle: `cours:${c.id}`,
          source: 'cours',
          titre: c.titre,
          detail: c.detail,
          ouvrir: () => {
            fermer()
            aller('cours')
            if (c.pdf?.driveId) void window.cartable.cours.ouvrirDrive(c.pdf.driveId)
          }
        }))
      )
      void window.cartable.drive
        .lister({ espace: 'mon-drive', dossier: null, recherche: q })
        .then((r) =>
          poser(
            'drive',
            r && r.ok
              ? r.liste.fichiers.slice(0, 8).map((f) => ({
                  cle: `drive:${f.id}`,
                  source: 'drive',
                  titre: f.nom,
                  detail: f.lisible ? 'Drive · s’ouvre dans le lecteur' : 'Drive · s’ouvre dans le navigateur',
                  ouvrir: () => {
                    fermer()
                    if (f.lisible) {
                      aller('drive')
                      void window.cartable.drive.ouvrir(f.id)
                    } else window.cartable.drive.ouvrirNavigateur(f.id)
                  }
                }))
              : []
          )
        )
        .catch(() => poser('drive', []))
      void window.cartable.recherche
        .gmail(q)
        .then((fils) =>
          poser(
            'gmail',
            (fils ?? []).map((f) => ({
              cle: `gmail:${f.id}`,
              source: 'gmail',
              titre: f.objet || '(sans objet)',
              detail: `${f.expediteurs} · ${new Date(f.date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}`,
              ouvrir: () => {
                fermer()
                ouvrirMail(f.id)
              }
            }))
          )
        )
        .catch(() => poser('gmail', []))
      void window.cartable.recherche
        .nextcloud(q)
        .then((l) =>
          poser(
            'cloud',
            (l ?? []).map((c) => ({
              cle: `cloud:${c.id}`,
              source: 'cloud',
              titre: c.nom,
              detail: c.chemin,
              ouvrir: () => {
                fermer()
                if (c.pdf) {
                  aller('cours')
                  void window.cartable.nextcloud.ouvrir(c.id)
                } else window.cartable.nextcloud.ouvrirNavigateur(c.id)
              }
            }))
          )
        )
        .catch(() => poser('cloud', []))
      void window.cartable.claude
        .rechercher(q)
        .then((l) =>
          poser(
            'claude',
            (l ?? []).map((c) => ({
              cle: `claude:${c.id}`,
              source: 'claude',
              titre: c.titre,
              detail: c.extrait || 'Conversation avec Claude',
              ouvrir: () => {
                fermer()
                void window.cartable.claude.montrer(c.id)
              }
            }))
          )
        )
        .catch(() => poser('claude', []))
    }, 250)
    return () => window.clearTimeout(minuterie)
  }, [texte, ouvert])

  const plats = useMemo(() => SOURCES.flatMap((s) => resultats[s.id] ?? []), [resultats])
  useEffect(() => setChoix((c) => Math.min(c, Math.max(0, plats.length - 1))), [plats.length])

  if (!ouvert) return null
  const vide = texte.trim().length >= 2 && enCours.size === 0 && plats.length === 0
  let rang = -1
  return (
    <div className="rg-fond" onMouseDown={(e) => e.target === e.currentTarget && setOuvert(false)}>
      <div className="rg" role="dialog" aria-label="Recherche globale">
        <div className="rg-champ">
          <Search size={17} strokeWidth={1.8} />
          <input
            ref={champ}
            value={texte}
            placeholder="Chercher dans tes cours, Drive, Gmail, Cloud et Claude…"
            onChange={(e) => {
              setTexte(e.target.value)
              setChoix(0)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setOuvert(false)
              else if (e.key === 'ArrowDown') {
                e.preventDefault()
                setChoix((c) => Math.min(c + 1, plats.length - 1))
              } else if (e.key === 'ArrowUp') {
                e.preventDefault()
                setChoix((c) => Math.max(c - 1, 0))
              } else if (e.key === 'Enter') plats[choix]?.ouvrir()
            }}
          />
          {enCours.size > 0 && <LoaderCircle size={15} className="tourne" />}
          <kbd>Échap</kbd>
        </div>
        <div className="rg-resultats">
          {texte.trim().length < 2 && <div className="rg-aide">Tape au moins deux lettres. Astuce : Ctrl K depuis n’importe quelle page.</div>}
          {vide && <div className="rg-aide">Rien trouvé pour « {texte.trim()} ».</div>}
          {SOURCES.map((s) => {
            const liste = resultats[s.id] ?? []
            if (!liste.length) return null
            const Icone = s.icone
            return (
              <div key={s.id} className={`rg-groupe rg-${s.id}`}>
                <div className="rg-groupe-titre">
                  <Icone size={13} strokeWidth={1.8} /> {s.nom}
                </div>
                {liste.map((t) => {
                  rang++
                  const i = rang
                  return (
                    <button key={t.cle} type="button" className={`rg-ligne${i === choix ? ' choisie' : ''}`} onMouseEnter={() => setChoix(i)} onClick={t.ouvrir}>
                      <span className="rg-titre">{t.titre}</span>
                      <span className="rg-detail">{t.detail}</span>
                    </button>
                  )
                })}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
