import { useState } from 'react'
import { ChevronDown, Sparkles } from 'lucide-react'
import { MODES_CLAUDE, type ModeClaude } from '../../../../shared/claude'

/**
 * « Explique ce calcul » (calculatrice) : un seul menu déroulant (jamais un bouton par mode). Choisir un mode envoie
 * la question à Claude, qui s'ouvre dans sa fenêtre.
 */
export function DemanderClaude({ texte, titre, desactive }: { texte: () => string; titre: string; desactive?: boolean }): React.JSX.Element {
  const [envoi, setEnvoi] = useState(false)
  return (
    <label className={`cl-demander${envoi ? ' envoi' : ''}`} title="Demander à Claude">
      <Sparkles size={14} strokeWidth={1.8} />
      <select
        value=""
        disabled={desactive || envoi}
        onChange={(e) => {
          const mode = e.target.value as ModeClaude
          if (!mode) return
          setEnvoi(true)
          void window.cartable.claude.demander(texte(), mode, titre).finally(() => setEnvoi(false))
        }}
      >
        <option value="" disabled>
          {envoi ? 'Envoi à Claude…' : 'Claude'}
        </option>
        {MODES_CLAUDE.map((m) => (
          <option key={m.id} value={m.id}>
            {m.libelle}
          </option>
        ))}
      </select>
      <ChevronDown size={13} strokeWidth={2} />
    </label>
  )
}
