# Backend RO TICKETS

API REST indépendante, construite avec Express.js et organisée en MVC.

## Responsabilités

- `modeles/` : accès aux données et règles liées à la persistance.
- `vues/` : format des réponses HTTP (JSON).
- `controleurs/` : orchestration des cas d'utilisation HTTP.
- `routes/` : déclaration des routes et association aux contrôleurs.
- `middleware/` : sécurité, validation transversale et gestion des erreurs.
- `configuration/` : configuration validée au démarrage.

## Démarrage local

1. Copier `.env.example` vers `.env`.
2. Renseigner les variables d'environnement.
3. Installer les dépendances avec `npm install`.
4. Lancer `npm run dev`.

Route de contrôle : `GET /api/v1/sante`.

## Migration en cours

Les routes métier sont encore servies par Next.js dans l'application historique. Elles seront migrées une par une vers Express, avec conservation des contrats HTTP et tests de non-régression. Ne pas supprimer les anciennes routes avant validation de leur équivalent.
