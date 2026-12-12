import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { assainirHtml } from './assainir'

const feuille = (css: string): string => assainirHtml(`<style>${css}</style>`).html
const style = (css: string): string => /style="([^"]*)"/.exec(assainirHtml(`<p style="${css}">x</p>`).html)?.[1] ?? ''

describe('le mail ne peut pas sortir de son cadre (repli Shadow DOM)', () => {
  it('la protection est sur .gm-corps, hors de la racine d’ombre ; le cadre n’autorise aucun script', () => {
    const lire = (f: string): string => readFileSync(new URL(`../../renderer/src/components/gmail/${f}`, import.meta.url), 'utf-8')
    const regle = /\.gm-corps \{([^}]*)\}/.exec(lire('gmail.css'))?.[1]
    expect(regle).toContain('contain: layout paint')
    expect(regle).toContain('overflow: hidden')
    expect(lire('CorpsMail.tsx').match(/^\s*sandbox=.*$/gm)?.map((l) => l.trim())).toEqual(['sandbox="allow-same-origin"'])
  })

  it.each([
    ':host{contain:none;overflow:visible}',
    ':HOST { display: block }',
    ':host(.x) p{color:red}',
    ':host-context(body){color:red}',
    'a:is(:host){color:red}',
    'p, :host{color:red}',
    '::slotted(*){color:red}',
    '::part(x){color:red}',
    '@media screen{:host{color:red}}',
    '@media screen{@media print{::slotted(p){color:red}}}',
    ':ho/**/st{color:red}:host{color:red}'
  ])('%s', (css) => {
    expect(feuille(css)).not.toMatch(/:host|::slotted|::part/i)
  })

  it.each(['fixed', 'sticky', 'FIXED !important', '-webkit-sticky', 'var(--x, fixed)', 'attr(title type(*))', 'env(x)', 'fi/**/xed', 'f\\69xed', 'inherit fixed'])(
    'position: %s refusée',
    (v) => {
      expect(style(`position:${v};color:red`)).toBe('color: red')
      expect(feuille(`@media screen{p{position:${v};color:red}}`)).not.toContain('position')
    }
  )

  it('positions normales gardées', () => {
    expect(style('position:relative')).toBe('position: relative')
    expect(style('position:absolute !important')).toBe('position: absolute !important')
  })
})

describe('la hauteur du mail ne dépend pas de celle du cadre', () => {
  it.each(['100vh', '100VH', '50dvh', '50svh', '50lvh', '10vmin', '10vmax', '3vb', '3vi', '100cqh', '5cqmin', 'calc(100vh - 20px)', 'max(1px,.5vh)', 'attr(title type(*))'])(
    'min-height: %s refusée',
    (v) => {
      expect(style(`min-height:${v};color:red`)).toBe('color: red')
      expect(feuille(`p{min-height:${v};color:red}`)).toContain('p { color: red }')
    }
  )

  it('@media lié à la hauteur supprimé, à la largeur gardé ; vw gardé', () => {
    for (const c of ['(min-height:200px)', '(height > 300px)', '(orientation:landscape)', '(min-aspect-ratio:1/1)', '(min-width:50vh)']) {
      expect(feuille(`@media ${c}{p{color:red}}`)).toBe('')
    }
    expect(feuille('@media (max-width:600px){p{color:red}}')).toContain('@media (max-width:600px)')
    expect(style('width:50vw')).toBe('width: 50vw')
  })

  it('une adresse data: qui contient « 3vh » par hasard reste affichée', () => {
    expect(assainirHtml("<p style=\"background:url('data:image/png;base64,AA3vh/AA')\">x</p>").html).toContain('AA3vh/AA')
  })
})

describe('guillemets : aucun morceau laissé ouvert', () => {
  it('sélecteur, condition ou valeur aux guillemets non refermés : refusé', () => {
    // Le premier guillemet, recopié, ferait lire « , :host » hors de la chaîne par le navigateur.
    expect(feuille(`a" { color: red } p { content: ", :host" }`)).toBe('<style>\np { content: ", :host" }\n</style>\n')
    expect(feuille(`@media (x") { p { color: red } }`)).toBe('')
    expect(style(`font-family:'Arial;color:red`)).toBe('')
    expect(feuille('p{content:"a\nb"}')).toBe('')
    expect(feuille('a[title="x"]{color:red}')).toContain('a[title="x"] { color: red }')
  })

  it('url() : toutes les écritures valables, et rien d’autre', () => {
    const data = 'data:image/png;base64,AAAA'
    const r = (v: string): string => /style="([^"]*)"/.exec(assainirHtml(`<p style='background:${v}'>x</p>`).html)?.[1].replace(/&quot;/g, '"') ?? ''
    expect(r(`url(${data})`)).toBe(`background: url("${data}")`)
    expect(r(`URL( "${data}" ) no-repeat, url(${data})`)).toBe(`background: url("${data}") no-repeat, url("${data}")`)
    expect(r('#fff url(https://t.example/a.png) center')).toBe('background: #fff none center')
    for (const v of ['url(url(x))', 'url(a b)', 'url("a" b)', 'url(', 'xurl(a)', 'url("a', 'image-set("a" 1x)', 'src("a")']) expect(r(v)).toBe('')
  })
})
