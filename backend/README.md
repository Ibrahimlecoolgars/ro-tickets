# Backend RO TICKETS

API REST indépendante, construite avec Express.js et organisée en MVC.

## Responsabilités

- `modeles/` : accès aux données et règles liées à la persistance.
- `vues/` : format des réponses HTTP (JSON).
- `controleurs/` : orchestration des cas d'utilisation HTTP.
- `routes/` : déclaration des routes et association aux contrôleurs.
- `middleware/` : authentification, autorisation, validation et gestion des erreurs.
- `configuration/` : configuration validée, Prisma et Better Auth.

## Prérequis

- Node.js 22+
- PostgreSQL 16+
- Les variables `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` et `FRONTEND_URL`.

## Démarrage local

Depuis le dossier `backend/` :

1. Copier `.env.example` vers `.env`.
2. Utiliser le même `BETTER_AUTH_SECRET` que l'application historique.
3. Installer les dépendances avec `npm install`.
4. Générer Prisma depuis le schéma central : `npm run prisma:generate`.
5. Appliquer les migrations depuis le dossier backend : `npx prisma migrate deploy --schema ../prisma/schema.prisma`.
6. Lancer le serveur : `npm run dev`.

## Routes disponibles

| Méthode | Route | Usage |
|---|---|---|
| GET | `/api/v1/sante` | Vérifie Express et la connexion PostgreSQL |
| GET | `/api/v1/auth/session` | Lit la session Better Auth portée par le cookie existant |

Le backend utilise le même schéma Prisma, les mêmes tables de session et le même secret Better Auth que l'application Next.js. Cela permet de reconnaître une session existante sans créer un second système de comptes.

Le contrôle de session ne remplace pas encore l'ensemble des routes de connexion/inscription historiques. Les flux d'authentification seront basculés uniquement après migration et tests dédiés.

## Validation

- `npm run typecheck` : vérification TypeScript.
- `npm run build` : compilation du backend.
- `npm test` : tests HTTP de santé et de session.

## Migration en cours

Les routes métier sont encore servies par Next.js dans l'application historique. Elles seront migrées une par une vers Express, avec conservation des contrats HTTP et tests de non-régression. Ne pas supprimer les anciennes routes avant validation de leur équivalent.
