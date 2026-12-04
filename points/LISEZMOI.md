# Points de lecture par pays

Un point est un petit serveur loué dans un pays. Il lit seulement les sources de ce pays qui ne répondent pas à GitHub.

Règles : une seule adresse fixe par pays, le vrai nom du robot, robots.txt respecté. Un refus est définitif.
Pas d'adresses tournantes ni de connexions de particuliers.

Installer : louer un serveur Ubuntu à votre nom, créer dessus une clé SSH, l'ajouter dans GitHub
(Settings > Deploy keys, « Allow write access »), puis lancer `points/installer.sh <pays> <clé>`.
Une clé par serveur. Pour couper un point : supprimer sa clé et sa branche `point-<pays>`.

Cette clé peut écrire dans tout le dépôt : protégez la branche `main` avant d'en créer une.
