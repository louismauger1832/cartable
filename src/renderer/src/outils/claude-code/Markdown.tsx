import { memo, type ReactNode } from 'react'
import katex from 'katex'
import { Quiz } from './Quiz'

/**
 * Markdown des réponses de Claude (J7), rendu en éléments React : aucun HTML de la réponse n'est injecté (elle peut
 * reprendre du contenu du web). Seules les formules passent par KaTeX (trust: false), comme dans la calculatrice.
 * Pris en charge : titres, paragraphes, listes (puces et numéros), citations, blocs de code, tableaux simples,
 * formules $…$ et $$…$$ (ou \( \) et \[ \]), gras, italique, code en ligne, liens (texte seul, adresse en bulle).
 */

function formule(tex: string, bloc: boolean, cle: string): ReactNode {
  const html = katex.renderToString(tex, { throwOnError: false, displayMode: bloc, strict: 'ignore', trust: false, output: 'htmlAndMathml' })
  return bloc ? <div key={cle} className="cl-formule" dangerouslySetInnerHTML={{ __html: html }} /> : <span key={cle} dangerouslySetInnerHTML={{ __html: html }} />
}

const MOTIF_EN_LIGNE = /(`[^`\n]+`)|(\$\$[^$]+\$\$)|(\\\((.+?)\\\))|(\$(?!\s)([^$\n]+?)(?<!\s)\$)|(\*\*([^*\n]+)\*\*)|(__([^_\n]+)__)|(\*([^*\n]+)\*)|(\b_([^_\n]+)_\b)|(\[([^\]\n]+)\]\(([^)\s]+)\))/g

export function enLigne(texte: string, prefixe = 'l'): ReactNode[] {
  const sortie: ReactNode[] = []
  let dernier = 0
  let n = 0
  for (const m of texte.matchAll(MOTIF_EN_LIGNE)) {
    const i = m.index ?? 0
    if (i > dernier) sortie.push(texte.slice(dernier, i))
    const cle = `${prefixe}-${n++}`
    if (m[1]) sortie.push(<code key={cle}>{m[1].slice(1, -1)}</code>)
    else if (m[2]) sortie.push(formule(m[2].slice(2, -2), false, cle))
    else if (m[3]) sortie.push(formule(m[4], false, cle))
    else if (m[5]) sortie.push(formule(m[6], false, cle))
    else if (m[7]) sortie.push(<strong key={cle}>{enLigne(m[8], cle)}</strong>)
    else if (m[9]) sortie.push(<strong key={cle}>{enLigne(m[10], cle)}</strong>)
    else if (m[11]) sortie.push(<em key={cle}>{enLigne(m[12], cle)}</em>)
    else if (m[13]) sortie.push(<em key={cle}>{enLigne(m[14], cle)}</em>)
    else if (m[15])
      sortie.push(
        <span key={cle} className="cl-lien" title={m[17]}>
          {enLigne(m[16], cle)}
        </span>
      )
    dernier = i + m[0].length
  }
  if (dernier < texte.length) sortie.push(texte.slice(dernier))
  return sortie
}

const estLigneTableau = (l: string): boolean => /^\s*\|.*\|\s*$/.test(l)
const cellules = (l: string): string[] => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim())

const MOTIF_PUCE = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/
const retrait = (l: string): number => /^\s*/.exec(l.replace(/\t/g, '    '))![0].length

/** Liste commençant à la ligne `debut` : un tableau de lignes par élément (sous-listes et blocs indentés compris). */
export function lireListe(lignes: string[], debut: number): { elements: string[][]; suivant: number } {
  const base = retrait(lignes[debut])
  const numerote = /\d/.test(MOTIF_PUCE.exec(lignes[debut])![2])
  const elements: string[][] = []
  let i = debut
  while (i < lignes.length) {
    const l = lignes[i]
    if (!l.trim()) {
      // Ligne vide : la liste continue seulement si la suite lui appartient.
      let j = i + 1
      while (j < lignes.length && !lignes[j].trim()) j++
      const p = j < lignes.length ? MOTIF_PUCE.exec(lignes[j]) : null
      const memeListe = p && retrait(lignes[j]) === base && /\d/.test(p[2]) === numerote
      if (j >= lignes.length || !(memeListe || retrait(lignes[j]) > base)) break
      if (!memeListe) elements.at(-1)!.push('')
      i = j
      continue
    }
    const m = MOTIF_PUCE.exec(l)
    if (retrait(l) <= base) {
      if (!m || retrait(l) < base || /\d/.test(m[2]) !== numerote) break
      elements.push([m[3]])
    } else elements.at(-1)!.push(l.replace(/\t/g, '    ').slice(Math.min(retrait(l), base + 2)))
    i++
  }
  return { elements, suivant: i }
}

export function blocs(texte: string): ReactNode[] {
  const lignes = texte.replace(/\r\n/g, '\n').split('\n')
  const sortie: ReactNode[] = []
  let i = 0
  let n = 0
  const cle = (): string => `b-${n++}`
  while (i < lignes.length) {
    const l = lignes[i]
    if (!l.trim()) {
      i++
      continue
    }
    // Bloc de code
    const barrieres = /^\s*```(\w*)/.exec(l)
    if (barrieres) {
      const contenu: string[] = []
      i++
      while (i < lignes.length && !/^\s*```/.test(lignes[i])) contenu.push(lignes[i++])
      i++
      if (barrieres[1] === 'quiz') {
        sortie.push(<Quiz key={cle()} source={contenu.join('\n')} />)
        continue
      }
      sortie.push(
        <pre key={cle()} className="cl-code" data-langue={barrieres[1] || undefined}>
          <code>{contenu.join('\n')}</code>
        </pre>
      )
      continue
    }
    // Formule sur sa ligne : $$ … $$ ou \[ … \], éventuellement sur plusieurs lignes
    const debutFormule = /^\s*(\$\$|\\\[)/.exec(l)
    if (debutFormule) {
      const fin = debutFormule[1] === '$$' ? '$$' : '\\]'
      let tout = l.trim().slice(2)
      while (!tout.includes(fin) && i + 1 < lignes.length) tout += `\n${lignes[++i]}`
      i++
      sortie.push(formule(tout.slice(0, tout.lastIndexOf(fin) >= 0 ? tout.lastIndexOf(fin) : undefined), true, cle()))
      continue
    }
    const titre = /^(#{1,4})\s+(.*)$/.exec(l)
    if (titre) {
      const niveau = Math.min(4, titre[1].length + 2)
      const Balise = `h${niveau}` as 'h3' | 'h4' | 'h5' | 'h6'
      sortie.push(<Balise key={cle()}>{enLigne(titre[2])}</Balise>)
      i++
      continue
    }
    if (/^\s*(---|\*\*\*|___)\s*$/.test(l)) {
      sortie.push(<hr key={cle()} />)
      i++
      continue
    }
    if (estLigneTableau(l) && i + 1 < lignes.length && /^\s*\|?\s*:?-{2,}/.test(lignes[i + 1])) {
      const entete = cellules(l)
      i += 2
      const rangs: string[][] = []
      while (i < lignes.length && estLigneTableau(lignes[i])) rangs.push(cellules(lignes[i++]))
      const k = cle()
      sortie.push(
        <div key={k} className="cl-tableau">
          <table>
            <thead>
              <tr>{entete.map((c, j) => <th key={j}>{enLigne(c, `${k}-h${j}`)}</th>)}</tr>
            </thead>
            <tbody>
              {rangs.map((r, a) => (
                <tr key={a}>{r.map((c, j) => <td key={j}>{enLigne(c, `${k}-${a}-${j}`)}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      )
      continue
    }
    if (/^\s*>/.test(l)) {
      const contenu: string[] = []
      while (i < lignes.length && /^\s*>/.test(lignes[i])) contenu.push(lignes[i++].replace(/^\s*>\s?/, ''))
      sortie.push(<blockquote key={cle()}>{blocs(contenu.join('\n'))}</blockquote>)
      continue
    }
    // Volet dépliable (réponse cachée) : seule balise HTML comprise, rendue en élément React
    const volet = /^\s*<details[^>]*>\s*(?:<summary>(.*?)<\/summary>)?(.*)$/i.exec(l)
    if (volet) {
      let resume = volet[1]
      const contenu: string[] = volet[2].trim() ? [volet[2]] : []
      i++
      while (i < lignes.length && !/<\/details>/i.test(contenu.at(-1) ?? '')) {
        const s = resume === undefined ? /^\s*<summary>(.*?)<\/summary>(.*)$/i.exec(lignes[i]) : null
        if (s) {
          resume = s[1]
          if (s[2].trim()) contenu.push(s[2])
        } else contenu.push(lignes[i])
        i++
      }
      const k = cle()
      sortie.push(
        <details key={k}>
          <summary>{enLigne(resume ?? 'Voir la réponse', k)}</summary>
          {blocs(contenu.join('\n').replace(/<\/details>/i, ''))}
        </details>
      )
      continue
    }
    const puce = MOTIF_PUCE.exec(l)
    if (puce) {
      const { elements, suivant } = lireListe(lignes, i)
      i = suivant
      const k = cle()
      const rendus = elements.map((el, j) => (
        <li key={j}>
          {enLigne(el[0], `${k}-${j}`)}
          {el.length > 1 && blocs(el.slice(1).join('\n'))}
        </li>
      ))
      sortie.push(/\d/.test(puce[2]) ? <ol key={k} start={parseInt(puce[2], 10)}>{rendus}</ol> : <ul key={k}>{rendus}</ul>)
      continue
    }
    // Paragraphe : jusqu'à la ligne vide ou au prochain bloc
    const contenu: string[] = [l]
    i++
    while (i < lignes.length && lignes[i].trim() && !/^\s*(```|\$\$|\\\[|#{1,4}\s|>|[-*+]\s|\d+[.)]\s|\||<details)/.test(lignes[i])) contenu.push(lignes[i++])
    const k = cle()
    sortie.push(<p key={k}>{enLigne(contenu.join('\n'), k)}</p>)
  }
  return sortie
}

/** Texte de Claude rendu ; mémoïsé : seuls les messages qui changent sont recalculés. */
export const Markdown = memo(function Markdown({ texte }: { texte: string }): React.JSX.Element {
  return <div className="cl-md">{blocs(texte)}</div>
})
