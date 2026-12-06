# RO TICKETS Web

Application Next.js App Router indépendante, déplacée dans ce dossier lors de la séparation physique du monorepo.

## Développement

Depuis `frontend/web/` :

```bash
cp .env.example .env
npm ci
npx prisma generate --schema ../../prisma/schema.prisma
npm run dev
```

Le schéma et les migrations Prisma restent centralisés à la racine du dépôt. Les routes `app/api` sont conservées temporairement pour assurer la compatibilité historique pendant leur migration progressive vers `backend/`.

## Scripts

- `npm run dev` : serveur local.
- `npm test` : tests du frontend et des routes historiques.
- `npx tsc --noEmit` : vérification TypeScript.
- `npm run build` : build de production.
