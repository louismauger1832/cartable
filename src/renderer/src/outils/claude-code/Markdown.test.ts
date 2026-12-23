import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Markdown } from './Markdown'
import { lireQuiz } from './Quiz'

const html = (t: string): string => renderToStaticMarkup(createElement(Markdown, { texte: t }))

describe('Markdown de Claude', () => {
  it('sous-listes, liste numérotée reprise après un bloc, élément sur plusieurs lignes', () => {
    expect(html('- a\n  - a1\n  - a2\n- b')).toContain('<ul><li>a<ul><li>a1</li><li>a2</li></ul></li><li>b</li></ul>')
    expect(html('1. un\n   - x\n\n2. deux')).toContain('<ol start="1"><li>un<ul><li>x</li></ul></li><li>deux</li></ol>')
    expect(html('1. un\n\ntexte\n\n2. deux')).toContain('<ol start="2"><li>deux</li></ol>')
    expect(html('- a\n\nfin')).toContain('<ul><li>a</li></ul><p>fin</p>')
  })
  it('volet dépliable ; aucune autre balise interprétée', () => {
    expect(html('<details><summary>Réponse</summary>\n\n- **62** hôtes\n\n</details>\nsuite')).toContain('<details><summary>Réponse</summary><ul><li><strong>62</strong> hôtes</li></ul></details><p>suite</p>')
    expect(html('<details>\n<summary>R</summary>\n42')).toContain('<details><summary>R</summary><p>42</p></details>')
    expect(html('<img src=x onerror=alert(1)>')).not.toContain('<img')
  })
  it('quiz : questions valides seulement, null si incomplet', () => {
    expect(lireQuiz('[{"question":"Q","choix":["a","b"],"bonne":1,"explication":""},{"question":"Z","choix":["a","b"],"bonne":9}]')).toHaveLength(1)
    expect(lireQuiz('[{"question":')).toBeNull()
  })
})
