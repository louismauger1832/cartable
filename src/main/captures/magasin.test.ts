import { describe, expect, it } from 'vitest'
import { estIdCapture, type DemandeCapture } from '../../shared/captures'
import { MagasinCaptures } from './magasin'

const demande = (google = true): DemandeCapture => ({
  png: new Uint8Array([1, 2, 3]),
  largeur: 10,
  hauteur: 5,
  largeurCss: 50,
  hauteurCss: 25,
  nomPdf: 'Cours.pdf',
  page: 2,
  google,
  lecteur: { x: 0, y: 0, width: 100, height: 100 }
})

describe('MagasinCaptures', () => {
  it('identifiants opaques (UUID v4), uniques, titre construit', () => {
    const m = new MagasinCaptures(10)
    const a = m.ajouter(demande())!
    const b = m.ajouter(demande())!
    expect(estIdCapture(a.id)).toBe(true)
    expect(a.id).not.toBe(b.id)
    expect(a.titre).toBe('Cours.pdf · page 2')
    expect(a.epinglee).toBe(true)
  })

  it('seule la fenêtre liée lit sa capture', () => {
    const m = new MagasinCaptures(10)
    const a = m.ajouter(demande())!
    expect(m.pour(a.id, 7)).toBeNull() // pas encore liée
    m.lier(a.id, 7)
    expect(m.pour(a.id, 7)).toBe(a)
    expect(m.pour(a.id, 8)).toBeNull()
    expect(m.pour('inconnu', 7)).toBeNull()
    expect(m.pour(42, 7)).toBeNull()
  })

  it('nombre de captures borné', () => {
    const m = new MagasinCaptures(2)
    expect(m.ajouter(demande())).not.toBeNull()
    expect(m.ajouter(demande())).not.toBeNull()
    expect(m.plein()).toBe(true)
    expect(m.ajouter(demande())).toBeNull()
  })

  it('retirer oublie l’image ; la liste Google ne garde que les PDF Google', () => {
    const m = new MagasinCaptures(10)
    const g = m.ajouter(demande(true))!
    const n = m.ajouter(demande(false))!
    expect(m.google()).toEqual([g.id])
    m.retirer(g.id)
    expect(g.png.byteLength).toBe(0)
    expect(m.ids()).toEqual([n.id])
    expect(m.google()).toEqual([])
    m.retirer('absent') // sans erreur
    expect(m.taille).toBe(1)
  })
})
