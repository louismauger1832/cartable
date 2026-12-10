/**
 * Calques de lumière d'une carte, à placer en premier enfant de tout élément `.carte` :
 * reflet intérieur et bord éclairé côté curseur, plus la « goutte » liquide qui n'apparaît que lorsque le curseur
 * est dans la carte (classe `.allumee`). Le curseur les déplace en transform ; sans curseur animé ils restent
 * invisibles.
 */
export function EclatCarte(): React.JSX.Element {
  return (
    <>
      <span className="carte-reflet" aria-hidden>
        <span className="carte-reflet-lueur" />
      </span>
      <span className="carte-liquide" aria-hidden>
        <span className="carte-liquide-goutte" />
      </span>
      <span className="carte-eclat" aria-hidden>
        <span className="carte-eclat-lueur" />
      </span>
    </>
  )
}
