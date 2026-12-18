# Règles de confidentialité de Cartable

Dernière mise à jour : 19 décembre 2026.

Cartable est une application de bureau personnelle pour Windows, qui rassemble au même endroit les cours, les mails,
les fichiers et l'agenda d'un élève. Elle s'installe et tourne sur le PC de son utilisateur. Elle n'a pas de serveur à
elle et ne crée aucun compte.

## Données Google utilisées

Après la connexion du compte Google, Cartable accède seulement à ce dont elle a besoin pour l'afficher sur le PC :

- **Google Classroom**, en lecture : les classes, les devoirs, les supports, les rubriques et la liste des enseignants.
- **Gmail** : lecture des messages et des pièces jointes ; la seule modification faite est de marquer un message comme
  lu ou non lu, quand l'utilisateur le demande.
- **Google Drive**, en lecture : les fichiers, pour les afficher et les ouvrir.
- **Google Agenda** : lecture des agendas, et l'agenda « Évaluations (Cartable) » que Cartable crée pour les
  évaluations ajoutées par l'utilisateur ; Cartable ne modifie pas les autres agendas.
- L'adresse e-mail du compte, pour afficher quel compte est connecté.

## Ce que Cartable fait de ces données

- Elles restent sur le PC de l'utilisateur. Elles ne sont envoyées à aucun serveur tiers : Cartable ne parle qu'aux
  services Google eux-mêmes pour les lire.
- La connexion (jeton) et les copies gardées sur le PC sont chiffrées avec le chiffrement de Windows (DPAPI), liées à la
  session Windows de l'utilisateur.
- Aucune publicité, aucune revente, aucun partage, aucune analyse ni mesure d'audience.
- Les autres services que l'utilisateur choisit de connecter (son propre cloud Nextcloud, son propre serveur, les
  questions de mathématiques envoyées à Wolfram|Alpha au clic) ne reçoivent aucune donnée Google.

L'utilisation et le transfert vers toute autre application des informations reçues des API Google respectent les
[Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy), y compris
les exigences d'utilisation limitée (Limited Use).

## Retirer l'accès

- Dans Cartable : Paramètres → Connecteurs → Google → « Déconnecter ».
- Ou depuis le compte Google : https://myaccount.google.com/permissions.

Désinstaller Cartable supprime l'application ; ses données chiffrées restent illisibles en dehors de la session
Windows de l'utilisateur.

## Contact

Pour toute question, ouvrir un ticket sur la page « Issues » du dépôt :
https://github.com/louismauger1832/cartable/issues
