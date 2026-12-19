/**
 * Bornes de l'intégrale (J5c, demande de Louis du 19/12) : un nombre (« 2,5 »), une expression constante (« pi/2 »),
 * une racine affichée de la fonction étudiée (« x1 », « r1 », « x4 » : x₁, x₂… de l'étude) ou l'infini (« -inf » = −∞,
 * « inf », « +inf », « ∞ » = +∞). Message clair sinon. Logique pure (la lecture des expressions est passée en
 * paramètre) : testée avec vitest.
 */
import type { Integrale } from '../logique/fonctions/contrat'
import { texNombre } from './affichage'
import { lireNombre } from './vue'

/** Borne lue : valeur (±Infinity permis) et écriture LaTeX (« x_{1} », « +\infty », « 2{,}5 »). */
export type Borne = { ok: true; valeur: number; tex: string } | { ok: false; message: string }

const PLUS_INFINI = new Set(['inf', '+inf', '∞', '+∞', 'infini', '+infini'])
const MOINS_INFINI = new Set(['-inf', '-∞', '-infini'])

/**
 * Lit une borne. `racines` : racines affichées de la fonction étudiée (null tant que l'étude n'est pas prête) ;
 * `constante` : lecture d'une expression constante par le moteur (null si ce n'en est pas une) ; `nom` : nom de la
 * fonction étudiée, pour les messages ; `lettre` : « a » ou « b ».
 */
export function lireBorne(
  texte: string,
  racines: readonly number[] | null,
  constante: (texte: string) => number | null,
  nom: string,
  lettre: 'a' | 'b'
): Borne {
  const brut = texte.trim()
  if (brut === '') return { ok: false, message: `Borne ${lettre} vide : saisis un nombre, une racine (« x1 ») ou « inf ».` }
  const t = brut.replace(/\s+/g, '').replace(/−/g, '-').toLowerCase()

  if (PLUS_INFINI.has(t)) return { ok: true, valeur: Infinity, tex: '+\\infty' }
  if (MOINS_INFINI.has(t)) return { ok: true, valeur: -Infinity, tex: '-\\infty' }

  const n = lireNombre(brut)
  if (n !== null) return { ok: true, valeur: n, tex: texNombre(n) }

  // Nom de racine : x1, r1, x_2, x₃…
  const nomme = /^([a-z]+)_?([0-9₀-₉]+)$/.exec(t.replace(/[₀-₉]/g, (c) => String('₀₁₂₃₄₅₆₇₈₉'.indexOf(c))))
  if (nomme) {
    const [, prefixe, chiffres] = nomme
    const i = Number(chiffres)
    if (prefixe !== 'x' && prefixe !== 'r') {
      // Une expression constante comme « e2 » n'existe pas ; on n'essaie donc pas le moteur.
      return { ok: false, message: `Borne ${lettre} : « ${brut} » est un nom inconnu. Écris x1, x2… (racines de ${nom}), -inf, inf ou un nombre.` }
    }
    if (racines === null) return { ok: false, message: `Borne ${lettre} : les racines de ${nom} ne sont pas encore connues.` }
    if (racines.length === 0) return { ok: false, message: `Borne ${lettre} : ${nom} n’a aucune racine affichée, « ${brut} » ne désigne rien.` }
    if (i < 1 || i > racines.length) {
      const liste = racines.length === 1 ? 'x1 seulement' : `x1 à x${racines.length}`
      return { ok: false, message: `Borne ${lettre} : ${nom} a ${racines.length} racine${racines.length > 1 ? 's' : ''} affichée${racines.length > 1 ? 's' : ''} (${liste}), « ${brut} » n’existe pas.` }
    }
    return { ok: true, valeur: racines[i - 1], tex: `x_{${i}}` }
  }

  const c = constante(brut)
  if (c !== null && Number.isFinite(c)) return { ok: true, valeur: c, tex: texNombre(c) }
  return { ok: false, message: `Borne ${lettre} illisible : saisis un nombre (« 2,5 », « pi/2 »), une racine (« x1 ») ou « -inf » / « inf ».` }
}

/** Calcul de l'intégrale vu par le panneau. */
export type CalculIntegrale =
  | { etat: 'inactive' }
  | { etat: 'bornes'; message: string }
  | { etat: 'calcul'; a: number; b: number; texA: string; texB: string; r: Integrale }
  | { etat: 'panne'; message: string }

/**
 * Intégrale de a à b par `integrer` (qui accepte a = −∞ et b = +∞). Bornes infinies « à l'envers » (a = +∞ ou
 * b = −∞) : ∫ₐᵇ = −∫ᵇₐ, calculée dans le bon sens puis changée de signe.
 */
export function integrerEntre(a: number, b: number, integrer: (a: number, b: number) => Integrale): Integrale {
  if (a === Infinity || b === -Infinity) {
    const r = integrer(b, a)
    return r.ok ? { ok: true, valeur: -r.valeur, erreur: r.erreur } : r
  }
  return integrer(a, b)
}

/**
 * Calcul complet à partir des saisies : lecture des deux bornes (message de la première fautive), refus de deux fois
 * le même infini, appel protégé de `integrer` (une exception devient une panne lisible).
 */
export function calculerIntegrale(
  texteA: string,
  texteB: string,
  racines: readonly number[] | null,
  constante: (texte: string) => number | null,
  nom: string,
  integrer: (a: number, b: number) => Integrale,
  messageErreur: (e: unknown) => string
): CalculIntegrale {
  const a = lireBorne(texteA, racines, constante, nom, 'a')
  if (!a.ok) return { etat: 'bornes', message: a.message }
  const b = lireBorne(texteB, racines, constante, nom, 'b')
  if (!b.ok) return { etat: 'bornes', message: b.message }
  if (!Number.isFinite(a.valeur) && a.valeur === b.valeur) return { etat: 'bornes', message: 'Les deux bornes sont le même infini : choisis deux bornes différentes.' }
  try {
    return { etat: 'calcul', a: a.valeur, b: b.valeur, texA: a.tex, texB: b.tex, r: integrerEntre(a.valeur, b.valeur, integrer) }
  } catch (e) {
    return { etat: 'panne', message: messageErreur(e) }
  }
}
