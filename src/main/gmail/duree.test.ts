import { describe, expect, it } from 'vitest'
import { TAILLE_MAX_IMAGES_ECRITES, assainirHtml, lienSur, texteEnHtml } from './assainir'
import { analyserAdresse, analyserListeAdresses, analyserMessage, decoderMotsEncodes, nomFichierSur, parametre } from './mime'
import { resumerFil } from './fils'

/**
 * Ce code tourne dans le processus principal : un mail piégé ne doit jamais figer Cartable (verdict v1, correction 1).
 * Avant correction : 29 s pour 320 Ko de « url( », 65 s pour « url( » suivi d'espaces, 13 s pour 160 Ko d'adresse.
 */
// 1,5 s : les régressions visées prenaient 13 à 65 s ; 500 ms échouait sous charge sur le PC du lycée (tests en parallèle).
const LIMITE_MS = 1500
const Ko = 1024
const jusqua = (motif: string, taille: number): string => motif.repeat(Math.ceil(taille / motif.length)).slice(0, taille)

function duree(fn: () => unknown): number {
  const debut = performance.now()
  fn()
  return performance.now() - debut
}

// Chronométré : rejoué jusqu'à 2 fois si le PC est chargé (tests en parallèle), une vraie régression échoue toujours.
describe('durée : charges à coût quadratique', { retry: 2 }, () => {
  const html: Record<string, (n: number) => string> = {
    'style url(url(url(': (n) => `<div style="background:${jusqua('url(', n)}">x</div>`,
    'style url( + espaces': (n) => `<div style="background:url(${' '.repeat(n)}x">x</div>`,
    'style url + espaces': (n) => `<div style="background:${jusqua('url ', n)}">x</div>`,
    'style url("…" sans fin': (n) => `<div style='background:${jusqua('url("a" ', n)}'>x</div>`,
    'style, guillemets alternés': (n) => `<div style='content:${jusqua('"a"', n)}'>x</div>`,
    'style, déclarations vides': (n) => `<div style="${jusqua('a:b;', n)}">x</div>`,
    'feuille url(url(': (n) => `<style>a{background:${jusqua('url(', n)}}</style>`,
    'feuille @x{}': (n) => `<style>${jusqua('@x{}', n)}</style>`,
    'feuille @x;': (n) => `<style>${jusqua('@x;', n)}</style>`,
    'feuille a{}': (n) => `<style>${jusqua('a{}', n)}</style>`,
    'feuille {{{{': (n) => `<style>${jusqua('{', n)}</style>`,
    'feuille @media imbriqués': (n) => `<style>${jusqua('@media print{', n)}</style>`,
    'feuille /*': (n) => `<style>${jusqua('/*', n)}</style>`,
    'balises <style> répétées': (n) => jusqua('<style>a{b:c}</style>', n),
    'href, espaces au milieu': (n) => `<a href="https://a${' '.repeat(n)}b">x</a>`,
    'src, espaces au milieu': (n) => `<img src="https://a${' '.repeat(n)}b">`,
    'chevrons <<<<': (n) => jusqua('<', n),
    'commentaires <!--': (n) => jusqua('<!--', n),
    'balises fermantes </title': (n) => `<title>${jusqua('</titl', n)}`,
    'attributs': (n) => `<a ${jusqua('a ', n)}>x</a>`,
    'attributs =': (n) => `<a ${jusqua('=', n)}>x</a>`,
    'entités &': (n) => `<a title="${jusqua('&a', n)}">x</a>`,
    'svg imbriqués': (n) => jusqua('<svg>', n),
    'images distantes': (n) => jusqua('<img src="https://a.example/1">', n)
  }
  for (const [nom, fabriquer] of Object.entries(html)) {
    it.each([80 * Ko, 320 * Ko, 1024 * Ko])(`${nom} : %i octets`, (n) => {
      const source = fabriquer(n)
      expect(duree(() => assainirHtml(source))).toBeLessThan(LIMITE_MS)
    })
  }

  it('mail texte : un lien suivi d’une longue ponctuation', () => {
    expect(duree(() => texteEnHtml(`https://a.example${'.'.repeat(1024 * Ko)}`))).toBeLessThan(LIMITE_MS)
    expect(duree(() => lienSur(`https://a${' '.repeat(1024 * Ko)}b`))).toBeLessThan(LIMITE_MS)
  })

  it('en-têtes : adresses, objet, nom de pièce jointe', () => {
    const espaces = ' '.repeat(1024 * Ko)
    const charges = [espaces, `${espaces}x`, `a${espaces}<b`, jusqua('<', 1024 * Ko), jusqua('"', 1024 * Ko), jusqua('a,', 1024 * Ko), jusqua('=?u?q?', 1024 * Ko), `=?u?q?a?=${espaces}b`, jusqua(';a', 1024 * Ko), jusqua('\\', 1024 * Ko)]
    for (const c of charges) {
      const fil = { id: 'abcdef12', messages: [{ id: 'abcdef12', payload: { headers: [{ name: 'From', value: c }, { name: 'Subject', value: c }] } }] }
      expect(duree(() => analyserAdresse(c))).toBeLessThan(LIMITE_MS)
      expect(duree(() => analyserListeAdresses(c))).toBeLessThan(LIMITE_MS)
      expect(duree(() => decoderMotsEncodes(c.slice(0, 4000)))).toBeLessThan(LIMITE_MS)
      expect(duree(() => parametre(c, 'charset'))).toBeLessThan(LIMITE_MS)
      expect(duree(() => nomFichierSur(c))).toBeLessThan(LIMITE_MS)
      expect(duree(() => resumerFil(fil, null))).toBeLessThan(LIMITE_MS)
      expect(duree(() => analyserMessage({ partId: '1', mimeType: 'application/pdf', filename: c, body: { attachmentId: 'a' } }))).toBeLessThan(LIMITE_MS)
    }
  })
})

describe('tailles bornées', () => {
  it('une grosse image répétée mille fois ne sature pas la mémoire', () => {
    const image = `data:image/png;base64,${'A'.repeat(1024 * Ko)}`
    const r = assainirHtml('<img src="cid:a">'.repeat(1000), { imageCid: () => image })
    expect(r.html.length).toBeLessThan(TAILLE_MAX_IMAGES_ECRITES + 100 * Ko)
  })

  it('un nom démesuré ne cache pas la vraie adresse de l’expéditeur', () => {
    const p = analyserAdresse(`"prof@lycee.example"${' '.repeat(5000)}<pirate@mal.example>`)
    expect(p).toEqual({ nom: 'prof@lycee.example', adresse: 'pirate@mal.example' })
    expect(analyserAdresse('x'.repeat(5000)).adresse).toHaveLength(1000)
  })
})
