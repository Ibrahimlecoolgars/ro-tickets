# ADR 0001 — Séparation frontend/backend et architecture MVC

- **Statut :** acceptée
- **Date :** 2026-11-30

## Décision

RO TICKETS adopte une séparation physique entre les applications clientes et le serveur :

- `frontend/web` : Next.js pour le site public et les espaces Web.
- `frontend/mobile` : React Native + Expo pour iOS et Android.
- `backend` : API REST Express.js, organisée en MVC.
- PostgreSQL et Prisma restent la couche de persistance.
- Le backend reste un monolithe modulaire ; aucun microservice n'est introduit à ce stade.

## Règles MVC

- **Modèle :** accès aux données, persistance et règles métier.
- **Vue :** représentation des réponses HTTP, principalement JSON.
- **Contrôleur :** orchestration de la requête et de la réponse.
- **Route :** association d'une URL et d'une méthode HTTP à un contrôleur.
- **Middleware :** authentification, autorisation, validation et gestion transversale.

Les contrôleurs ne doivent pas contenir de requêtes Prisma complexes. Les règles métier seront progressivement extraites dans des services applicatifs lorsque leur réutilisation ou leur complexité le justifie, sans créer une couche artificielle pour chaque fonction.

## Authentification et données

Le backend et l'application Web partagent PostgreSQL, le schéma Prisma et les tables Better Auth. Le serveur Express instancie Better Auth avec la même configuration de compatibilité (nom d'application, mapping du champ `name`, champ `role`, politique de mot de passe, limitation de débit et secret).

Le premier endpoint Express expose uniquement la lecture de session. Il ne crée pas encore de nouvelle voie de connexion/inscription. Les cookies et sessions existants doivent rester valides pendant la migration. Le secret Better Auth doit être identique dans les deux processus et ne doit jamais être commité.

## Contraintes de migration

1. Aucun changement destructif de schéma sans migration réversible ou stratégie de retour.
2. Les contrats API existants sont documentés avant leur remplacement.
3. Les routes Next.js restent disponibles pendant la migration d'une fonctionnalité.
4. Chaque domaine migré doit avoir des tests de non-régression.
5. Les secrets, clés de paiement et fichiers d'environnement ne sont jamais commités.
6. Aucun PR existant n'est fusionné automatiquement dans le cadre de cette refonte.

## Nomenclature

Le français est utilisé pour les noms internes des nouveaux dossiers, fichiers, fonctions et variables lorsque cela reste naturel. Les noms imposés par les frameworks, dépendances, protocoles, tables historiques et contrats publics sont conservés tant que leur renommage pourrait casser la compatibilité.
