import { useEffect, useRef } from 'react'
import type { MoteurPdf } from './moteur'

const LARGEUR = 116

interface Props {
  moteur: MoteurPdf
  abonnerPage: (rappel: (i: number) => void) => () => void
}

/**
 * Colonne des miniatures. Rendu paresseux : seules les miniatures proches de la zone visible sont dessinées (une à la
 * fois), celles qui s'éloignent libèrent leur canvas. La page courante est marquée sans rendu React.
 */
export function Miniatures({ moteur, abonnerPage }: Props): React.JSX.Element {
  const liste = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const racine = liste.current
    if (!racine) return
    const items = [...racine.querySelectorAll<HTMLElement>('.pdf-miniature')]
    const dessinees = new Set<number>()
    const attente: number[] = []
    let annulerEnCours: (() => void) | null = null
    let enCours = -1

    const suivante = (): void => {
      if (enCours >= 0) return
      const i = attente.shift()
      if (i === undefined) return
      const canvas = items[i]?.querySelector('canvas')
      if (!canvas || dessinees.has(i)) {
        suivante()
        return
      }
      enCours = i
      annulerEnCours = moteur.miniature(i, canvas, LARGEUR, () => {
        dessinees.add(i)
        enCours = -1
        annulerEnCours = null
        suivante()
      })
    }

    const observateur = new IntersectionObserver(
      (entrees) => {
        for (const e of entrees) {
          const i = Number((e.target as HTMLElement).dataset.index)
          if (e.isIntersecting) {
            if (!dessinees.has(i) && !attente.includes(i) && enCours !== i) attente.push(i)
          } else {
            const pos = attente.indexOf(i)
            if (pos >= 0) attente.splice(pos, 1)
            if (enCours === i) {
              annulerEnCours?.()
              enCours = -1
            }
            if (dessinees.has(i)) {
              const c = e.target.querySelector('canvas')
              if (c) {
                c.width = 0
                c.height = 0
              }
              dessinees.delete(i)
            }
          }
        }
        suivante()
      },
      { root: racine, rootMargin: '400px 0px' }
    )
    for (const it of items) observateur.observe(it)

    let actuelle = -1
    const desabonner = abonnerPage((i) => {
      items[actuelle]?.classList.remove('actuelle')
      const it = items[i]
      if (!it) return
      it.classList.add('actuelle')
      actuelle = i
      const haut = it.offsetTop
      if (haut < racine.scrollTop || haut + it.offsetHeight > racine.scrollTop + racine.clientHeight) {
        racine.scrollTop = haut - racine.clientHeight / 2 + it.offsetHeight / 2
      }
    })

    return () => {
      observateur.disconnect()
      annulerEnCours?.()
      desabonner()
    }
  }, [moteur, abonnerPage])

  return (
    <div className="pdf-miniatures" ref={liste} aria-label="Miniatures des pages">
      {Array.from({ length: moteur.nbPages }, (_, i) => {
        const t = moteur.taillePage(i)
        return (
          <button key={i} className="pdf-miniature" data-index={i} onClick={() => moteur.allerPage(i)} title={`Page ${i + 1}`}>
            <span className="pdf-miniature-cadre" style={{ aspectRatio: t ? `${t.largeur} / ${t.hauteur}` : '1 / 1.414' }}>
              <canvas />
            </span>
            <span className="pdf-miniature-numero">{i + 1}</span>
          </button>
        )
      })}
    </div>
  )
}
