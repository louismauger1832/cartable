/**
 * Modes sans fenêtre visible (outils de vérification, jamais actifs sans variable d'environnement) :
 * - CARTABLE_CAPTURE=<dossier> : captures des fenêtres cachées puis fermeture (voir capture.ts) ;
 * - CARTABLE_HEADLESS=1 : l'appli tourne normalement mais aucune fenêtre n'est montrée (test « tourne sans erreur »).
 * Dans ces modes, aucune fenêtre n'est affichée, ne prend le focus ni ne passe au premier plan.
 */
export function fenetresCachees(): boolean {
  const capture = process.env['CARTABLE_CAPTURE']?.trim()
  const headless = process.env['CARTABLE_HEADLESS']?.trim()
  return Boolean(capture) || headless === '1'
}
