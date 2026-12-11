# Journal des changements

Toutes les versions de Cartable, de la plus récente à la plus ancienne.

## 0.2.0 · 11/12/2026

Encart serveur en direct, Classroom et Gmail dans l'appli, lecteur PDF, calculatrice (jalons J2, J3 et J4).

### Nouveautés

- **Encart serveur en direct** : vert, orange, rouge, Tailscale coupé, jeton refusé ; panneau de détail qui glisse
  (sites, services, batterie, CPU, RAM, disque, température, conso) ; notification Windows à chaque changement.
  Adresse, jeton (chiffré sur ce PC) et fréquence dans **Paramètres → Serveur**.
- **Cours** : Google Classroom dans l'appli, une seule connexion Google partagée avec Gmail et gardée entre deux lancements.
- **Gmail** dans l'appli, avec la **pastille des non-lus** sur l'onglet.
- **Lecteur PDF maison** : les PDF de Classroom, Drive et Gmail s'ouvrent dans Cartable ; zoom, miniatures, recherche,
  plein écran, côte à côte avec Classroom, surlignage gardé sur ce PC.
- **Calculatrice** (fenêtre séparée) : mode **Programmeur** façon Windows (HEX, DEC, OCT, BIN, bits cliquables,
  QWORD à BYTE, opérations logiques, décalages, rotations) et outil **IP** (binaire, masque, CIDR, réseau, broadcast,
  plage, sous-réseaux, VLSM).

## 0.1.0 · 11/12/2026

Premier squelette de l'appli (jalon J1).

### Nouveautés

- Fenêtre sans cadre avec **barre de titre maison** (réduire, agrandir, fermer) ; taille et position retenues.
- **Barre latérale repliable** : icônes seules, elle s'étend au survol avec un ressort ; indicateur d'onglet animé.
- Onglets **Cours** et **Gmail** (pages d'attente : ils arrivent au jalon J3).
- Outils en **fenêtres séparées** : Calculatrice, École Directe, Claude Code (une seule fenêtre par outil).
- **Encart serveur** en haut de la barre (l'état en direct arrive au jalon J2).
- **Curseur animé** : le vrai curseur Windows (aucun retard), entouré d'un anneau à ressort et d'un halo ;
  dans une carte, seule la carte s'allume avec une goutte de lumière « liquide » ; désactivable.
- **Effet magnétique** au survol des onglets et des outils.
- Animations calées sur la **fréquence de l'écran** (240 Hz mesurés) : uniquement des transform et des opacités,
  rendu sur la carte graphique.
- Thème graphite, accent bleu acier, police **Outfit** embarquée (fonctionne hors ligne).
- **Mises à jour dans l'appli** depuis les Releases GitHub : vérification au lancement, téléchargement en
  arrière-plan, notification Windows et bouton `Redémarrer et installer`.
