import { describe, expect, it } from 'vitest'
import { CONTENEUR, HAUTEUR_MAX, MAX_CHANGEMENTS, SuiviHauteur, contenuOmbre, documentMail } from './cadre'

/** Style en ligne de la première balise `nom`. */
const style = (html: string, nom: string): string => new RegExp(`<${nom} style="([^"]*)"`).exec(html)?.[1] ?? ''

describe('document du cadre', () => {
  it('html, body et conteneur : hauteur hors de portée du mail (en ligne, !important)', () => {
    const d = documentMail('<style>html,body{height:100% !important}</style><p>x</p>', 'clair')
    for (const nom of ['html', 'body', CONTENEUR]) {
      const s = style(d, nom)
      for (const regle of ['height:auto', 'min-height:0', 'max-height:none', 'margin:0', 'zoom:1']) expect(s).toContain(`${regle}!important`)
      expect(s.split(';').every((r) => r.endsWith('!important'))).toBe(true)
    }
    expect(style(d, 'body')).toContain('padding:0!important')
    expect(style(d, CONTENEUR)).toContain('display:flow-root!important')
  })

  it('le mail est dans un conteneur qu’un </div> en trop ne peut pas refermer', () => {
    expect(CONTENEUR).toContain('-')
    expect(documentMail('a</div>b', 'sombre')).toContain(`>a</div>b</${CONTENEUR}></body>`)
    expect(contenuOmbre('a</div>b', 'clair')).toMatch(new RegExp(`<${CONTENEUR} style="[^"]*">a</div>b</${CONTENEUR}>$`))
  })

  it('la racine d’ombre ne contient pas la protection de l’appli (voir src/main/gmail/css.test.ts)', () => {
    expect(contenuOmbre('x', 'clair')).not.toContain(':host')
  })
})

describe('hauteur du cadre', () => {
  it('suit le contenu, arrondie au-dessus, sans répéter une même hauteur', () => {
    const s = new SuiviHauteur()
    expect(s.mesurer(300.2, 800)).toEqual({ hauteur: 301, defiler: false })
    expect(s.mesurer(300.4, 800)).toBeNull()
    expect(s.mesurer(120, 800)).toEqual({ hauteur: 120, defiler: false })
  })

  it('plafonnée, avec défilement au-delà', () => {
    expect(new SuiviHauteur().mesurer(1_000_000, 800)).toEqual({ hauteur: HAUTEUR_MAX, defiler: true })
  })

  it('contenu qui grandit avec le cadre, ou qui oscille : figé, jamais sans fin', () => {
    for (const contenu of [(h: number) => h + 36, (h: number) => (h > 200 ? 100 : 300)]) {
      const s = new SuiviHauteur()
      let hauteur = 120
      let applications = 0
      let defiler = false
      for (let image = 0; image < 10_000; image++) {
        const r = s.mesurer(contenu(hauteur), 800)
        if (!r) break
        applications++
        ;({ hauteur, defiler } = r)
      }
      expect(applications).toBe(MAX_CHANGEMENTS + 1)
      expect(defiler).toBe(true)
      expect(hauteur).toBeLessThan(2000)
    }
  })

  it('une nouvelle largeur (fenêtre redimensionnée, PDF ouvert) relance le suivi', () => {
    const s = new SuiviHauteur()
    for (let i = 0; i < 200; i++) expect(s.mesurer(1000 + i, 800 - i)).not.toBeNull()
    for (let i = 0; i < 200; i++) s.mesurer(i, 500)
    expect(s.mesurer(700, 500)).toBeNull()
    expect(s.mesurer(700, 501)).toEqual({ hauteur: 700, defiler: false })
  })
})
