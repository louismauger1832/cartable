import { memo } from 'react'

interface BitProps {
  index: number
  allume: boolean
  disponible: boolean
  surBascule: (index: number) => void
}

/** Un bit cliquable. Mémoïsé : seul un bit dont l'état change est redessiné. */
const Bit = memo(function Bit({ index, allume, disponible, surBascule }: BitProps): React.JSX.Element {
  return (
    <button
      type="button"
      className={`bit${allume ? ' allume' : ''}`}
      disabled={!disponible}
      onClick={() => surBascule(index)}
      title={`Bit ${index}`}
      aria-label={`Bit ${index} : ${allume ? '1' : '0'}`}
      aria-pressed={allume}
    >
      {allume ? '1' : '0'}
    </button>
  )
})

interface Props {
  /** Motif de bits non signé de la valeur affichée. */
  motif: bigint
  /** Nombre de bits de la taille de mot courante. */
  bits: number
  surBascule: (index: number) => void
}

/**
 * Clavier de bits façon Windows : 64 bits en 4 lignes de 16, groupés par 4, numérotés de 63 à 0.
 * Les bits au-delà de la taille de mot sont grisés. Mémoïsé (un bigint se compare par valeur) : rien n'est
 * redessiné tant que le motif et la taille ne changent pas, et seul un bit modifié l'est ensuite.
 */
export const ClavierBits = memo(function ClavierBits({ motif, bits, surBascule }: Props): React.JSX.Element {
  return (
    <div className="bits" role="group" aria-label="Clavier de bits">
      {[3, 2, 1, 0].map((ligne) => (
        <div className="bits-ligne" key={ligne}>
          {[3, 2, 1, 0].map((g) => {
            const haut = ligne * 16 + g * 4 + 3
            return (
              <div className={`bits-groupe${haut - 3 >= bits ? ' hors' : ''}`} key={g}>
                <div className="bits-chiffres">
                  {[0, 1, 2, 3].map((k) => {
                    const i = haut - k
                    return <Bit key={i} index={i} allume={((motif >> BigInt(i)) & 1n) === 1n} disponible={i < bits} surBascule={surBascule} />
                  })}
                </div>
                <div className="bits-numeros" aria-hidden>
                  <span>{haut}</span>
                  <span>{haut - 3}</span>
                </div>
              </div>
            )
          })}
        </div>
      ))}
    </div>
  )
})
