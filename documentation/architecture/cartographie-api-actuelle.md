# Cartographie initiale des API historiques

## Constat

Les routes REST sont actuellement hébergées dans l'App Router Next.js sous `app/api`. Elles utilisent notamment `NextResponse`, Prisma directement et des gardes d'autorisation internes. Elles ne sont donc pas encore indépendantes de Next.js.

La migration doit remplacer ces dépendances par Express Request/Response, les middlewares communs et les services métier sans modifier les contrats publics.

## Inventaire des domaines

| Domaine | Routes historiques | Responsabilité |
|---|---|---|
| Santé | `/api/health` | Contrôle technique |
| Authentification | `/api/auth/[...all]` | Better Auth |
| Public | `/api/events`, `/api/checkout` | Consultation/création d'événements et commande |
| Paiements | `/api/payments/wave/webhook` | Réception et traitement des webhooks |
| Administration | `/api/admin/events`, `/api/admin/fees`, `/api/admin/orders`, `/api/admin/orders/cancel`, `/api/admin/orders/refund-cash`, `/api/admin/payment-reconciliation`, `/api/admin/permissions`, `/api/admin/users`, `/api/admin/users/[userId]/role` | Gestion centrale, permissions, remboursements et rapprochement |
| Organisateur | `/api/organizer/cash-sales`, `/api/organizer/cash-sales/confirm`, `/api/organizer/cash-sales/pending`, `/api/organizer/events/[eventId]/agents`, `/api/organizer/events/[eventId]/ambassadors`, `/api/organizer/reports/summary` | Ventes, équipes, ambassadeurs et rapports |
| Contrôle | `/api/organizer/check-in`, `/api/organizer/check-in/phone` | Validation des billets |
| Mode hors ligne | `/api/organizer/offline/devices`, `/api/organizer/offline/devices/[deviceId]`, `/api/organizer/offline/manifest`, `/api/organizer/offline/sync` | Appareils, manifestes et synchronisation |

## Couplages à traiter

1. **Transport HTTP :** remplacer les usages `NextRequest`/`NextResponse` par les objets Express.
2. **Authentification :** remplacer l'adaptateur Next.js de Better Auth par un branchement Node/Express compatible, sans perdre les sessions existantes.
3. **Autorisations :** extraire les vérifications de rôles et de permissions dans des middlewares réutilisables.
4. **Persistance :** isoler les accès Prisma dans les modèles/repositories et garder les transactions dans la couche métier appropriée.
5. **Fichiers :** vérifier le stockage des médias ; aucun chemin local de l'instance Web ne doit être considéré comme stockage durable.
6. **Paiements :** préserver les signatures de webhook, l'idempotence, les empreintes de commande et les transitions de statut.
7. **Hors ligne :** préserver les identifiants d'opération, les protections anti-rejeu et l'atomicité anti double-scan.

## Ordre de migration recommandé

1. Santé et configuration, puis authentification.
2. Lecture publique des événements.
3. Commandes et inventaire, avec tests d'idempotence.
4. Paiements et webhooks.
5. Ventes comptant et commissions ambassadeurs.
6. Administration et remboursements.
7. Check-in et protocole hors ligne.

Chaque route migrée doit avoir un test HTTP de contrat, un test d'autorisation et, lorsque nécessaire, un test d'idempotence. La route Next.js reste active tant que son équivalent Express n'est pas validé et que le frontend n'a pas basculé.
