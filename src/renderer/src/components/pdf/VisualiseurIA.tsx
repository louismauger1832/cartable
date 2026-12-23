import { FileSearch, MessageSquare, Sparkles } from 'lucide-react'
import { MODES_CLAUDE, type ZoneExpliquee } from '../../../../shared/claude'

function quand(iso: string): string {
  const d = new Date(iso)
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) + ' · ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
}

/**
 * Onglet « Visualiseur IA » du lecteur : toutes les zones de ce PDF dont Claude a parlé (vignette, page, mode, début
 * de la réponse). « Aller à la page » revient au document ; « Ouvrir la conversation » ouvre la fenêtre Claude.
 */
export function VisualiseurIA({ zones, surAller }: { zones: ZoneExpliquee[] | null; surAller: (z: ZoneExpliquee) => void }): React.JSX.Element {
  if (!zones) return <div className="pdf-ia pdf-ia-vide">Lecture des zones…</div>
  if (zones.length === 0)
    return (
      <div className="pdf-ia pdf-ia-vide">
        <Sparkles size={22} strokeWidth={1.6} />
        <span>Claude n’a encore expliqué aucune zone de ce PDF.</span>
        <span className="discret">Bouton ✦ → « Expliquer une zone… », trace un rectangle, choisis ce que Claude doit faire.</span>
      </div>
    )
  return (
    <div className="pdf-ia">
      <ul className="pdf-ia-liste">
        {zones.map((z) => (
          <li key={z.conversation} className="pdf-ia-zone">
            <div className="pdf-ia-vignette">{z.vignette ? <img src={z.vignette} alt={`Zone de la page ${z.page}`} /> : <Sparkles size={18} />}</div>
            <div className="pdf-ia-texte">
              <div className="pdf-ia-haut">
                <span className="pdf-ia-page">Page {z.page}</span>
                <span className="pdf-ia-mode">{MODES_CLAUDE.find((m) => m.id === z.mode)?.libelle}</span>
                <span className="pdf-ia-date">{quand(z.date)}</span>
              </div>
              <p className="pdf-ia-apercu">{z.apercu || 'Claude n’a pas encore répondu.'}</p>
              <div className="pdf-ia-actions">
                <button type="button" onClick={() => surAller(z)}>
                  <FileSearch size={13} strokeWidth={1.8} /> Aller à la page
                </button>
                <button type="button" onClick={() => void window.cartable.claude.montrer(z.conversation)}>
                  <MessageSquare size={13} strokeWidth={1.8} /> Ouvrir la conversation
                </button>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}
