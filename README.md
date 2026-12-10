# Cartable

Appli Windows (Electron + React + TypeScript) qui regroupe le quotidien des cours : Google Classroom avec un lecteur
PDF, Gmail, et des outils en fenêtres séparées (calculatrice, École Directe, Claude Code).
La vision complète est dans `CAHIER_DES_CHARGES.md` (hors dépôt public si besoin).

## Commandes

| Commande | Effet |
|---|---|
| `npm install` | installe les dépendances (Node 22.12 ou plus récent) |
| `npm run dev` | lance l'appli en développement (rechargement à chaud) |
| `npm run typecheck` | vérifie les types (principal, preload, rendu) |
| `npm run build` | construit le code dans `out/` |
| `npm run dist` | construit l'installateur local `dist/Cartable-Setup-<version>.exe` (sans publier) |
| `npm run icone` | régénère `resources/icon.png` et `resources/icon.ico` depuis `resources/icon.svg` |

## Structure

```
src/main/       processus principal : fenêtres, mises à jour, IPC, réglages, journal
src/preload/    pont sécurisé (contextBridge) : API typée window.cartable
src/renderer/   interface React (thème, composants, pages, outils)
src/shared/     types et constantes partagés (canaux IPC, outils)
resources/      icône de l'appli
```

Sécurité : `contextIsolation`, `sandbox`, pas de `nodeIntegration`, CSP stricte, IPC limité à nos pages.
Aucun secret dans le dépôt : jetons et identifiants seront saisis dans l'appli et chiffrés localement.

## Publier une version

1. Mettre à jour `version` dans `package.json` et ajouter l'entrée dans `CHANGELOG.md`.
2. Créer et pousser un tag `vX.Y.Z` : le workflow `.github/workflows/release.yml` construit l'installateur et publie
   la Release GitHub.
3. Les appli installées voient la mise à jour au lancement suivant (ou via « Vérifier » dans les Paramètres).

Dépôt GitHub des mises à jour : `louismauger1832/cartable` (public).

## Journal

`%APPDATA%\Cartable\logs\main.log` (electron-log).

## Modes de vérification (sans fenêtre visible)

- `CARTABLE_CAPTURE=<dossier>` : l'appli rend ses fenêtres hors écran (jamais affichées, jamais de focus), simule la
  souris, mesure la fluidité du curseur (journal), capture les fenêtres (`webContents.capturePage`) dans ce dossier,
  puis se ferme. Profil jetable dans le dossier temporaire : les réglages et la fenêtre retenus ne sont pas touchés.
- `CARTABLE_HEADLESS=1` : l'appli tourne normalement mais aucune fenêtre n'est affichée (test « tourne sans erreur »).
- `CARTABLE_FPS=1` : petit compteur discret en bas à droite (images/s mesurées par requestAnimationFrame et durée de la
  plus longue image), pour vérifier que l'interface suit la fréquence de l'écran (240 Hz visé).

Sans ces variables, rien de tout cela ne se passe.
