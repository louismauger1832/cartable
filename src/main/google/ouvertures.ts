/**
 * Ouvertures de PDF dans le lecteur commun (J3b) : seule la DERNIÈRE demandée pour une page s'affiche
 * (logique pure, testée). Deux clics rapprochés sur deux fichiers : le premier, s'il finit après le second, est
 * abandonné sans être affiché.
 */

/** L'ouverture a été remplacée par une demande plus récente pour la même page : rien n'est affiché. */
export class OuvertureRemplacee extends Error {
  constructor() {
    super('ouverture remplacée par une plus récente')
    this.name = 'OuvertureRemplacee'
  }
}

export class TicketsOuverture<Page> {
  private dernier = new Map<Page, number>()
  private compteur = 0

  /** Nouvelle demande pour `page` : son ticket devient le dernier (tickets uniques, croissants). */
  nouveau(page: Page): number {
    const t = ++this.compteur
    this.dernier.set(page, t)
    return t
  }

  /** Plus aucune demande en cours n'est valable (déconnexion, autre compte). */
  toutAnnuler(): void {
    this.dernier.clear()
  }

  /** Vrai si `ticket` est toujours la dernière demande de `page`. */
  estDernier(page: Page, ticket: number): boolean {
    return this.dernier.get(page) === ticket
  }
}
