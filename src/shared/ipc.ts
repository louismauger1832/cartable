/** Noms des canaux IPC entre le processus principal et le rendu (source unique). */
export const CANAUX = {
  // Fenêtre courante (barre de titre maison)
  fenetreReduire: 'fenetre:reduire',
  fenetreBasculerAgrandir: 'fenetre:basculer-agrandir',
  fenetreFermer: 'fenetre:fermer',
  fenetreEstAgrandie: 'fenetre:est-agrandie',
  fenetreChangementAgrandie: 'fenetre:changement-agrandie',

  // Outils annexes (fenêtres séparées)
  outilOuvrir: 'outil:ouvrir',

  // Informations sur l'appli
  appInfos: 'app:infos',

  // Mises à jour
  majEtat: 'maj:etat',
  majVerifier: 'maj:verifier',
  majInstaller: 'maj:installer',
  majChangement: 'maj:changement',

  // Réglages persistés
  reglagesLire: 'reglages:lire',
  reglagesEcrire: 'reglages:ecrire',
  reglagesChangement: 'reglages:changement',

  // Navigation demandée par le principal (clic sur une notification, mode capture)
  navigationAller: 'navigation:aller'
} as const

export type Canal = (typeof CANAUX)[keyof typeof CANAUX]
