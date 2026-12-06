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
- Pour Wave : `APP_URL` (HTTPS en production), `WAVE_API_KEY`, `WAVE_WEBHOOK_SECRET` et `TICKET_SIGNING_SECRET`.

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
| GET | `/api/v1/evenements` | Liste les événements publiés avec filtres et pagination |
| GET | `/api/v1/evenements/:slug` | Détail public d'un événement publié |
| GET/POST/PATCH | `/api/v1/organisateur/evenements` | Liste, crée et modifie les événements de l'organisateur connecté |
| POST | `/api/v1/commandes` | Crée une commande publique avec réservation de stock et idempotence |
| POST | `/api/v1/paiements/wave/:reference/initialiser` | Initialise ou récupère une session Wave existante |
| POST | `/api/v1/paiements/wave/webhook` | Vérifie la signature Wave, confirme le paiement, crédite une recharge de réserve vérifiée ou émet les billets |
| POST | `/api/v1/paiements/wave/portefeuille/recharger` | Crée ou reprend une demande de recharge Wave de la réserve (organisateur authentifié, XOF) |
| GET | `/api/v1/organisateur/portefeuille?currency=XOF` | Consulte le solde, les 50 dernières écritures et les 20 dernières recharges de l'organisateur |
| GET | `/api/v1/organisateur/commandes-especes/en-attente` | Liste les commandes espèces en attente de l'organisateur |
| POST | `/api/v1/organisateur/commandes-especes/:orderId/confirmer` | Confirme l'encaissement espèces et émet les billets atomiquement |
| POST | `/api/v1/organisateur/controle-billets/qr` | Contrôle un billet QR en ligne, vérifie le paiement et empêche le double scan |
| POST | `/api/v1/organisateur/controle-billets/telephone` | Recherche les billets d’un acheteur par téléphone ou confirme leur contrôle |
| GET/POST | `/api/v1/organisateur/hors-ligne/devices` | Liste ou crée les appareils autorisés ; la clé secrète n’est affichée qu’une fois |\n| DELETE | `/api/v1/organisateur/hors-ligne/devices/:deviceId` | Révoque un appareil et journalise l’action |\n| GET | `/api/v1/organisateur/hors-ligne/manifest?eventId=...` | Télécharge les hashes de billets payés, par pages de 1 000 |\n| POST | `/api/v1/organisateur/hors-ligne/sync` | Synchronise les contrôles hors ligne avec idempotence par appareil/opération |

Les confirmations Wave et espèces ajoutent les notifications autorisées (WhatsApp/SMS) dans `MessageLog` au sein de la transaction de paiement. Les recharges de réserve sont créditées uniquement après vérification du webhook signé, de la référence, du montant et de la devise ; la transition d'état et l'écriture de crédit sont atomiques et idempotentes. Aucun fournisseur externe n'est appelé depuis le contrôleur : un worker séparé devra consommer les messages `QUEUED`, appliquer les retries et renseigner les statuts fournisseur.

Le backend utilise le même schéma Prisma, les mêmes tables de session et le même secret Better Auth que l'application Next.js. Cela permet de reconnaître une session existante sans créer un second système de comptes.

Le contrôle de session ne remplace pas encore l'ensemble des routes de connexion/inscription historiques. Les flux d'authentification seront basculés uniquement après migration et tests dédiés.

### Outbox notifications

- Les événements de paiement écrivent les messages transactionnels dans `MessageLog` dans la même transaction que la confirmation.
- Le worker est exposé par `traiterFileNotifications(fournisseur, { limite })` dans `src/services/outbox-notifications-worker.ts`. Il doit être lancé par un processus worker séparé, avec un adaptateur fournisseur injecté ; aucun fournisseur ni identifiant secret n'est présumé.
- Les messages sont réservés avec `FOR UPDATE SKIP LOCKED`, un bail de cinq minutes et un maximum de cinq tentatives. Les délais de reprise augmentent progressivement, jusqu'à une heure.
- L'adaptateur reçoit l'identifiant du message comme `idempotencyKey`. Il doit le transmettre au fournisseur lorsque celui-ci prend en charge l'idempotence, afin de réduire les doubles envois en cas de crash après acceptation par le fournisseur.
- Les erreurs définitives restent en `FAILED` pour traitement opérationnel. Les statuts de livraison nécessiteront les webhooks du fournisseur.
- Ne jamais activer le worker de production avant d'avoir configuré un adaptateur réel, ses secrets, ses modèles approuvés et ses limites de débit.

## Validation

- `npm run typecheck` : vérification TypeScript.
- `npm run build` : compilation du backend.
- `npm test` : tests HTTP des routes de santé, événements, commandes, paiements Wave et encaissements espèces, y compris le crédit unique d'une recharge Wave, le rejet d'un montant incohérent, ainsi que le worker outbox (envoi réussi et reprise après erreur).

**Base de test obligatoire :** `npm test` exécute des tests d'intégration qui écrivent dans le registre financier append-only. Utiliser une base PostgreSQL jetable dédiée aux tests, jamais une base de développement partagée ni une base de production. Les écritures de portefeuille des tests sont volontairement conservées dans cette base ; la CI crée un PostgreSQL neuf pour chaque exécution.

### Architecture multi-prestataires de paiement

Le socle indépendant des prestataires est préparé dans `src/services/paiements/` :

- `types-fournisseur-paiement.ts` définit le contrat commun : création de session, retour de paiement normalisé et vérification de webhook.
- `registre-fournisseurs-paiement.ts` référence uniquement les adaptateurs explicitement enregistrés au démarrage. Il ne sélectionne aucun fournisseur par défaut. `configuration/initialiser-fournisseurs-paiement.ts` n'enregistre Wave que si la clé API et le secret webhook sont renseignés (les valeurs factices de `.env.example` sont ignorées).
- Les identifiants prévus incluent Wave, PayDunya, PayTech, CinetPay et Orange Money. Leur présence dans le type ne signifie pas que leur intégration ou leur activation est disponible.
- L'adaptateur Wave implémente maintenant ce contrat : l'initialisation des paiements de commande, les recharges de portefeuille et la vérification des webhooks passent par le registre. Les références métier stables permettent de retrouver les sessions existantes.
- Chaque adaptateur devra conserver l'idempotence, vérifier la signature des webhooks, valider montant/devise/référence et traduire les statuts externes vers le modèle métier.
- Les secrets API restent dans les variables d'environnement ou le gestionnaire de secrets ; ils ne doivent jamais être enregistrés dans le dépôt, le frontend ou les journaux.

À ce stade, Wave est branché au contrat commun lorsque ses deux secrets sont configurés. Aucun nouvel agrégateur n'est connecté ou activé. PayDunya peut être préparé sans ses documents KYC ni ses clés de production, mais son adaptateur ne sera implémenté qu'à partir de sa documentation technique vérifiée.

## Migration en cours

Les routes métier sont encore servies par Next.js dans l'application historique. Elles seront migrées une par une vers Express, avec conservation des contrats HTTP et tests de non-régression. Ne pas supprimer les anciennes routes avant validation de leur équivalent.
