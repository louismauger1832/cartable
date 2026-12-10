import { Fragment, type ReactNode } from 'react'

/**
 * Rendu minimal du CHANGELOG.md embarqué (titres, listes, paragraphes, **gras**, `code`).
 * Produit des éléments React (pas de HTML injecté) : rien à assainir.
 */

function enLigne(texte: string): ReactNode[] {
  const morceaux = texte.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).filter(Boolean)
  return morceaux.map((m, i) => {
    if (m.startsWith('**') && m.endsWith('**')) return <strong key={i}>{m.slice(2, -2)}</strong>
    if (m.startsWith('`') && m.endsWith('`')) return <code key={i}>{m.slice(1, -1)}</code>
    return <Fragment key={i}>{m}</Fragment>
  })
}

export function JournalChangements({ markdown }: { markdown: string }): React.JSX.Element {
  const blocs: ReactNode[] = []
  let liste: string[] = []
  let paragraphe: string[] = []

  const viderListe = (): void => {
    if (liste.length) {
      blocs.push(
        <ul key={`ul${blocs.length}`}>
          {liste.map((l, i) => (
            <li key={i}>{enLigne(l)}</li>
          ))}
        </ul>
      )
      liste = []
    }
  }
  const viderParagraphe = (): void => {
    if (paragraphe.length) {
      blocs.push(<p key={`p${blocs.length}`}>{enLigne(paragraphe.join(' '))}</p>)
      paragraphe = []
    }
  }

  for (const brute of markdown.replace(/\r\n/g, '\n').split('\n')) {
    const ligne = brute.trimEnd()
    const titre = /^(#{1,3})\s+(.*)$/.exec(ligne)
    const puce = /^\s*[-*]\s+(.*)$/.exec(ligne)
    if (titre) {
      viderListe()
      viderParagraphe()
      const niveau = titre[1].length
      const contenu = enLigne(titre[2])
      blocs.push(niveau === 1 ? <h1 key={blocs.length}>{contenu}</h1> : niveau === 2 ? <h2 key={blocs.length}>{contenu}</h2> : <h3 key={blocs.length}>{contenu}</h3>)
    } else if (puce) {
      viderParagraphe()
      liste.push(puce[1])
    } else if (ligne.trim() === '') {
      viderListe()
      viderParagraphe()
    } else {
      viderListe()
      paragraphe.push(ligne.trim())
    }
  }
  viderListe()
  viderParagraphe()

  return <div className="journal">{blocs}</div>
}
