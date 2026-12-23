# Journal des changements

Toutes les versions de Cartable, de la plus récente à la plus ancienne.

## 1.2.0 · 23/12/2026

### Devoirs : c'est toi qui choisis

- Une publication Classroom avec une partie à rendre n'est plus comptée comme un devoir : rien n'est à rendre tant que
  tu n'as pas cliqué sur **« À rendre »** à côté. Un deuxième clic la retire.
- **Cours → Tous les devoirs** : tes devoirs choisis en haut, puis toutes les publications de tes profs, avec un menu
  pour n'afficher qu'une classe. Le bouton est aussi dans la page de chaque matière et dans la recherche de Cours.
- Les compteurs de Cours et « À suivre » sur l'Accueil ne montrent plus que tes devoirs choisis.
- Ta sélection te suit d'un PC à l'autre par ton Nextcloud.

## 1.1.0 · 23/12/2026

### Claude, vrai professeur

- **Un seul menu, trois façons d'aider** : « Explique sans résoudre », « Résous », « Crée des exercices similaires ».
  Dans un PDF, trace une zone (bouton ✦) et choisis juste après.
- **Sur le PDF entier** (bouton ✦) : fiche de révision, quiz cliquable et plan de révision, à enregistrer en PDF avec
  « Exporter en PDF ».
- **Visualiseur IA** : un onglet en haut du lecteur PDF montre toutes les zones dont Claude a parlé.
- **Calculatrice** : menu « Claude » sous les fonctions et les suites.
- Les réponses affichent mieux les sous-listes, et les corrigés cachés se déplient d'un clic.

### Recherche globale

- **Ctrl K** depuis n'importe quelle page : cours, Drive, Gmail, Cloud et conversations Claude dans un seul champ.

### Entre tes PC

- Les **surlignages** de tes PDF et tes **conversations Claude** te suivent d'un PC à l'autre par ton Nextcloud.

### École Directe

- Cartable parle maintenant directement à École Directe, sans bibliothèque extérieure, et respecte le proxy du lycée.

## 1.0.0 · 22/12/2026

Cartable est complet : Cours (Classroom et lecteur PDF), Gmail, Drive, Agenda, Cloud (Nextcloud), calculatrice
(fonctions, suites, Wolfram|Alpha), École Directe, Claude professeur, encart du serveur, connecteurs partagés entre tes
PC, et mises à jour directement dans l'appli. Merci d'avoir tout testé !

## 0.7.0 · 22/12/2026

Claude arrive dans Cartable, en professeur particulier.

### Nouveautés

- **Fenêtre Claude** (barre latérale) : pose tes questions de cours, Claude t'explique pas à pas, en français, avec
  formules, tableaux et exemples. Colle une capture (Ctrl V), glisse ou joins un PDF, une image ou un texte. Tes
  conversations restent sur ce PC.
- **Expliquer une zone d'un PDF** : dans le lecteur, bouton ✦ (Ctrl Maj E), trace un rectangle : la fenêtre Claude
  s'ouvre et explique aussitôt ce qu'il contient.
- Claude utilise ton abonnement (commande `claude` du PC). Il lit et cherche sur le web, mais ne modifie rien et ne
  lance aucune commande. Si ta session expire, le bouton « Se connecter » ouvre la connexion.

## 0.6.4 · 22/12/2026

### Connecteurs partagés entre tes PC

- La clé Wolfram|Alpha, tes identifiants École Directe et l'adresse et le jeton du serveur passent d'un PC à l'autre par
  ton Nextcloud (fichier brouillé, jamais sur GitHub) : saisis-les une fois, ils arrivent sur l'autre PC en quelques
  minutes. Nextcloud reste à connecter sur chaque PC.

### École Directe : affichage

- **Vie scolaire** : chaque ligne est une phrase (« Retard de 10 minutes », « Absence d’une demi-journée ») avec le
  jour et l’heure : « le mardi 8 décembre à 8 h 00 (8 h 00 – 8 h 10) ».
- **Emploi du temps** : la journée va de 8 h 00 à 18 h 10 (plus de grille de minuit à minuit) ; chaque cours affiche
  son horaire et sa matière, même quand il est court.

## 0.6.3 · 22/12/2026

- **École Directe** : tes notes, ton emploi du temps et ta vie scolaire s'affichent enfin. La bibliothèque utilisée
  pour parler à École Directe tournait en rond avant même d'envoyer la demande (erreur CAR-610) ; Cartable la corrige.

## 0.6.2 · 22/12/2026

- **École Directe** : le journal note la cause précise d'une rubrique illisible (type d'erreur ou code HTTP, jamais tes
  données), pour corriger l'erreur CAR-610.

## 0.6.1 · 22/12/2026

### Corrections

- **École Directe** : si une rubrique (notes, emploi du temps ou vie scolaire) répond de façon inattendue, les autres
  s'affichent quand même ; la rubrique en cause est signalée dans le bandeau (CAR-610) et garde sa dernière version connue.
- **Accueil** : dans la tuile Drive, les noms longs sont coupés et les dates restent dans la tuile.

## 0.6.0 · 22/12/2026

École Directe arrive dans Cartable.

### Nouveautés

- **École Directe** : connecte ton compte dans Paramètres → Connecteurs (identifiant et mot de passe gardés chiffrés
  sur ce PC ; la question de sécurité n'est demandée que si École Directe l'exige).
- **Fenêtre École Directe** (barre latérale) : tes notes et moyennes par période et par matière (moyenne de classe,
  minimum, maximum, évolution), ton emploi du temps semaine par semaine (cours annulés barrés, modifiés en évidence) et
  ta vie scolaire (absences, retards, sanctions). Les données se mettent à jour à l'ouverture et quand tu cliques sur
  « Actualiser », jamais en arrière-plan.
- **Accueil** : la tuile Cloud laisse sa place à **Actualités** (nouvelles notes, cours annulés ou modifiés), et
  « Aujourd'hui » montre tes cours du jour.
- **Agenda** : bouton « Emploi du temps » pour voir tes cours École Directe avec tes événements Google.

### Sécurité

- Après un mot de passe refusé, Cartable n'essaie plus tout seul (pour ne pas faire bloquer ton compte) ; « Déconnecter »
  efface identifiants, données et actualités de ce PC.

## 0.5.3 · 19/12/2026

Fonctions à volonté, intégrales jusqu'à l'infini, et codes d'erreur partout.

### Nouveautés

- **Fonctions comme dans GeoGebra** : au départ seulement f ; « Ajouter une fonction » en crée d'autres (g, h, p, q…),
  sans limite, chacune supprimable. Le choix des équations propose un bouton par fonction.
- **Bornes d'intégrale** : tu peux taper une racine de la fonction (« x1 », « r1 », « x4 »…) ou l'infini (« -inf »,
  « inf », « +inf »). Les intégrales impropres sont calculées quand elles convergent, signalées quand elles divergent,
  et confiées à Wolfram|Alpha en cas de doute.
- **Codes d'erreur** : chaque pastille et chaque message d'état (serveur, Google, Nextcloud, Wolfram, Accueil, Cours,
  Gmail, Drive, Agenda, Cloud) porte un code `CAR-…` ; survole-le ou clique dessus pour savoir ce qu'il veut dire. Le
  journal de Cartable note chaque erreur avec son code.

### Corrections

- **Statut du serveur** : un champ inattendu dans la réponse du serveur ne bloque plus tout l'encart.
- **Intégrales** : une fonction concentrée loin de 0 ou une très grande borne donnent maintenant la bonne valeur.

## 0.5.2 · 19/12/2026

La calculatrice étudie les suites.

### Nouveautés

- **Onglet Suites** : suite explicite (uₙ en fonction de n) ou récurrente (uₙ₊₁ en fonction de uₙ, et de n si
  besoin), avec le premier terme et le rang de départ.
- **Table des termes** : jusqu'à 100 termes, à copier d'un clic pour les coller dans un tableur.
- **Nuage de points** et, pour une récurrente, **toile d'araignée** (courbe, droite y = x, escalier des termes).
- **Étude** : nature (arithmétique ou géométrique, avec la raison), sens de variation (à partir de quel rang),
  limite et points fixes ; « estimé » quand le résultat ne vient que des termes calculés, avec Wolfram|Alpha en
  secours.

### Corrections

- **Fonctions** : les puissances comme (x − 2)³⁰ gardent une dérivée factorisée et un tableau de variations juste.

## 0.5.1 · 19/12/2026

Choix plus simple des équations.

### Améliorations

- **Équations et inéquations** : tu allumes directement les fonctions à comparer (f, g, h), puis tu choisis
  l'opération (=, <, ≤, >, ≥). Avec les trois fonctions, seule l'égalité f = g = h est possible ; une petite aide
  t'indique ce qu'il manque.

## 0.5.0 · 19/12/2026

La calculatrice étudie les fonctions.

### Nouveautés

- **Onglet Fonctions** : jusqu'à trois fonctions f, g, h tapées au clavier (« 3x² + ln(x) », virgule décimale),
  avec la formule affichée dessous et le caractère fautif surligné en cas d'erreur.
- **Graphe** : les trois courbes ensemble, zoom à la molette, déplacement au glisser, double-clic pour recentrer ;
  les courbes s'arrêtent aux asymptotes et vont jusqu'au bord de leur domaine.
- **Étude complète**, sans connexion : ensemble de définition, dérivée exacte, racines (exactes quand c'est possible,
  sinon approchées), limites aux bornes et tableau de variations (valeurs interdites, trous du domaine hachurés).
- **Intégrale de a à b** : case à cocher, décochée par défaut ; l'aire est hachurée sur le graphe.
- **Équations et inéquations** entre fonctions : f = g, f = h, g = h, f = g = h, et f < g, f ≤ g, f > g, f ≥ g ;
  ensemble des solutions, points d'intersection sur le graphe, intervalles solutions surlignés.
- **Wolfram|Alpha en secours** : quand le calcul local n'est pas sûr, un bouton envoie la question à Wolfram|Alpha
  (réponse en texte et en images). Ta clé gratuite se colle dans Paramètres → Connecteurs, chiffrée sur ce PC.

## 0.4.1 · 18/12/2026

Correctif de la 0.4.0.

### Corrections

- **Écran noir au lancement** : la 0.4.0 s'ouvrait sur une fenêtre vide, car le pont entre l'interface et le reste de
  l'appli ne se chargeait plus depuis l'ajout de la capture de zone. Tout s'affiche de nouveau.
- Une vérification bloque désormais toute version qui reproduirait ce problème avant sa publication.

## 0.4.0 · 16/12/2026

Nouveau thème et capture dans le lecteur PDF.

### Nouveautés

- **Nouveau thème** : une couleur par rubrique (Accueil, Cours, Gmail, Agenda, Drive, Cloud), icônes de la barre dans
  des pastilles colorées plus serrées, listes plus denses, léger effet verre sur la barre et les panneaux.
- **Accueil en tableau de bord** : Aujourd'hui, À suivre, Gmail, Drive, Cloud et Serveur, chaque tuile mène à sa page.
- **Cours et Gmail** : pastilles colorées pour les matières, les professeurs et les expéditeurs.
- **Capture dans le lecteur PDF** (bouton ou Ctrl+Maj+S) : trace un rectangle, la zone s'ouvre nette dans une petite
  fenêtre toujours au premier plan, à déplacer où tu veux ; zoom à la molette, copier, enregistrer en PNG, punaise.

### Sécurité

- Les fenêtres de capture n'ont accès qu'à leur image : rien d'autre de Cartable.

## 0.3.0 · 16/12/2026

Google, Nextcloud et données chiffrées.

### Nouveautés

- **Connecteurs** (Paramètres) : tous tes comptes au même endroit. Google se connecte par ton navigateur, Cartable garde
  sa propre connexion, chiffrée sur ce PC.
- **Accueil** : cadre « À suivre » avec tes évaluations et tes devoirs des 14 prochains jours.
- **Cours** dessiné par Cartable : tes matières avec le nom du professeur, chaque matière rangée par rubrique comme
  Classroom (devoirs et supports mélangés, rubriques vides comprises), dossiers Drive joints dépliables, recherche.
- **Gmail** dans le style de Cartable : boîte de réception, libellés des professeurs en dossiers et sous-dossiers,
  mails affichés de façon sécurisée, pièces jointes PDF dans le lecteur.
- **Agenda** : « Nouvelle évaluation » (matière, date, intitulé) ajoutée dans un agenda Google dédié.
- **Drive** : Mon Drive, Partagés avec moi, Récents ; PDF et documents Google dans le lecteur.
- **Cloud** (Nextcloud) sous tes matières : copies hors ligne, envoi de fichiers et de dossiers, gestion complète.
  Rien ne se fait sans ton clic ; confirmation avant chaque suppression ou remplacement.
- **Lecteur PDF** commun à toutes les pages.

### Sécurité

- Tout ce que Cartable garde de Google et du Nextcloud sur ce PC est chiffré avec ta session Windows.
- Les anciennes vues web de Google ne se chargent plus ; leur session est effacée.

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
