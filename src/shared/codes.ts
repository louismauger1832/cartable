/**
 * Codes d'état et d'erreur de Cartable (jalon J5c) : un code stable `CAR-<nnn>` par pastille et par message d'état,
 * un index interne unique (code → titre court, explication en une phrase, quoi faire), partagé par le principal (journal)
 * et le rendu (composant CodeErreur). Logique pure, testée par codes.test.ts.
 *
 * Règles :
 * - un code publié ne change jamais de sens : on en ajoute, on n'en renumérote pas ;
 * - plages : 1xx serveur (relais Monitoring), 2xx Google, 3xx Nextcloud, 4xx Wolfram|Alpha, 5xx pages (Cours, Gmail,
 *   Drive, Agenda, Accueil), 600 mises à jour, 601-649 École Directe, 650-699 Actualités (J6), 7xx lecteur PDF, 8xx Claude (J7) ;
 * - un code venu d'ailleurs (ex. `SRV-…` du relais) est affiché tel quel, avec une fiche générique ;
 * - aucun secret, aucune adresse dans les fiches.
 */
import type { CodeErreurGoogle, EtatGoogle } from './connecteurs'
import type { CodeErreurNextcloud, EtatNextcloud } from './nextcloud'

export type Gravite = 'info' | 'avertissement' | 'erreur'

export interface FicheCode {
  /** Titre court. */
  titre: string
  /** Ce que ça veut dire, en une phrase (tutoiement). */
  explication: string
  /** Quoi faire. */
  quoiFaire: string
  gravite: Gravite
}

const f = (gravite: Gravite, titre: string, explication: string, quoiFaire: string): FicheCode => ({ titre, explication, quoiFaire, gravite })

const FICHES = {
  // ---------- 1xx : serveur (relais Monitoring) ----------
  'CAR-100': f('info', 'Serveur : tout va bien', 'Le relais Monitoring a répondu et ne signale aucun problème.', 'Rien à faire.'),
  'CAR-101': f('avertissement', 'Serveur : problème signalé', 'Le relais répond normalement mais signale au moins un problème (site, service, batterie…).', 'Ouvre le détail du serveur pour voir lequel.'),
  'CAR-102': f('info', 'Serveur non configuré', 'L’adresse du relais ou le jeton Cartable n’est pas encore saisi.', 'Saisis-les dans Paramètres → Connecteurs → Serveur.'),
  'CAR-103': f('info', 'Vérification du serveur en cours', 'Cartable attend la réponse du relais.', 'Patiente quelques secondes.'),
  'CAR-110': f('erreur', 'Serveur : délai dépassé', 'Le relais n’a pas répondu dans les 5 secondes.', 'Vérifie que le serveur est allumé et que Tailscale est connecté des deux côtés.'),
  'CAR-111': f('erreur', 'Serveur : connexion refusée', 'La machine répond, mais aucun programme n’écoute sur ce port.', 'Vérifie que le relais Monitoring tourne et que le port saisi est le bon.'),
  'CAR-112': f('erreur', 'Serveur introuvable', 'Le nom du serveur saisi ne correspond à aucune machine connue.', 'Vérifie l’adresse dans les Paramètres (nom Tailscale ou adresse).'),
  'CAR-113': f('erreur', 'Serveur injoignable', 'Aucun chemin réseau ne mène au serveur depuis ce PC.', 'Vérifie que Tailscale est connecté sur ce PC et sur le serveur.'),
  'CAR-114': f('erreur', 'Serveur : connexion coupée', 'La connexion a été coupée avant la fin de la réponse.', 'Réessaie ; si ça continue, regarde l’état du relais sur le serveur.'),
  'CAR-115': f('erreur', 'Serveur : pas de réponse', 'Le relais n’a rien répondu, sans cause plus précise.', 'Vérifie que le serveur est allumé et joignable.'),
  'CAR-116': f('erreur', 'Serveur hors tension', 'Trois vérifications de suite ont échoué : le serveur ne répond plus.', 'Regarde le code de la cause sous le message, puis vérifie l’alimentation et le réseau du serveur.'),
  'CAR-120': f('erreur', 'Serveur : réponse HTTP inattendue', 'Le relais a répondu avec un code HTTP autre que 200.', 'Regarde le journal du relais sur le serveur ; une mise à jour du relais est peut-être en cours.'),
  'CAR-121': f('erreur', 'Serveur : réponse trop volumineuse', 'La réponse du relais dépasse 1 Mo, Cartable la refuse.', 'Signale-le : le relais renvoie bien plus que prévu.'),
  'CAR-122': f('erreur', 'Serveur : réponse illisible', 'La réponse du relais n’est pas du JSON valide.', 'Vérifie l’adresse (elle doit mener au relais Monitoring) et le journal du relais.'),
  'CAR-123': f('erreur', 'Serveur : réponse hors contrat', 'Un champ vital de la réponse (version, horodatage ou état) est absent ou invalide.', 'Le relais et Cartable ne parlent plus la même version : mets à jour le relais ou Cartable.'),
  'CAR-124': f('avertissement', 'Serveur : données partiellement ignorées', 'Une partie secondaire de la réponse (un site, un service, une section) était invalide : elle est ignorée ou affichée « inconnue », le reste est gardé.', 'Rien d’urgent ; le détail est dans le journal de Cartable, à signaler pour corriger le relais.'),
  'CAR-125': f('info', 'Serveur : mesure corrigée', 'Une valeur de sonde (pourcentage, durée…) était hors bornes ou du mauvais type : elle est affichée « — ».', 'Rien à faire ; le journal de Cartable dit quel champ.'),
  'CAR-130': f('avertissement', 'Jeton refusé', 'Le relais répond mais n’accepte pas le jeton Cartable (HTTP 401 ou 403).', 'Colle de nouveau le jeton Cartable dans Paramètres → Connecteurs → Serveur.'),
  'CAR-131': f('avertissement', 'Hors du tailnet', 'Ce PC n’a aucune adresse Tailscale : le serveur n’est pas en cause.', 'Reconnecte Tailscale sur ce PC.'),
  'CAR-140': f('erreur', 'Adresse du serveur refusée', 'L’adresse saisie n’a pas la forme attendue (http://nom:port).', 'Corrige l’adresse puis enregistre de nouveau.'),
  'CAR-141': f('erreur', 'Jeton mal formé', 'Le jeton collé n’a pas la forme d’un jeton Cartable.', 'Copie de nouveau le jeton entier, sans espace.'),
  'CAR-142': f('erreur', 'Chiffrement Windows indisponible', 'Windows ne peut pas chiffrer le secret : Cartable refuse de l’écrire en clair.', 'Ouvre ta session Windows normalement (pas en invité), puis réessaie.'),
  'CAR-143': f('erreur', 'Fréquence invalide', 'La fréquence de vérification doit être un nombre de secondes.', 'Saisis un nombre entre 10 et 300.'),
  'CAR-144': f('info', 'Aucune adresse de serveur', 'Le test ne peut pas partir sans adresse.', 'Saisis l’adresse du relais.'),
  'CAR-145': f('info', 'Aucun jeton Cartable', 'Le test ne peut pas partir sans jeton.', 'Enregistre d’abord le jeton Cartable.'),
  'CAR-146': f('avertissement', 'Jeton enregistré illisible', 'Le jeton chiffré sur ce PC ne peut plus être déchiffré (profil Windows changé ?).', 'Colle de nouveau le jeton Cartable dans les Paramètres.'),

  // ---------- 2xx : Google ----------
  'CAR-200': f('info', 'Google connecté', 'Ton compte Google est connecté et le jeton est chiffré sur ce PC.', 'Rien à faire.'),
  'CAR-201': f('info', 'Fichier client Google manquant', 'Aucun fichier client OAuth n’est importé : Cartable ne peut pas se connecter à Google.', 'Importe le fichier JSON « Application de bureau » dans Paramètres → Connecteurs → Google.'),
  'CAR-202': f('info', 'Google non connecté', 'Aucun compte Google n’est connecté à Cartable.', 'Clique sur « Connecter » dans Paramètres → Connecteurs → Google.'),
  'CAR-203': f('erreur', 'Connexion Google refusée', 'Tu as refusé l’accès sur la page Google.', 'Recommence et accepte toutes les autorisations.'),
  'CAR-204': f('erreur', 'Bloqué par le lycée', 'L’administrateur Google du lycée n’autorise pas Cartable pour ton compte.', 'Demande-lui d’autoriser l’identifiant du client OAuth, ou utilise un autre compte.'),
  'CAR-205': f('erreur', 'Compte absent des testeurs', 'L’appli Google Cloud est en mode « Test » et ton adresse n’est pas dans les utilisateurs test.', 'Ajoute ton adresse dans l’écran de consentement OAuth, puis reconnecte-toi.'),
  'CAR-206': f('erreur', 'Fichier client refusé', 'Google refuse ce fichier client (mauvais type, supprimé ou désactivé).', 'Crée un identifiant « Application de bureau » et importe son JSON.'),
  'CAR-207': f('erreur', 'Autorisation refusée par Google', 'Google a refusé une des autorisations demandées, ou l’une d’elles a été décochée.', 'Vérifie que les API sont activées, puis reconnecte Google en cochant tout.'),
  'CAR-208': f('avertissement', 'Reconnecte Google', 'L’autorisation Google a expiré ou a été retirée (7 jours en mode « Test »).', 'Clique sur « Connecter » dans Paramètres → Connecteurs → Google.'),
  'CAR-209': f('erreur', 'Connexion Google inachevée', 'Google n’a pas accepté le code de connexion.', 'Recommence la connexion.'),
  'CAR-210': f('erreur', 'Pas de réponse de Google', 'La connexion n’a pas été terminée dans le navigateur dans les 5 minutes.', 'Recommence et termine la connexion dans le navigateur.'),
  'CAR-211': f('info', 'Connexion Google annulée', 'Tu as annulé la connexion dans Cartable.', 'Rien à faire, ou recommence quand tu veux.'),
  'CAR-212': f('erreur', 'Google injoignable', 'Cartable n’arrive pas à joindre Google.', 'Vérifie ta connexion à Internet puis réessaie.'),
  'CAR-213': f('erreur', 'API Google non activée', 'Une API (Classroom, Gmail, Drive ou Agenda) n’est pas activée dans ton projet Google Cloud.', 'Active-la dans Google Cloud (API et services → Bibliothèque), attends une minute, puis réessaie.'),
  'CAR-214': f('erreur', 'Service coupé par le lycée', 'L’administrateur du lycée a désactivé ce service Google pour les applis.', 'Rien à faire côté Cartable : seul l’administrateur peut le rouvrir.'),
  'CAR-215': f('erreur', 'Accès refusé par Google', 'Google refuse l’accès à cet élément (droits insuffisants).', 'Vérifie que ton compte a bien accès à cet élément.'),
  'CAR-216': f('avertissement', 'Trop de requêtes Google', 'Google limite temporairement les requêtes.', 'Attends un moment puis réessaie.'),
  'CAR-217': f('erreur', 'Chiffrement Windows indisponible', 'Windows ne peut pas chiffrer le jeton Google : la connexion ne peut pas être gardée.', 'Ouvre ta session Windows normalement, puis reconnecte Google.'),
  'CAR-218': f('erreur', 'Réponse inattendue de Google', 'Google a répondu par une erreur HTTP non prévue.', 'Réessaie plus tard ; si ça continue, regarde le journal de Cartable.'),
  'CAR-219': f('erreur', 'Erreur Google inattendue', 'Une erreur non prévue est survenue en parlant à Google.', 'Réessaie ; si ça continue, regarde le journal de Cartable.'),
  'CAR-220': f('info', 'Connexion Google en cours', 'La page de consentement est ouverte dans ton navigateur, Cartable attend le retour.', 'Termine la connexion dans le navigateur.'),
  'CAR-221': f('avertissement', 'Autorisations Google non cochées', 'Certaines autorisations ont été décochées à la connexion : une partie de Cartable ne marchera pas.', 'Déconnecte puis reconnecte Google en cochant tout.'),

  // ---------- 3xx : Nextcloud ----------
  'CAR-300': f('info', 'Nextcloud connecté', 'Ton Nextcloud est connecté avec un mot de passe d’application chiffré sur ce PC.', 'Rien à faire.'),
  'CAR-301': f('erreur', 'Adresse Nextcloud refusée', 'L’adresse saisie n’est pas une adresse de Nextcloud acceptée.', 'Saisis l’adresse complète (https://…).'),
  'CAR-302': f('info', 'Nextcloud non connecté', 'Aucun Nextcloud n’est connecté à Cartable.', 'Connecte-le dans Paramètres → Connecteurs → Nextcloud.'),
  'CAR-303': f('avertissement', 'Reconnecte ton Nextcloud', 'Le mot de passe d’application de Cartable n’est plus accepté.', 'Clique sur « Reconnecter » dans Paramètres → Connecteurs → Nextcloud.'),
  'CAR-304': f('avertissement', 'Nextcloud injoignable', 'Ton Nextcloud ne répond pas (serveur éteint ou connexion coupée) ; tes copies hors ligne restent lisibles.', 'Vérifie que le serveur est allumé et que ta connexion marche.'),
  'CAR-305': f('erreur', 'Certificat https refusé', 'Windows ne reconnaît pas le certificat de ton Nextcloud : Cartable n’envoie rien.', 'Corrige le certificat du serveur (Let’s Encrypt…).'),
  'CAR-306': f('erreur', 'Redirection refusée', 'Ton Nextcloud renvoie vers une autre adresse ; Cartable ne suit pas les redirections.', 'Saisis l’adresse finale.'),
  'CAR-307': f('erreur', 'Adresse annoncée différente', 'Ton Nextcloud annonce une autre adresse que celle saisie.', 'Saisis l’adresse exacte, ou corrige « overwritehost » dans la configuration du Nextcloud.'),
  'CAR-308': f('avertissement', 'Nextcloud en maintenance', 'Ton Nextcloud est en mode maintenance.', 'Réessaie plus tard.'),
  'CAR-309': f('erreur', 'Action refusée par le Nextcloud', 'Droits insuffisants, ou nom interdit.', 'Vérifie tes droits sur cet élément.'),
  'CAR-310': f('erreur', 'Élément introuvable', 'L’élément a peut-être été déplacé ou supprimé sur le Nextcloud.', 'Actualise la liste.'),
  'CAR-311': f('erreur', 'Nom déjà pris', 'Un élément porte déjà ce nom à cet endroit.', 'Choisis un autre nom.'),
  'CAR-312': f('avertissement', 'Élément modifié entre-temps', 'L’élément a changé sur le Nextcloud depuis l’affichage : rien n’a été fait.', 'Actualise la liste, puis recommence si tu veux toujours.'),
  'CAR-313': f('avertissement', 'Élément verrouillé', 'L’élément est en cours d’utilisation sur le Nextcloud.', 'Réessaie plus tard.'),
  'CAR-314': f('erreur', 'Nextcloud plein', 'Il n’y a plus de place sur ton Nextcloud.', 'Libère de l’espace, puis réessaie.'),
  'CAR-315': f('avertissement', 'Trop de demandes au Nextcloud', 'Le Nextcloud limite temporairement les requêtes.', 'Attends un peu avant de réessayer.'),
  'CAR-316': f('erreur', 'Fichier trop gros', 'Le fichier dépasse la taille acceptée.', 'Réduis le fichier, ou change le réglage du serveur web.'),
  'CAR-317': f('erreur', 'Plus de place sur ce PC', 'Le disque de ce PC est plein.', 'Libère de la place sur ce PC.'),
  'CAR-318': f('info', 'Opération déjà en cours', 'Un téléchargement ou un envoi est déjà en cours.', 'Attends la fin, ou annule-le.'),
  'CAR-319': f('erreur', 'Nom refusé', 'Un caractère, une extension ou un mot de ce nom est interdit.', 'Choisis un autre nom.'),
  'CAR-320': f('info', 'Confirmation expirée', 'La confirmation de l’action a expiré : rien n’a été fait.', 'Recommence l’action.'),
  'CAR-321': f('erreur', 'Réponse inattendue du Nextcloud', 'Dans le doute, Cartable s’est arrêté là.', 'Actualise la liste pour voir l’état réel.'),
  'CAR-322': f('erreur', 'Chiffrement Windows indisponible', 'Cartable n’écrit rien en clair : rien n’a été enregistré.', 'Ouvre ta session Windows normalement, puis réessaie.'),
  'CAR-323': f('erreur', 'Lecture ou écriture impossible sur ce PC', 'Windows refuse l’accès au fichier, ou il a été déplacé.', 'Ferme le programme qui l’utilise, puis réessaie.'),
  'CAR-324': f('erreur', 'Pas de retour du navigateur', 'La connexion au Nextcloud n’a pas été autorisée dans les 5 minutes.', 'Recommence et autorise Cartable dans le navigateur.'),
  'CAR-325': f('info', 'Annulé', 'L’action a été annulée.', 'Rien à faire.'),
  'CAR-326': f('erreur', 'Erreur du Nextcloud', 'Le Nextcloud a répondu par une erreur HTTP.', 'Actualise la liste pour voir l’état réel.'),
  'CAR-327': f('erreur', 'Erreur Nextcloud inattendue', 'Une erreur non prévue est survenue.', 'Réessaie ; si ça continue, regarde le journal de Cartable.'),
  'CAR-328': f('info', 'Connexion Nextcloud en cours', 'Cartable attend que tu l’autorises dans ton navigateur.', 'Termine l’autorisation dans le navigateur.'),

  // ---------- 4xx : Wolfram|Alpha ----------
  'CAR-400': f('info', 'Wolfram|Alpha configuré', 'Une clé Wolfram|Alpha est enregistrée, chiffrée sur ce PC.', 'Rien à faire.'),
  'CAR-401': f('info', 'Wolfram|Alpha non configuré', 'Aucune clé (AppID) n’est enregistrée.', 'Colle ta clé dans Paramètres → Connecteurs → Wolfram|Alpha.'),
  'CAR-402': f('avertissement', 'Limite du mois atteinte', 'Les questions gratuites du mois sont épuisées : Cartable n’envoie plus rien.', 'Attends le mois prochain ; le lien de chaque question reste utilisable dans le navigateur.'),
  'CAR-403': f('avertissement', 'Limite du mois proche', 'Il reste peu de questions gratuites ce mois-ci.', 'Garde Wolfram|Alpha pour ce que la calculatrice ne sait pas faire.'),
  'CAR-404': f('erreur', 'Chiffrement Windows indisponible', 'La clé Wolfram|Alpha ne peut pas être gardée sur ce PC.', 'Ouvre ta session Windows normalement, puis réessaie.'),
  'CAR-405': f('erreur', 'Clé mal formée', 'Un AppID ne contient que des lettres, des chiffres et des tirets.', 'Copie de nouveau l’AppID depuis le portail Wolfram.'),
  'CAR-406': f('erreur', 'Question invalide', 'La question est vide ou trop longue (300 caractères au plus).', 'Raccourcis la question.'),
  'CAR-407': f('info', 'Wolfram|Alpha occupé', 'Trop de questions attendent déjà leur réponse.', 'Attends la fin des questions en cours.'),
  'CAR-408': f('erreur', 'Clé refusée par Wolfram|Alpha', 'Wolfram|Alpha n’accepte pas cette clé.', 'Vérifie l’AppID (API « Full Results ») et colle-le de nouveau.'),
  'CAR-409': f('avertissement', 'Quota Wolfram|Alpha épuisé', 'Wolfram|Alpha signale que le quota de la clé est épuisé.', 'Attends le mois prochain.'),
  'CAR-410': f('erreur', 'Wolfram|Alpha ne répond pas', 'Pas de réponse dans les 15 secondes.', 'Réessaie dans un moment.'),
  'CAR-411': f('erreur', 'Wolfram|Alpha injoignable', 'Cartable n’arrive pas à joindre Wolfram|Alpha.', 'Vérifie ta connexion à Internet.'),
  'CAR-412': f('info', 'Pas de réponse utile', 'Wolfram|Alpha n’a rien trouvé pour cette question.', 'Reformule la question en anglais.'),
  'CAR-413': f('erreur', 'Réponse illisible de Wolfram|Alpha', 'La réponse de Wolfram|Alpha n’a pas pu être lue.', 'Ouvre la question dans le navigateur avec le lien.'),
  'CAR-415': f('avertissement', 'Compteur Wolfram|Alpha non enregistré', 'Le nombre de questions du mois n’a pas pu être écrit sur ce PC : il pourrait repartir trop bas.', 'Vérifie la place libre et les droits du dossier de Cartable ; garde un œil sur ta limite du mois.'),
  'CAR-414': f('info', 'Clé Wolfram|Alpha acceptée', 'Wolfram|Alpha a répondu à la question de test.', 'Rien à faire.'),

  // ---------- 5xx : pages (Cours, Gmail, Drive, Agenda, Accueil) ----------
  'CAR-500': f('avertissement', 'Hors ligne : dernière copie affichée', 'La lecture depuis Google a échoué : Cartable montre la dernière copie gardée sur ce PC.', 'Actualise quand la connexion revient.'),
  'CAR-501': f('erreur', 'Dossier illisible', 'Le contenu de ce dossier n’a pas pu être lu.', 'Réessaie, ou ouvre-le dans Drive.'),
  'CAR-502': f('erreur', 'Lecture impossible', 'Ce mail ou cet élément n’a pas pu être lu.', 'Réessaie ; si ça continue, regarde le journal de Cartable.'),
  'CAR-504': f('avertissement', 'Cours : mise à jour partielle', 'Une partie des données de Classroom n’a pas pu être mise à jour : la dernière copie est gardée pour ces parties.', 'Survole le message pour le détail, puis actualise plus tard.'),
  'CAR-505': f('erreur', 'Pièce jointe non ouverte', 'La pièce jointe n’a pas pu être ouverte ou enregistrée.', 'Réessaie, ou ouvre le mail dans Gmail sur le navigateur.'),
  'CAR-506': f('info', 'Dossier tronqué', 'Ce dossier Drive contient plus de 1 000 éléments : seuls les 1 000 premiers sont affichés.', 'Utilise la recherche pour trouver un fichier précis.'),
  'CAR-507': f('info', 'Fichier non pris en charge', 'Ce fichier ne s’ouvre pas dans le lecteur de Cartable (téléchargement bloqué ou type non pris en charge).', 'Ouvre-le dans le navigateur.'),
  'CAR-503': f('avertissement', 'Connexion Gmail expirée', 'Gmail n’est plus autorisé : les mails gardés sur ce PC restent visibles.', 'Reconnecte Google dans Paramètres → Connecteurs.'),

  // ---------- 600 : mises à jour ; 601-649 : École Directe ; 650-699 : Actualités (J6) ----------
  'CAR-600': f('avertissement', 'Mise à jour impossible', 'Cartable n’a pas pu vérifier ou télécharger une mise à jour.', 'Vérifie ta connexion à Internet, puis clique sur « Vérifier ».'),
  // École Directe (J6, travailleur ED : CAR-601 à CAR-649 ; CAR-600 était déjà pris par les mises à jour)
  'CAR-601': f('info', 'École Directe non configuré', 'Aucun identifiant École Directe n’est enregistré sur ce PC.', 'Saisis ton identifiant et ton mot de passe dans Paramètres → Connecteurs → École Directe.'),
  'CAR-602': f('info', 'École Directe connecté', 'Tes identifiants sont enregistrés, chiffrés sur ce PC, et École Directe les accepte.', 'Rien à faire.'),
  'CAR-603': f('info', 'Connexion à École Directe en cours', 'Cartable se connecte à École Directe.', 'Attends quelques secondes.'),
  'CAR-604': f('avertissement', 'Question de sécurité École Directe', 'École Directe demande de répondre à sa question de sécurité (double authentification).', 'Choisis la bonne réponse dans Paramètres → Connecteurs → École Directe.'),
  'CAR-605': f('erreur', 'Identifiant ou mot de passe refusé', 'École Directe n’accepte pas cet identifiant ou ce mot de passe.', 'Vérifie-les sur le site d’École Directe, puis saisis-les de nouveau.'),
  'CAR-606': f('erreur', 'Réponse de sécurité refusée', 'La réponse choisie à la question de sécurité n’est pas la bonne.', 'Choisis une autre réponse à la nouvelle question.'),
  'CAR-607': f('erreur', 'Double authentification expirée', 'La question de sécurité a expiré ou n’a pas été retenue par École Directe.', 'Clique sur « Se connecter » pour recommencer.'),
  'CAR-608': f('erreur', 'École Directe ne répond pas', 'Pas de réponse d’École Directe dans les 20 secondes.', 'Réessaie dans un moment.'),
  'CAR-609': f('erreur', 'École Directe injoignable', 'Cartable n’arrive pas à joindre École Directe (connexion coupée, ou réseau du lycée qui bloque).', 'Vérifie ta connexion à Internet ; au lycée, réessaie depuis un autre réseau.'),
  'CAR-610': f('erreur', 'Réponse illisible d’École Directe', 'La réponse d’École Directe n’a pas la forme attendue.', 'Réessaie plus tard ; si ça continue, regarde le journal de Cartable.'),
  'CAR-611': f('erreur', 'Chiffrement Windows indisponible', 'Les identifiants École Directe ne peuvent pas être gardés sur ce PC.', 'Ouvre ta session Windows normalement, puis réessaie.'),
  'CAR-612': f('erreur', 'Compte École Directe non pris en charge', 'Cartable ne lit que les comptes élève ; ce compte est un compte famille ou personnel.', 'Connecte-toi avec ton identifiant élève.'),
  'CAR-613': f('avertissement', 'Identifiants École Directe illisibles', 'Les identifiants enregistrés ne peuvent plus être déchiffrés (profil Windows changé ?).', 'Saisis de nouveau ton identifiant et ton mot de passe.'),
  'CAR-615': f('avertissement', 'École Directe redemande la sécurité', 'En se reconnectant, École Directe a posé de nouveau sa question de sécurité.', 'Réponds-y dans Paramètres → Connecteurs → École Directe.'),
  'CAR-616': f('erreur', 'Saisie École Directe invalide', 'L’identifiant, le mot de passe ou la réponse est vide, trop long ou inattendu.', 'Corrige la saisie, puis réessaie.'),
  'CAR-617': f('info', 'École Directe actualisé', 'Les notes, l’emploi du temps et la vie scolaire viennent d’être lus.', 'Rien à faire.'),
  'CAR-618': f('erreur', 'École Directe refuse la connexion', 'École Directe a répondu sans ouvrir de session (compte bloqué, mot de passe à changer, service en maintenance…).', 'Connecte-toi une fois sur le site d’École Directe pour voir le message, puis réessaie.'),
  'CAR-619': f('avertissement', 'Copie École Directe non enregistrée', 'Les dernières données n’ont pas pu être écrites sur ce PC.', 'Vérifie la place libre et les droits du dossier de Cartable.'),
  'CAR-620': f('info', 'Rubrique École Directe indisponible', 'Ton établissement n’ouvre pas une des rubriques (notes, emploi du temps ou vie scolaire) : elle reste vide.', 'Rien à faire.'),

  // Actualités de l'Accueil et emploi du temps dans l'Agenda (J6, travailleur accueil : CAR-650 à CAR-699)
  'CAR-650': f('avertissement', 'Actualités non enregistrées', 'Les actualités de l’Accueil n’ont pas pu être écrites sur ce PC : elles restent visibles jusqu’à la fermeture de Cartable.', 'Ouvre ta session Windows normalement et vérifie la place libre du dossier de Cartable.'),
  'CAR-651': f('avertissement', 'Actualités illisibles', 'Le fichier des actualités gardé sur ce PC n’a pas pu être relu : la liste repart à zéro.', 'Rien à faire ; les prochaines actualités s’afficheront normalement.'),
  'CAR-652': f('info', 'Emploi du temps indisponible', 'École Directe n’a pas donné l’emploi du temps de cette période (hors ligne, ou période trop lointaine).', 'Actualise École Directe ou reviens à la semaine en cours.'),

  // ---------- 7xx : lecteur PDF et pages Google ----------
  // Claude professeur (J7)
  'CAR-800': f('info', 'Claude prêt', 'La commande claude est installée et répond.', 'Rien à faire.'),
  'CAR-801': f('erreur', 'Claude introuvable', 'La commande claude n’est pas installée sur ce PC (ou ne répond pas).', 'Installe Claude Code, puis rouvre cette fenêtre.'),
  'CAR-802': f('erreur', 'Connexion à Claude expirée', 'Ta session Claude a expiré.', 'Clique sur « Se connecter » et connecte-toi dans la fenêtre qui s’ouvre.'),
  'CAR-803': f('avertissement', 'Limite d’usage de Claude atteinte', 'Ton abonnement Claude a atteint sa limite pour le moment.', 'Réessaie plus tard (la limite se renouvelle toute seule).'),
  'CAR-804': f('erreur', 'Claude n’a pas pu répondre', 'La commande claude s’est arrêtée sur une erreur.', 'Réessaie ; si ça continue, regarde le journal de Cartable.'),
  'CAR-805': f('info', 'Réponse arrêtée', 'Tu as arrêté la réponse de Claude.', 'Rien à faire.'),
  'CAR-806': f('erreur', 'Pièce jointe refusée', 'Une image ou un fichier joint est trop gros, introuvable ou illisible.', 'Joins un fichier de moins de 30 Mo, ou une zone plus petite.'),
  'CAR-808': f('erreur', 'Export PDF impossible', 'Le PDF n’a pas pu être écrit dans Documents\\Cartable Claude\\exports.', 'Vérifie la place libre sur le disque, puis réessaie.'),
  'CAR-807': f('avertissement', 'Conversation non enregistrée', 'La conversation n’a pas pu être écrite sur ce PC.', 'Vérifie la place libre sur le disque.'),
  'CAR-700': f('erreur', 'PDF illisible', 'Ce fichier PDF n’a pas pu être ouvert.', 'Ouvre-le dans le navigateur, ou télécharge-le de nouveau.'),
  'CAR-701': f('info', 'PDF protégé', 'Ce PDF est protégé par un mot de passe : Cartable ne l’ouvre pas.', 'Ouvre-le dans un autre lecteur.'),
  'CAR-703': f('avertissement', 'Google refuse la connexion dans Cartable', 'Google estime que le navigateur intégré n’est peut-être pas sécurisé.', 'Connecte-toi dans ton navigateur habituel, puis réessaie ici plus tard.'),
  'CAR-702': f('erreur', 'Page Google non chargée', 'La page Google n’a pas pu se charger dans Cartable.', 'Clique sur « Réessayer », ou vérifie ta connexion.')
} as const satisfies Record<string, FicheCode>

export type CodeCartable = keyof typeof FICHES

/** Index interne unique : code → fiche. */
export const CODES: Readonly<Record<CodeCartable, FicheCode>> = FICHES

/** Forme d'un code affichable (le nôtre ou celui d'un autre système : `CAR-112`, `SRV-101`…). */
export const FORME_CODE = /^[A-Z]{2,5}-\d{3,4}$/

export function estCodeCartable(code: unknown): code is CodeCartable {
  return typeof code === 'string' && Object.prototype.hasOwnProperty.call(FICHES, code)
}

/** Code de forme valide (le nôtre ou un code étranger, ex. `SRV-101`). */
export function estCodeValide(code: unknown): code is string {
  return typeof code === 'string' && FORME_CODE.test(code)
}

/**
 * Fiche d'un code : la nôtre pour un `CAR-…` connu, une fiche générique pour un code étranger valide (`SRV-…` du relais,
 * affiché tel quel), null sinon.
 */
export function ficheCode(code: string): FicheCode | null {
  if (estCodeCartable(code)) return CODES[code]
  if (!estCodeValide(code)) return null
  if (code.startsWith('SRV-')) {
    return f('avertissement', `Code du relais ${code}`, 'Ce code est envoyé par le relais Monitoring du serveur, tel quel.', 'Cherche-le dans les notes de Monitoring sur le serveur.')
  }
  return f('avertissement', `Code ${code}`, 'Ce code vient d’un autre système que Cartable, il est affiché tel quel.', 'Cherche-le dans la documentation de ce système.')
}

/** Texte d'info-bulle d'un code (survol). */
export function bulleCode(code: string): string {
  const fiche = ficheCode(code)
  return fiche ? `${code} : ${fiche.titre}. ${fiche.explication} ${fiche.quoiFaire}` : code
}

/** Ligne de journal avec son code : « [CAR-112] Serveur : … ». */
export function ligneJournal(code: string, message: string): string {
  return `[${code}] ${message}`
}

/** Code en tête d'un texte venu d'ailleurs (« SRV-101 : nginx arrêté ») : sépare le code du texte. */
export function extraireCode(texte: string): { code: string | null; texte: string } {
  const m = /^\s*\[?([A-Z]{2,5}-\d{3,4})\]?\s*[:—–-]?\s*(.*)$/s.exec(texte)
  if (!m || !m[2]) return { code: null, texte }
  return { code: m[1], texte: m[2] }
}

// ---------- Correspondances depuis les erreurs typées existantes ----------

const PAR_CODE_GOOGLE: Record<CodeErreurGoogle, CodeCartable> = {
  non_configure: 'CAR-201',
  non_connecte: 'CAR-202',
  refus: 'CAR-203',
  blocage_admin: 'CAR-204',
  testeur_manquant: 'CAR-205',
  client_invalide: 'CAR-206',
  portee: 'CAR-207',
  reconnexion: 'CAR-208',
  echange: 'CAR-209',
  delai: 'CAR-210',
  annule: 'CAR-211',
  reseau: 'CAR-212',
  api_desactivee: 'CAR-213',
  api_bloquee_admin: 'CAR-214',
  permission: 'CAR-215',
  quota: 'CAR-216',
  chiffrement: 'CAR-217',
  http: 'CAR-218',
  inconnue: 'CAR-219'
}

/** Code d'une erreur Google (`ErreurAffichee.code`). Une valeur inconnue donne « erreur inattendue ». */
export function codeGoogle(code: CodeErreurGoogle | string | null | undefined): CodeCartable {
  return (code && PAR_CODE_GOOGLE[code as CodeErreurGoogle]) || 'CAR-219'
}

/** Code de la pastille Google (Connecteurs, Drive…). */
export function codeEtatGoogle(etat: Pick<EtatGoogle, 'phase' | 'erreur'>): CodeCartable {
  switch (etat.phase) {
    case 'connecte':
      return 'CAR-200'
    case 'non_configure':
      return 'CAR-201'
    case 'deconnecte':
      return etat.erreur ? codeGoogle(etat.erreur.code) : 'CAR-202'
    case 'connexion':
      return 'CAR-220'
    case 'erreur':
      return codeGoogle(etat.erreur?.code)
  }
}

const PAR_CODE_NEXTCLOUD: Record<CodeErreurNextcloud, CodeCartable> = {
  adresse: 'CAR-301',
  non_connecte: 'CAR-302',
  reconnexion: 'CAR-303',
  injoignable: 'CAR-304',
  certificat: 'CAR-305',
  redirection: 'CAR-306',
  origine: 'CAR-307',
  maintenance: 'CAR-308',
  interdit: 'CAR-309',
  introuvable: 'CAR-310',
  conflit: 'CAR-311',
  modifie: 'CAR-312',
  verrouille: 'CAR-313',
  plein: 'CAR-314',
  trop_de_demandes: 'CAR-315',
  trop_gros: 'CAR-316',
  place: 'CAR-317',
  occupe: 'CAR-318',
  nom: 'CAR-319',
  jeton: 'CAR-320',
  reponse: 'CAR-321',
  chiffrement: 'CAR-322',
  disque: 'CAR-323',
  delai: 'CAR-324',
  annule: 'CAR-325',
  http: 'CAR-326',
  inconnue: 'CAR-327'
}

/** Code d'une erreur Nextcloud (`ErreurNextcloudAffichee.code`). */
export function codeNextcloud(code: CodeErreurNextcloud | string | null | undefined): CodeCartable {
  return (code && PAR_CODE_NEXTCLOUD[code as CodeErreurNextcloud]) || 'CAR-327'
}

/** Code de la pastille Nextcloud. */
export function codeEtatNextcloud(etat: Pick<EtatNextcloud, 'phase' | 'erreur'>): CodeCartable {
  switch (etat.phase) {
    case 'connecte':
      return 'CAR-300'
    case 'non_configure':
    case 'deconnecte':
      return etat.erreur ? codeNextcloud(etat.erreur.code) : 'CAR-302'
    case 'attente':
      return 'CAR-328'
    case 'injoignable':
      return 'CAR-304'
    case 'a_reconnecter':
      return 'CAR-303'
  }
}

/** Échecs de Wolfram|Alpha (src/main/wolfram/service.ts) → code. */
export const CODES_WOLFRAM = {
  sansCle: 'CAR-401',
  question: 'CAR-406',
  quotaLocal: 'CAR-402',
  occupe: 'CAR-407',
  cle: 'CAR-408',
  quota: 'CAR-409',
  delai: 'CAR-410',
  reseau: 'CAR-411',
  rien: 'CAR-412',
  illisible: 'CAR-413'
} as const satisfies Record<string, CodeCartable>
