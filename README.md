# RO TICKETS

Plateforme de billetterie multi-pays pour l'Afrique de l'Ouest.

## Architecture du dépôt

- `frontend/web/` : application Next.js (site public, espace organisateur, administration et routes historiques en transition).
- `backend/` : API REST Express.js structurée en MVC, réutilisable par le futur client mobile.
- `prisma/` : schéma PostgreSQL et migrations partagés par les applications.
- `documentation/` : contrats API, architecture, sécurité et plan de migration.

Le frontend Web et le backend API ont chacun leurs dépendances et leurs scripts. Le schéma Prisma reste central afin d'éviter deux modèles de données divergents.

## Démarrage local

Prérequis : Node.js 22+ et PostgreSQL 16+.

### 1. Base de données

Configurer `DATABASE_URL` dans les fichiers d'environnement locaux. Appliquer les migrations depuis l'application Web :

```bash
cd frontend/web
cp .env.example .env
npm ci
npx prisma generate --schema ../../prisma/schema.prisma
npx prisma migrate deploy --schema ../../prisma/schema.prisma
```

### 2. Frontend Web

Depuis `frontend/web/` :

```bash
npm run dev
```

Ouvrir http://localhost:3000.

### 3. Backend API

Dans un second terminal, depuis `backend/` :

```bash
cp .env.example .env
npm install
npm run prisma:generate
npx prisma migrate deploy --schema ../prisma/schema.prisma
npm run dev
```

L'API écoute par défaut sur http://localhost:4000/api/v1.

## Tests

```bash
cd frontend/web && npm test && npx tsc --noEmit && npm run build
cd ../../backend && npm test && npm run typecheck && npm run build
```

Les workflows GitHub Actions exécutent les validations Web et Backend séparément sur PostgreSQL 16.

## Paiements et mise en production

Les paiements réels restent conditionnés aux comptes marchands, secrets API officiels, webhooks HTTPS et validations sandbox. Aucun paiement ne doit être considéré comme confirmé sur la seule base d'un retour navigateur. Ne jamais committer de secrets.
