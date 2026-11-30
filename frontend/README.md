# Frontend RO TICKETS

Ce dossier accueillera les applications clientes indépendantes du backend.

- `web/` : application Web Next.js.
- `mobile/` : application iOS et Android avec React Native + Expo.

## État de migration

Le frontend Next.js historique se trouve encore à la racine du dépôt. Son déplacement vers `frontend/web/` sera réalisé après préparation des chemins d'import, des variables d'environnement, des scripts et de la CI. Les routes API Next.js seront migrées vers Express avant leur retrait.
