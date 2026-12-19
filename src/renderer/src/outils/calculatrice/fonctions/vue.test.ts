import { describe, expect, it } from 'vitest'
import {
  bornes,
  contourAire,
  deplacer,
  echantillonnerSecours,
  ECHELLE_MAX,
  facteurMolette,
  formaterGraduation,
  graduations,
  intervalleAire,
  lireNombre,
  net,
  pasPourEchelle,
  pasRond,
  placerEtiquette,
  polylignes,
  scientifique,
  subdivisions,
  versEcranX,
  versEcranY,
  versMondeX,
  versMondeY,
  vueRecentree,
  zoomer,
  type Vue
} from './vue'

const L = 800
const H = 600

describe('passage monde ↔ écran', () => {
  const v: Vue = { cx: 1, cy: -2, ux: 50, uy: 25 }
  it('le centre de la vue est au centre de l’écran', () => {
    expect(versEcranX(v, 1, L)).toBe(400)
    expect(versEcranY(v, -2, H)).toBe(300)
  })
  it('y monte vers le haut de l’écran', () => {
    expect(versEcranY(v, -1, H)).toBe(275)
  })
  it('aller-retour exact', () => {
    for (const px of [0, 13.5, 400, 799]) expect(versEcranX(v, versMondeX(v, px, L), L)).toBeCloseTo(px, 9)
    for (const py of [0, 77, 599]) expect(versEcranY(v, versMondeY(v, py, H), H)).toBeCloseTo(py, 9)
  })
  it('bornes visibles', () => {
    expect(bornes(v, L, H)).toEqual({ xMin: -7, xMax: 9, yMin: -14, yMax: 10 })
  })
  it('vue recentrée : x de −10 à 10, origine au centre, même échelle en y', () => {
    const r = vueRecentree(L)
    const b = bornes(r, L, H)
    expect(b.xMin).toBe(-10)
    expect(b.xMax).toBe(10)
    expect(r.ux).toBe(r.uy)
    expect(b.yMin).toBe(-b.yMax)
  })
})

describe('zoom centré sur le curseur', () => {
  const v = vueRecentree(L)
  it('le point sous le curseur ne bouge pas', () => {
    const px = 613
    const py = 121
    const wx = versMondeX(v, px, L)
    const wy = versMondeY(v, py, H)
    const z = zoomer(v, 1.7, px, py, L, H)
    expect(versMondeX(z, px, L)).toBeCloseTo(wx, 9)
    expect(versMondeY(z, py, H)).toBeCloseTo(wy, 9)
    expect(z.ux).toBeCloseTo(v.ux * 1.7, 9)
  })
  it('zoom puis dézoom au même endroit : retour à la vue de départ', () => {
    const z = zoomer(zoomer(v, 3, 100, 500, L, H), 1 / 3, 100, 500, L, H)
    expect(z.cx).toBeCloseTo(v.cx, 9)
    expect(z.cy).toBeCloseTo(v.cy, 9)
    expect(z.ux).toBeCloseTo(v.ux, 9)
  })
  it('un seul axe', () => {
    const zx = zoomer(v, 2, 200, 200, L, H, 'x')
    expect(zx.ux).toBe(v.ux * 2)
    expect(zx.uy).toBe(v.uy)
    const zy = zoomer(v, 2, 200, 200, L, H, 'y')
    expect(zy.ux).toBe(v.ux)
    expect(zy.uy).toBe(v.uy * 2)
  })
  it('échelle bornée et facteur absurde ignoré', () => {
    expect(zoomer(v, 1e30, 0, 0, L, H).ux).toBe(ECHELLE_MAX)
    expect(zoomer(v, NaN, 0, 0, L, H)).toBe(v)
    expect(zoomer(v, -2, 0, 0, L, H)).toBe(v)
  })
  it('molette : vers le haut rapproche, symétrique, bornée', () => {
    expect(facteurMolette(-100)).toBeGreaterThan(1)
    expect(facteurMolette(100)).toBeLessThan(1)
    expect(facteurMolette(100) * facteurMolette(-100)).toBeCloseTo(1, 12)
    expect(facteurMolette(3, 1)).toBeCloseTo(facteurMolette(48), 12)
    expect(facteurMolette(1e6)).toBe(facteurMolette(400))
  })
})

describe('déplacement au glisser', () => {
  it('le plan suit la souris', () => {
    const v = vueRecentree(L)
    const d = deplacer(v, 40, -40)
    // Le point qui était en (400, 300) est maintenant en (440, 260).
    expect(versEcranX(d, versMondeX(v, 400, L), L)).toBeCloseTo(440, 9)
    expect(versEcranY(d, versMondeY(v, 300, H), H)).toBeCloseTo(260, 9)
  })
})

describe('graduations rondes', () => {
  it('pas 1, 2, 5 × 10ᵏ', () => {
    expect(pasRond(0.7)).toBe(1)
    expect(pasRond(1)).toBe(1)
    expect(pasRond(1.3)).toBe(2)
    expect(pasRond(3)).toBe(5)
    expect(pasRond(7)).toBe(10)
    expect(pasRond(0.013)).toBe(0.02)
    expect(pasRond(0.0004)).toBe(0.0005)
    expect(pasRond(2500)).toBe(5000)
    expect(pasRond(0)).toBe(1)
    expect(pasRond(NaN)).toBe(1)
  })
  it('espacement d’au moins 64 px', () => {
    for (const u of [0.003, 0.7, 13, 40, 333, 12345]) {
      const pas = pasPourEchelle(u)
      expect(pas * u).toBeGreaterThanOrEqual(64 - 1e-9)
      expect(pas * u).toBeLessThan(64 * 2.5 + 1e-9)
    }
  })
  it('subdivisions de la grille fine', () => {
    expect(subdivisions(1)).toBe(5)
    expect(subdivisions(0.2)).toBe(4)
    expect(subdivisions(50)).toBe(5)
  })
  it('multiples exacts, sans dérive flottante', () => {
    expect(graduations(-0.25, 0.65, 0.1)).toEqual([-0.2, -0.1, 0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6])
    expect(graduations(0.3, 0.3, 0.1)).toEqual([0.3])
    expect(graduations(-10, 10, 5)).toEqual([-10, -5, 0, 5, 10])
    expect(graduations(5, 1, 1)).toEqual([])
    expect(graduations(0, 1e9, 1)).toEqual([])
  })
  it('texte des graduations à la française', () => {
    expect(formaterGraduation(0.30000000000000004, 0.1)).toBe('0,3')
    expect(formaterGraduation(-2, 1)).toBe('−2')
    expect(formaterGraduation(-0.5, 0.5)).toBe('−0,5')
    expect(formaterGraduation(1e-17, 0.1)).toBe('0')
    expect(formaterGraduation(0.04, 0.02)).toBe('0,04')
    expect(formaterGraduation(2000, 1000)).toBe('2000')
    expect(formaterGraduation(3e6, 1e6)).toBe('3×10⁶')
    expect(formaterGraduation(-2e-5, 1e-5)).toBe('−2×10⁻⁵')
  })
  it('écriture scientifique', () => {
    expect(scientifique(1e-7)).toBe('10⁻⁷')
    expect(scientifique(-1e12)).toBe('−10¹²')
    expect(scientifique(2.5e-7)).toBe('2,5×10⁻⁷')
  })
})

describe('tracés', () => {
  const v = vueRecentree(L) // 40 px par unité
  it('coupure sur NaN', () => {
    const p = [-2, 1, -1, 1, 0, NaN, 1, 1, 2, 1]
    const t = polylignes(p, v, L, H)
    expect(t).toHaveLength(2)
    expect(t[0]).toEqual([320, 260, 360, 260])
    expect(t[1]).toEqual([440, 260, 480, 260])
  })
  it('un point isolé ne fait pas de trait', () => {
    expect(polylignes([0, 0, 1, NaN], v, L, H)).toEqual([])
  })
  it('asymptote verticale entre deux échantillons : 1/x coupé en deux', () => {
    const p = echantillonnerSecours((x) => 1 / x, -10, 10, 400) // 0 n'est pas échantillonné
    const t = polylignes(p, v, L, H)
    expect(t).toHaveLength(2)
  })
  it('une courbe raide mais continue n’est pas coupée', () => {
    const p = echantillonnerSecours((x) => 3 * x, -10, 10, 101)
    expect(polylignes(p, v, L, H)).toHaveLength(1)
  })
  it('ordonnées bornées loin de l’écran', () => {
    const t = polylignes([0, 1e300, 0.1, 1e300], v, L, H)
    expect(t[0][1]).toBe(-10 * H)
  })
  it('échantillonnage de secours : NaN hors domaine et exceptions', () => {
    const p = echantillonnerSecours((x) => {
      if (x > 0.5) throw new Error('boum')
      return Math.sqrt(x)
    }, -1, 1, 3)
    expect(Array.from(p)).toEqual([-1, NaN, 0, 0, 1, NaN])
  })
})

describe('aire de l’intégrale', () => {
  const v = vueRecentree(L)
  it('contour fermé sur l’axe, a et b dans n’importe quel ordre', () => {
    const c = contourAire((x) => x, 2, 0, v, L, H)
    expect(c.slice(0, 2)).toEqual([400, 300])
    expect(c.slice(-2)).toEqual([480, 300])
    // Le dernier point de la courbe est (2, 2) → (480, 220).
    expect(c.slice(-4, -2)).toEqual([480, 220])
  })
  it('points non définis posés sur l’axe', () => {
    const c = contourAire(() => NaN, 0, 1, v, L, H)
    for (let i = 1; i < c.length; i += 2) expect(c[i]).toBe(300)
  })
})

describe('divers', () => {
  it('trait net au pixel physique', () => {
    expect(net(10.2, 1)).toBe(10.5)
    expect(net(10.2, 2)).toBe(10.25)
    expect(net(10, 1.5)).toBeCloseTo(10.333333, 5)
  })
  it('lecture des bornes à la française', () => {
    expect(lireNombre('2,5')).toBe(2.5)
    expect(lireNombre(' −3 ')).toBe(-3)
    expect(lireNombre('1e-3')).toBe(0.001)
    expect(lireNombre('.5')).toBe(0.5)
    expect(lireNombre('pi')).toBeNull()
    expect(lireNombre('')).toBeNull()
    expect(lireNombre('1,2,3')).toBeNull()
  })
})

describe('étiquettes des graduations jamais coupées (v3)', () => {
  it('au milieu : centrée', () => {
    expect(placerEtiquette(400, 20, 800)).toBe(390)
  })
  it('au bord gauche (« −10 » en x = 0) : décalée vers l’intérieur, entière', () => {
    expect(placerEtiquette(0, 22, 1180)).toBe(3)
  })
  it('au bord droit (« 10 » en x = largeur) : décalée vers l’intérieur, entière', () => {
    const debut = placerEtiquette(1180, 14, 1180)
    expect(debut).toBe(1163)
    expect((debut ?? 0) + 14).toBeLessThanOrEqual(1180 - 3)
  })
  it('en haut et en bas pour l’axe des y', () => {
    expect(placerEtiquette(1, 13, 600)).toBe(3)
    expect(placerEtiquette(599, 13, 600)).toBe(584)
  })
  it('trop large pour la zone : non écrite', () => {
    expect(placerEtiquette(10, 30, 32)).toBeNull()
    expect(placerEtiquette(NaN, 10, 800)).toBeNull()
  })
})
describe('aire rognée à la fenêtre (J5c, bornes infinies)', () => {
  // Fenêtre visible : x de −10 à 10 ; zone dessinée : une largeur de plus de chaque côté, [−30 ; 30].
  it('borne infinie remplacée par le bord de la zone', () => {
    expect(intervalleAire(0, Infinity, -10, 10)).toEqual([0, 30])
    expect(intervalleAire(-Infinity, 0, -10, 10)).toEqual([-30, 0])
    expect(intervalleAire(-Infinity, Infinity, -10, 10)).toEqual([-30, 30])
    expect(intervalleAire(Infinity, 2, -10, 10)).toEqual([2, 30])
  })
  it('bornes finies inchangées, dans un sens ou l’autre', () => {
    expect(intervalleAire(1, 3, -10, 10)).toEqual([1, 3])
    expect(intervalleAire(3, 1, -10, 10)).toEqual([1, 3])
  })
  it('rien de visible, vide ou NaN : null', () => {
    expect(intervalleAire(100, Infinity, -10, 10)).toBeNull()
    expect(intervalleAire(-Infinity, -100, -10, 10)).toBeNull()
    expect(intervalleAire(2, 2, -10, 10)).toBeNull()
    expect(intervalleAire(NaN, 2, -10, 10)).toBeNull()
  })
})
