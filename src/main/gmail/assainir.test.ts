import { describe, expect, it } from 'vitest'
import { assainirHtml, decoderEntites, lienSur, texteEnHtml } from './assainir'

const propre = (html: string): string => assainirHtml(html).html

/** Aucune trace exécutable dans la sortie (vérification large, insensible à la casse). */
function sansDanger(sortie: string): void {
  const s = sortie.toLowerCase()
  expect(s).not.toMatch(/<script|<iframe|<object|<embed|<svg|<math|<form|<input|<button|<base|<meta|<link|<frame|<template|<textarea/)
  expect(s).not.toMatch(/\son[a-z]+\s*=/)
  expect(s).not.toMatch(/javascript:|vbscript:|data:text|expression\(|-moz-binding|behavior|srcdoc|formaction|xlink/)
}

describe('assainissement HTML : charges XSS classiques', () => {
  const charges = [
    '<script>alert(1)</script>',
    '<SCRIPT SRC=//xss.example/x.js></SCRIPT>',
    '<img src=x onerror=alert(1)>',
    '<img src="javascript:alert(1)">',
    '<IMG SRC=JaVaScRiPt:alert(1)>',
    '<img src=&#106;&#97;&#118;&#97;&#115;&#99;&#114;&#105;&#112;&#116;&#58;alert(1)>',
    '<img src=&#x6A&#x61&#x76&#x61&#x73&#x63&#x72&#x69&#x70&#x74&#x3A;alert(1)>',
    '<a href="jav&#x09;ascript:alert(1)">x</a>',
    '<a href="java&Tab;script&colon;alert(1)">x</a>',
    '<a href=" javascript:alert(1)">x</a>',
    '<a href="vbscript:msgbox(1)">x</a>',
    '<a href="data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==">x</a>',
    '<svg onload=alert(1)><script>alert(1)</script></svg>',
    '<svg><style></svg><img src=x onerror=alert(1)>',
    '<math><mtext><table><mglyph><style><img src=x onerror=alert(1)>',
    '<iframe src="https://evil.example" srcdoc="<script>alert(1)</script>"></iframe>',
    '<object data="javascript:alert(1)"></object><embed src="x.swf">',
    '<body onload=alert(1)>texte</body>',
    '<div style="background:url(javascript:alert(1))">x</div>',
    '<div style="width: expression(alert(1))">x</div>',
    '<div style="behavior: url(x.htc); -moz-binding: url(x.xml#x)">x</div>',
    '<div style="background-image: u\\72l(javascript:alert(1))">x</div>',
    '<style>@import "https://evil.example/x.css"; body { background: url("javascript:alert(1)") }</style>',
    '<style></style><script>alert(1)</script>',
    '<form action="https://evil.example"><input name=p><button formaction="javascript:alert(1)">ok</button></form>',
    '<base href="javascript:alert(1)//"><a href="x">x</a>',
    '<meta http-equiv="refresh" content="0;url=javascript:alert(1)">',
    '<link rel=stylesheet href="https://evil.example/x.css">',
    '<!--<img src="--><img src=x onerror=alert(1)//">',
    '<div title="</div><script>alert(1)</script>">x</div>',
    '<a href="https://ok.example" onclick="alert(1)" onmouseover=alert(1)>x</a>',
    '<details open ontoggle=alert(1)>x</details>',
    '<video><source onerror=alert(1)></video><audio src=x onerror=alert(1)>',
    '<noscript><p title="</noscript><img src=x onerror=alert(1)>"></noscript>',
    '<textarea><script>alert(1)</script></textarea>',
    '<xmp><img src=x onerror=alert(1)></xmp>',
    '<table background="javascript:alert(1)"><td>x</td></table>',
    '<img srcset="x 1x, javascript:alert(1) 2x" src="data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=">',
    '<a xlink:href="javascript:alert(1)">x</a>',
    '<scr<script>ipt>alert(1)</scr</script>ipt>',
    '<<script>script>alert(1)<</script>/script>',
    '<img """><script>alert(1)</script>">',
    '<p style="position:fixed;top:0;left:0;width:100%;height:100%">faux écran</p>'
  ]
  it.each(charges)('neutralise %s', (charge) => {
    sansDanger(propre(charge))
  })

  it('le texte qui ressemble à une balise reste du texte échappé', () => {
    expect(propre('<scr<script>ipt>alert(1)</scr</script>ipt>')).not.toContain('<ipt')
    expect(propre('a < b > c')).toBe('a &lt; b &gt; c')
    expect(propre('&lt;script&gt;alert(1)&lt;/script&gt;')).toBe('&lt;script&gt;alert(1)&lt;/script&gt;')
  })

  it('un attribut qui contient une balise est ré-échappé', () => {
    expect(propre('<div title="</div><script>alert(1)</script>">x</div>')).toBe(
      '<div title="&lt;/div&gt;&lt;script&gt;alert(1)&lt;/script&gt;">x</div>'
    )
  })

  it('position fixed retirée, le reste du style gardé', () => {
    expect(propre('<p style="position:fixed; color: red">x</p>')).toBe('<p style="color: red">x</p>')
  })
})

describe('assainissement HTML : contenu légitime gardé', () => {
  it('garde la mise en forme courante des mails', () => {
    const html =
      '<table width="100%" cellpadding="0" bgcolor="#ffffff"><tr><td align="center" style="font-family: Arial; color:#333">' +
      '<h1>Bonjour</h1><p>Le <b>DS</b> de <i>maths</i> est <u>mardi</u>.</p><ul><li>un</li></ul><br><hr></td></tr></table>'
    expect(propre(html)).toBe(
      '<table width="100%" cellpadding="0" bgcolor="#ffffff"><tr><td align="center" style="font-family: Arial; color: #333">' +
        '<h1>Bonjour</h1><p>Le <b>DS</b> de <i>maths</i> est <u>mardi</u>.</p><ul><li>un</li></ul><br><hr></td></tr></table>'
    )
  })

  it('liens http(s) et mailto gardés, ouverts hors de l’appli', () => {
    expect(propre('<a href="https://lycee.example/devoir?a=1&amp;b=2">lien</a>')).toBe(
      '<a href="https://lycee.example/devoir?a=1&amp;b=2" target="_blank" rel="noopener noreferrer">lien</a>'
    )
    expect(propre('<a href="mailto:prof@lycee.example">écrire</a>')).toContain('href="mailto:prof@lycee.example"')
    expect(propre('<a href="/relatif">x</a>')).toBe('<a>x</a>')
  })

  it('html, head, body, title, commentaires et balises inconnues disparaissent, le texte reste', () => {
    const html = '<!DOCTYPE html><html><head><title>T</title><meta charset="utf-8"></head><body><!-- c --><custom-x>texte</custom-x></body></html>'
    expect(propre(html)).toBe('texte')
  })

  it('bloc <style> filtré et gardé (@media gardé, @import et @font-face retirés)', () => {
    const r = propre(
      '<style>@import url(x.css); @font-face { font-family: X; src: url(https://f.example/x.woff) } ' +
        '.titre { color: #5874a8; font-size: 18px } @media (max-width: 600px) { .col { width: 100% !important } }</style><p class="titre">x</p>'
    )
    expect(r).toContain('.titre { color: #5874a8; font-size: 18px }')
    expect(r).toContain('@media (max-width: 600px)')
    expect(r).toContain('.col { width: 100% !important }')
    expect(r).not.toMatch(/@import|@font-face|woff/)
    expect(r).toContain('<p class="titre">x</p>')
  })

  it('décode les entités des attributs puis les ré-échappe', () => {
    expect(propre('<img alt="&eacute;l&egrave;ve &amp; prof" src="data:image/png;base64,iVBORw0KGgo=">')).toBe(
      '<img alt="élève &amp; prof" src="data:image/png;base64,iVBORw0KGgo=">'
    )
  })
})

describe('images', () => {
  it('images distantes bloquées par défaut et comptées (sans doublon)', () => {
    const r = assainirHtml('<img src="https://t.example/pixel.gif" width="1"><img src="https://t.example/pixel.gif"><img src="http://img.example/logo.png">')
    expect(r.imagesBloquees).toBe(2)
    expect(r.imagesDistantes).toEqual(['https://t.example/pixel.gif', 'http://img.example/logo.png'])
    expect(r.html).not.toContain('t.example')
    expect(r.html).toContain('<img width="1" data-cartable-bloquee="">')
  })

  it('arrière-plans CSS distants bloqués aussi', () => {
    const r = assainirHtml('<td style="background: url(\'https://t.example/fond.jpg\') #fff no-repeat">x</td>')
    expect(r.html).toBe('<td style="background: none #fff no-repeat">x</td>')
    expect(r.imagesBloquees).toBe(1)
  })

  it('« Afficher les images » : les adresses données par le principal (data:) remplacent les images', () => {
    const data = 'data:image/png;base64,iVBORw0KGgo='
    const r = assainirHtml('<img src="https://img.example/logo.png">', { imageDistante: (u) => (u === 'https://img.example/logo.png' ? data : null) })
    expect(r.html).toBe(`<img src="${data}">`)
    expect(r.imagesBloquees).toBe(0)
  })

  it('une réponse qui ne serait pas une image raster est refusée', () => {
    const r = assainirHtml('<img src="https://img.example/x">', { imageDistante: () => 'data:text/html;base64,PHNjcmlwdD4=' })
    expect(r.html).toBe('<img data-cartable-bloquee="">')
  })

  it('images intégrées cid: résolues, SVG et autres data: refusés', () => {
    const data = 'data:image/jpeg;base64,/9j/4AAQ'
    expect(propre('<img src="data:image/svg+xml;base64,PHN2Zz4=">')).toBe('<img>')
    expect(assainirHtml('<img src="cid:logo@lycee">', { imageCid: (c) => (c === 'logo@lycee' ? data : null) }).html).toBe(`<img src="${data}">`)
    expect(propre('<img src="cid:inconnu">')).toBe('<img>')
    expect(propre('<img src="file:///C:/Windows/win.ini">')).toBe('<img>')
  })
})

describe('outils', () => {
  it('decoderEntites : numériques, nommées connues, inconnues laissées', () => {
    expect(decoderEntites('&#233;&#xE9;&eacute;&amp;&inconnue;&constructor;')).toBe('ééé&&inconnue;&constructor;')
    expect(decoderEntites('&#0;&#xD800;')).toBe('\ufffd\ufffd')
  })

  it('lienSur : seulement http(s) et mailto', () => {
    expect(lienSur('https://exemple.fr/a b')).toBe('https://exemple.fr/a b')
    expect(lienSur('  https://exemple.fr\n/x ')).toBe('https://exemple.fr/x')
    expect(lienSur('javascript:alert(1)')).toBeNull()
    expect(lienSur('file:///C:/x')).toBeNull()
    expect(lienSur('https://exemple.fr/\u0001x')).toBeNull()
    expect(lienSur('mailto:a@b.fr')).toBe('mailto:a@b.fr')
  })

  it('texteEnHtml : échappe et rend les liens cliquables (sans la ponctuation finale)', () => {
    const h = texteEnHtml('Voir https://lycee.example/a?b=1&c=2. <b>pas gras</b>')
    expect(h).toContain('<a href="https://lycee.example/a?b=1&amp;c=2">https://lycee.example/a?b=1&amp;c=2</a>. &lt;b&gt;pas gras&lt;/b&gt;')
    const r = propre(h)
    expect(r).toContain('href="https://lycee.example/a?b=1&amp;c=2"')
    expect(r).toContain('&lt;b&gt;pas gras&lt;/b&gt;')
    expect(r).toContain('white-space: pre-wrap')
  })
})
