import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowUp, ChevronDown, FileDown, FileText, LogIn, MessageSquarePlus, Paperclip, Sparkles, Square, Trash2, Wrench, X } from 'lucide-react'
import { MODES_CLAUDE, type Conversation, type EtatClaude, type EvenementClaude, type MessageClaude, type ModeClaude, type PieceJointe, type ResumeConversation } from '../../../../shared/claude'
import { CodeErreur } from '../../components/CodeErreur'
import { Markdown } from './Markdown'
import 'katex/dist/katex.min.css'
import './claude.css'

const api = (): typeof window.cartable.claude => window.cartable.claude

/** Pièce en attente d'envoi, avec son aperçu. */
interface Attente {
  cle: string
  piece: PieceJointe
  nom: string
  apercu: string | null
}

function dateCourte(iso: string): string {
  const d = new Date(iso)
  const aujourdhui = new Date()
  return d.toDateString() === aujourdhui.toDateString()
    ? d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })
}

/** Exporte une réponse en PDF : elle est copiée dans une page blanche à part, seule imprimée (claude.css, @media print). */
async function exporter(m: MessageClaude, titre: string): Promise<void> {
  const source = document.querySelector(`[data-message="${CSS.escape(m.id)}"] .cl-md`)
  if (!source) return
  const page = document.createElement('div')
  page.id = 'cl-impression'
  const h = document.createElement('h1')
  const nom = titre.replace(/\.pdf$/i, '')
  h.textContent = nom
  const copie = source.cloneNode(true) as HTMLElement
  for (const v of copie.querySelectorAll('details')) v.open = true
  page.append(h, copie)
  document.body.append(page)
  try {
    await window.cartable.claude.exporterPdf(nom)
  } finally {
    page.remove()
  }
}

function Message({ m, titre }: { m: MessageClaude; titre: string }): React.JSX.Element {
  if (m.role === 'eleve') {
    return (
      <div className="cl-msg eleve">
        {m.images.length > 0 && (
          <div className="cl-msg-images">
            {m.images.map((src, i) => (src ? <img key={i} src={src} alt="Image jointe" /> : null))}
          </div>
        )}
        {m.fichiers.length > 0 && (
          <div className="cl-msg-fichiers">
            {m.fichiers.map((f) => (
              <span key={f} className="cl-puce">
                <FileText size={13} strokeWidth={1.8} /> {f}
              </span>
            ))}
          </div>
        )}
        {m.texte && <div className="cl-msg-texte">{m.texte}</div>}
      </div>
    )
  }
  return (
    <div className={`cl-msg claude ${m.etat}`} data-message={m.id}>
      <div className="cl-msg-avatar" aria-hidden>
        <Sparkles size={15} strokeWidth={1.8} />
      </div>
      <div className="cl-msg-corps">
        {m.outils.length > 0 && (
          <div className="cl-outils">
            {m.outils.map((o, i) => (
              <span key={i} className="cl-puce discrete" title={o.detail ?? undefined}>
                <Wrench size={12} strokeWidth={1.8} /> {o.libelle}
                {o.detail ? ` · ${o.detail}` : ''}
              </span>
            ))}
          </div>
        )}
        {m.texte ? <Markdown texte={m.texte} /> : m.etat === 'en_cours' ? <div className="cl-reflexion">Claude réfléchit…</div> : null}
        {m.etat === 'arrete' && <div className="cl-note">Réponse arrêtée.</div>}
        {m.etat === 'fini' && m.texte && (
          <div className="cl-actions">
            <button type="button" className="cl-action" onClick={() => void exporter(m, titre)} title="Enregistrer cette réponse en PDF (Documents\\Cartable Claude\\exports)">
              <FileDown size={13} strokeWidth={1.8} /> Exporter en PDF
            </button>
          </div>
        )}
        {m.erreur && (
          <div className="cl-erreur">
            <span>{m.erreur.titre}</span>
            <CodeErreur code={m.erreur.code} />
            {m.erreur.detail && <span className="cl-erreur-detail">{m.erreur.detail}</span>}
          </div>
        )}
      </div>
    </div>
  )
}

/**
 * Fenêtre « Claude » (J7) : un professeur particulier qui lit tes cours et explique (lecture seule, aucun terminal).
 * Conversations à gauche, chat à droite ; images collées (Ctrl V), fichiers glissés ou joints. Les morceaux de réponse
 * sont regroupés par image (requestAnimationFrame) : un seul rendu par image, quel que soit le débit.
 */
export function ClaudeCode(): React.JSX.Element {
  const [etat, setEtat] = useState<EtatClaude | null>(null)
  const [liste, setListe] = useState<ResumeConversation[]>([])
  const [conv, setConv] = useState<Conversation | null>(null)
  const [texte, setTexte] = useState('')
  const [pieces, setPieces] = useState<Attente[]>([])
  const [refus, setRefus] = useState<string | null>(null)
  const [survol, setSurvol] = useState(false)
  const [mode, setMode] = useState<ModeClaude>('expliquer')
  const filRef = useRef<HTMLDivElement>(null)
  const champRef = useRef<HTMLTextAreaElement>(null)
  const convId = useRef<string | null>(null)
  const enAttente = useRef<EvenementClaude[]>([])
  const image = useRef(0)
  const collerEnBas = useRef(true)

  const ouvrir = useCallback(async (id: string) => {
    const c = await api().ouvrir(id)
    convId.current = c?.id ?? null
    collerEnBas.current = true
    setConv(c)
  }, [])

  // Événements de réponse regroupés par image.
  const appliquer = useCallback(() => {
    image.current = 0
    const evs = enAttente.current
    enAttente.current = []
    setConv((c) => {
      if (!c) return c
      let messages = c.messages
      let change = false
      for (const e of evs) {
        if (e.conversation !== c.id) continue
        change = true
        if (e.type === 'debut') {
          if (!messages.some((m) => m.id === e.message.id)) messages = [...messages, e.message]
        } else if (e.type === 'fin') {
          messages = messages.map((m) => (m.id === e.message.id ? e.message : m))
        } else if (e.type === 'morceau') {
          messages = messages.map((m) => (m.id === e.message ? { ...m, texte: m.texte + e.texte } : m))
        } else if (e.type === 'outil') {
          messages = messages.map((m) => (m.id === e.message ? { ...m, outils: [...m.outils, e.outil] } : m))
        }
      }
      return change ? { ...c, messages } : c
    })
  }, [])

  useEffect(() => {
    void api()
      .etat()
      .then(async (e) => {
        setEtat(e)
        const l = await api().lister()
        setListe(l)
        // Une réponse en cours (explication d'une zone lancée depuis le PDF) : on l'ouvre.
        if (e.aOuvrir) await ouvrir(e.aOuvrir)
        else if (e.enCours) await ouvrir(e.enCours)
        else if (l[0]) await ouvrir(l[0].id)
      })
    const finEtat = api().surChangement(setEtat)
    const finEv = api().surEvenement((e) => {
      if (e.type === 'ouvrir') {
        void ouvrir(e.conversation)
        return
      }
      if (e.type === 'synchro') {
        void api().lister().then(setListe)
        if (e.conversation === convId.current) void ouvrir(e.conversation)
        return
      }
      if (e.type === 'debut' && e.conversation !== convId.current) {
        // Conversation lancée ailleurs (zone de PDF) : on bascule dessus.
        void api().lister().then(setListe)
        void ouvrir(e.conversation)
        return
      }
      if (e.type === 'fin') void api().lister().then(setListe)
      enAttente.current.push(e)
      if (!image.current) image.current = requestAnimationFrame(appliquer)
    })
    return () => {
      finEtat()
      finEv()
      if (image.current) cancelAnimationFrame(image.current)
    }
  }, [appliquer, ouvrir])

  // Défilement : reste collé en bas pendant la réponse, sauf si Louis remonte lire.
  useLayoutEffect(() => {
    const f = filRef.current
    if (f && collerEnBas.current) f.scrollTop = f.scrollHeight
  }, [conv])

  const enCours = etat?.enCours != null
  const repondCeConv = enCours && etat?.enCours === conv?.id

  const nouvelle = async (): Promise<void> => {
    const c = await api().nouvelle()
    setListe(await api().lister())
    convId.current = c.id
    setConv(c)
    champRef.current?.focus()
  }

  const supprimer = async (id: string): Promise<void> => {
    const l = await api().supprimer(id)
    setListe(l)
    if (conv?.id === id) {
      if (l[0]) await ouvrir(l[0].id)
      else {
        convId.current = null
        setConv(null)
      }
    }
  }

  const envoyer = async (): Promise<void> => {
    if (enCours || (!texte.trim() && pieces.length === 0)) return
    let c = conv
    if (!c) {
      c = await api().nouvelle()
      convId.current = c.id
      setConv(c)
    }
    setRefus(null)
    collerEnBas.current = true
    const r = await api().envoyer(c.id, texte, pieces.map((p) => p.piece), mode)
    if (r.ok) {
      setTexte('')
      setPieces([])
      setListe(await api().lister())
    } else setRefus(`${r.erreur.titre}${r.erreur.detail ? ` : ${r.erreur.detail}` : ''}`)
  }

  const ajouterFichiers = (fichiers: FileList | File[]): void => {
    const nouvelles: Attente[] = []
    for (const f of Array.from(fichiers)) {
      const chemin = api().cheminFichier(f)
      if (!chemin && f.type.startsWith('image/')) {
        // Image collée (presse-papiers) : pas de chemin, on envoie ses octets.
        void f.arrayBuffer().then((b) => {
          const png = new Uint8Array(b)
          setPieces((p) => [...p, { cle: `${Date.now()}-${p.length}`, piece: { type: 'image' as const, png, nom: 'image.png' }, nom: 'Image collée', apercu: URL.createObjectURL(f) }].slice(0, 6))
        })
        continue
      }
      if (chemin) nouvelles.push({ cle: chemin, piece: { type: 'fichier', chemin }, nom: f.name, apercu: f.type.startsWith('image/') ? URL.createObjectURL(f) : null })
    }
    if (nouvelles.length) setPieces((p) => [...p, ...nouvelles].slice(0, 6))
  }

  const besoinConnexion = etat?.besoinConnexion === true
  const indisponible = etat !== null && !etat.disponible

  return (
    <div
      className={`cl${survol ? ' survol' : ''}`}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault()
          if (!survol) setSurvol(true)
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setSurvol(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setSurvol(false)
        ajouterFichiers(e.dataTransfer.files)
      }}
    >
      <aside className="cl-liste">
        <button type="button" className="bouton cl-nouvelle" onClick={() => void nouvelle()} disabled={enCours}>
          <MessageSquarePlus size={15} strokeWidth={1.8} /> Nouvelle conversation
        </button>
        <ul>
          {liste.map((c) => (
            <li key={c.id} className={c.id === conv?.id ? 'active' : ''}>
              <button type="button" className="cl-liste-element" onClick={() => void ouvrir(c.id)}>
                <span className="cl-liste-titre">{c.titre}</span>
                <span className="cl-liste-date">{dateCourte(c.maj)}</span>
              </button>
              <button type="button" className="cl-liste-suppr" title="Supprimer la conversation" onClick={() => void supprimer(c.id)} disabled={etat?.enCours === c.id}>
                <Trash2 size={13} strokeWidth={1.8} />
              </button>
            </li>
          ))}
        </ul>
      </aside>

      <section className="cl-chat">
        {(indisponible || besoinConnexion || etat?.erreur) && (
          <div className="cl-bandeau">
            <span>{indisponible ? 'La commande claude n’est pas installée sur ce PC.' : besoinConnexion ? 'Ta session Claude a expiré : reconnecte-toi.' : etat?.erreur?.titre}</span>
            <CodeErreur code={indisponible ? 'CAR-801' : (etat?.erreur?.code ?? null)} />
            {besoinConnexion && (
              <button type="button" className="bouton" onClick={() => void api().seConnecter()}>
                <LogIn size={14} strokeWidth={1.8} /> Se connecter
              </button>
            )}
          </div>
        )}

        <div
          className="cl-fil"
          ref={filRef}
          onScroll={(e) => {
            const f = e.currentTarget
            collerEnBas.current = f.scrollHeight - f.scrollTop - f.clientHeight < 40
          }}
        >
          {!conv || conv.messages.length === 0 ? (
            <div className="cl-accueil">
              <div className="cl-accueil-icone">
                <Sparkles size={22} strokeWidth={1.6} />
              </div>
              <h2>Ton professeur particulier</h2>
              <p>Pose une question sur ton cours, colle une capture (Ctrl V) ou glisse un PDF ici.</p>
              <p className="discret">Dans un PDF, le bouton ✦ « Expliquer une zone » te laisse tracer un rectangle : Claude l’explique aussitôt.</p>
            </div>
          ) : (
            conv.messages.map((m) => <Message key={m.id} m={m} titre={conv.titre} />)
          )}
        </div>

        <div className="cl-saisie">
          {pieces.length > 0 && (
            <div className="cl-pieces">
              {pieces.map((p) => (
                <span key={p.cle} className="cl-puce">
                  {p.apercu ? <img src={p.apercu} alt="" /> : <FileText size={13} strokeWidth={1.8} />}
                  {p.nom}
                  <button type="button" title="Retirer" onClick={() => setPieces((l) => l.filter((x) => x.cle !== p.cle))}>
                    <X size={12} strokeWidth={2} />
                  </button>
                </span>
              ))}
            </div>
          )}
          {refus && <div className="cl-refus">{refus}</div>}
          <div className="cl-champ">
            <label className="cl-joindre" title="Joindre un fichier (PDF, image, texte)">
              <Paperclip size={16} strokeWidth={1.8} />
              <input
                type="file"
                multiple
                hidden
                onChange={(e) => {
                  if (e.target.files) ajouterFichiers(e.target.files)
                  e.target.value = ''
                }}
              />
            </label>
            <textarea
              ref={champRef}
              rows={1}
              value={texte}
              placeholder="Pose ta question…"
              onChange={(e) => setTexte(e.target.value)}
              onPaste={(e) => {
                const images = Array.from(e.clipboardData.files).filter((f) => f.type.startsWith('image/'))
                if (images.length) {
                  e.preventDefault()
                  ajouterFichiers(images)
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  void envoyer()
                }
              }}
            />
            <label className="cl-mode" title="Comment Claude t’aide">
              <select value={mode} onChange={(e) => setMode(e.target.value as ModeClaude)}>
                {MODES_CLAUDE.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.libelle}
                  </option>
                ))}
              </select>
              <ChevronDown size={13} strokeWidth={2} />
            </label>
            {repondCeConv ? (
              <button type="button" className="cl-envoyer arret" title="Arrêter la réponse" onClick={() => conv && void api().arreter(conv.id)}>
                <Square size={14} strokeWidth={2.2} />
              </button>
            ) : (
              <button type="button" className="cl-envoyer" title="Envoyer (Entrée)" disabled={enCours || indisponible || (!texte.trim() && pieces.length === 0)} onClick={() => void envoyer()}>
                <ArrowUp size={17} strokeWidth={2.2} />
              </button>
            )}
          </div>
          <div className="cl-pied">Claude lit et explique ; il ne modifie rien sur ton PC.{etat?.version ? ` · claude ${etat.version}` : ''}</div>
        </div>
      </section>
    </div>
  )
}
