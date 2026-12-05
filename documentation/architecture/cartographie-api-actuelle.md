# Cartographie des API et état de migration

## État général

Le frontend Next.js est physiquement isolé dans `frontend/web/`. Le backend Express/TypeScript est dans `backend/`, avec le schéma et les migrations Prisma centralisés dans `prisma/`.

La migration des routes reste progressive : **les routes Next.js historiques restent actives** tant que leur équivalent Express n'a pas été validé et que le frontend n'a pas été basculé. Il n'y a donc pas encore de suppression de route historique.

## Inventaire et correspondance

| Domaine historique | Routes Next.js conservées | Équivalent Express existant | État |
|---|---|---|---|
| Santé | `/api/health` | `GET /api/v1/sante` | Backend disponible ; bascule frontend à faire |
| Authentification | `/api/auth/[...all]` | `/api/v1/auth/session` pour lecture de session ; Better Auth reste servi par son handler Next.js | Partiel, ne pas retirer le handler Better Auth |
| Public / événements | `/api/events` | `/api/v1/evenements` | Lecture publique disponible ; vérifier parité des paramètres et réponses |
| Commandes / checkout | `/api/checkout` | `/api/v1/commandes` | Création de commande disponible ; vérifier parité complète |
| Webhook Wave | `/api/payments/wave/webhook` | `/api/v1/paiements/wave/webhook` | Backend disponible ; tests de signature/idempotence à maintenir |
| Ventes comptant | `/api/organizer/cash-sales`, `/confirm`, `/pending` | `/api/v1/organisateur/commandes-especes` | Opérations backend disponibles ; parité des trois actions à confirmer |
| Portefeuille organisateur | Utilisé par les vues organisateur | `/api/v1/organisateur/portefeuille` | Backend disponible |
| Contrôle billets | `/api/organizer/check-in`, `/phone` | `/api/v1/organisateur/controle-billets` | Backend disponible ; test d'autorisation requis |
| Mode hors ligne | `/api/organizer/offline/devices`, `/:deviceId`, `/manifest`, `/sync` | `/api/v1/organisateur/hors-ligne` | Backend disponible ; tests PostgreSQL de session, billet payé, rejeu et double scan |
| Événements organisateur | Routes historiques de gestion d'événements | `/api/v1/organisateur/evenements` | Backend disponible ; vérifier parité des champs et permissions |
| Agents | `/api/organizer/events/[eventId]/agents` | `GET/POST/DELETE /api/v1/organisateur/evenements/:eventId/agents` | Express ajouté ; tests d’intégration en cours |
| Ambassadeurs | `/api/organizer/events/[eventId]/ambassadors` | `GET/POST/DELETE /api/v1/organisateur/evenements/:eventId/ambassadors` | Express ajouté ; tests d’intégration en cours |
| Rapports | `/api/organizer/reports/summary` | `GET /api/v1/organisateur/rapports/summary` | Express ajouté ; test d’intégration en cours |
| Administration événements | `/api/admin/events`, `/[id]/review` | `GET/PATCH /api/v1/admin/events` et `/events/:id/review` | Express ajouté ; CI à valider, tests d’autorisation à compléter |
| Paramètres des frais | `/api/admin/fees` | `GET/PUT /api/v1/admin/fees` | Express ajouté ; permission SETTINGS_MANAGE et audit ; CI à valider |\n| Annulations/remboursements/réconciliation | `/api/admin/orders/cancel`, `/orders/refund-cash`, `/payment-reconciliation` | Aucun équivalent | À migrer ; domaine financier sensible |
| Administration accès | `/api/admin/permissions`, `/users`, `/users/[userId]/role` | `GET/POST/PATCH /api/v1/admin/permissions`, `GET /admin/users`, `PATCH /admin/users/:userId/role` | Express ajouté ; permissions super-admin et invalidation des sessions ; CI à valider |

> « Backend disponible » signifie qu'une route Express existe. Cela ne prouve pas à lui seul une équivalence fonctionnelle complète avec l'ancienne route Next.js. La comparaison des contrats, permissions, erreurs et effets de bord reste obligatoire avant bascule.

## Routes et contrôleurs Express actuellement enregistrés

Le routeur central `backend/src/routes/index.ts` enregistre les domaines suivants :

- Santé : `/sante`
- Session : `/auth`
- Événements publics : `/evenements`
- Événements organisateur et agents : `/organisateur/evenements` et `/:eventId/agents`\n- Ambassadeurs : `/:eventId/ambassadors`\n- Rapports organisateur : `/organisateur/rapports/summary`
- Commandes : `/commandes`
- Paiements Wave : `/paiements/wave`
- Commandes espèces : `/organisateur/commandes-especes`
- Portefeuille organisateur : `/organisateur/portefeuille`
- Contrôle billets : `/organisateur/controle-billets`
- Synchronisation hors ligne et appareils : `/organisateur/hors-ligne`\n- Administration : `/admin` (événements, frais, utilisateurs et permissions)

## Couplages à traiter

1. **Transport HTTP :** remplacer les usages `NextRequest`/`NextResponse` par les objets Express.
2. **Authentification :** garder la compatibilité des sessions Better Auth pendant l'extraction du transport ; ne pas supprimer prématurément le handler Next.js.
3. **Autorisations :** centraliser les rôles et permissions dans des middlewares réutilisables.
4. **Persistance :** isoler les accès Prisma dans les modèles/repositories et garder les transactions dans la couche métier appropriée.
5. **Fichiers :** garantir un stockage média durable, indépendant du disque éphémère du serveur Web.
6. **Paiements :** préserver signatures webhook, idempotence, références de commande et transitions d'état.
7. **Hors ligne :** préserver les identifiants d'opération, protections anti-rejeu et atomicité anti double-scan.

## Ordre de migration restant

1. Finaliser la parité contractuelle des domaines Express déjà présents.
2. Migrer agents et ambassadeurs, avec permissions organisateur et tests de propriété d'événement.
3. Finaliser tests et parité des routes d’administration déjà ajoutées ; migrer annulations, remboursements et réconciliation avec garde-fous financiers.
4. Basculer le frontend domaine par domaine vers l'API Express.
5. Retirer une route Next.js uniquement après bascule vérifiée, tests de non-régression et absence d'appelant historique.

Chaque route migrée doit avoir un test HTTP de contrat, un test d'autorisation et, lorsque nécessaire, un test d'idempotence. Les API publiques ne doivent pas changer de forme sans versionnement explicite.
