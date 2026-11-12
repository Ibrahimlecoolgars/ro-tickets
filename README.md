# RO TICKETS — MVP starter

Plateforme web de billetterie multi-pays (Afrique de l'Ouest), avec espace public, organisateur, administration et contrôle QR.

## Stack
- Next.js App Router + TypeScript
- Tailwind CSS
- Prisma + PostgreSQL
- Architecture de paiement par adaptateurs (Wave / Orange Money à connecter avec des identifiants marchands réels)

## Démarrage
1. Installer Node.js 20+ et PostgreSQL.
2. `cp .env.example .env`
3. Renseigner `DATABASE_URL` et `APP_URL`.
4. `npm install`
5. `npx prisma generate`
6. `npx prisma migrate deploy`
7. `npm run dev`

Ouvrir http://localhost:3000.

## Important — paiements
Les écrans et contrats d'intégration sont préparés, mais aucun paiement réel n'est activé dans ce starter. Il faut un compte marchand, les clés API officielles, les URLs de webhook HTTPS et des tests sandbox. Un billet ne doit être émis qu'après vérification serveur d'un webhook signé ou d'une confirmation API authentifiée. Ne jamais faire confiance au seul retour navigateur.

Pour le checkout Wave, le navigateur réutilise la même référence après une coupure réseau. Le serveur associe cette référence à une empreinte HMAC du panier, du mode de paiement et des coordonnées; une référence rejouée avec une intention différente est refusée. Si la création de session a eu une réponse réseau incertaine, le serveur attend la fin du verrou de reprise puis recherche la session Wave par `client_reference` avant d'en créer une autre. Une session retrouvée n'est acceptée que si son montant et sa devise correspondent à la commande.

## Sécurité à compléter avant production
- Authentification et RBAC (client, organisateur, contrôleur, admin)
- Sessions sécurisées, MFA pour les admins
- Vérification de signature des webhooks et idempotence
- Journal d'audit, rate limiting, protection anti-fraude
- QR aléatoires signés/opaques, validation atomique anti double-scan
- Politique de remboursement, KYC organisateurs, conformité fiscale et données personnelles
- Tests automatisés, sauvegardes et supervision

## Périmètre de cette première livraison
Prototype d'interface + schéma de données et contrats de paiement/scan. Ce n'est pas encore une plateforme déployée ni un système de paiement actif.

## Décision d'exploitation
- Pays d'immatriculation prévu : Sénégal.
- Marché commercial visé : Afrique de l'Ouest dès le lancement.
- Devise de référence initiale : XOF pour le Sénégal et les pays UEMOA ; devise locale par pays à gérer explicitement pour les autres marchés.
- Les contrats marchands, obligations fiscales, règles de protection des données et modalités de reversement doivent être validés avec des professionnels compétents avant lancement.

## Routes de démonstration ajoutées
- `/` : vitrine et événements de démonstration.
- `/organizer` : tableau de bord organisateur avec données fictives.
- `/events/[slug]` : fiche événement de démonstration.
- `/api/health` : statut technique minimal.

Les données affichées sur les pages de démonstration ne sont pas des ventes ou événements réels.


## Version 0.3 — CRM, messagerie et préparation hors ligne

### CRM clients
- Modèle `Customer` indépendant d'un compte utilisateur : un achat invité peut alimenter une fiche client via son numéro E.164.
- Historique des commandes lié au client.
- Consentements distincts pour les communications transactionnelles et marketing, par canal.
- Page de démonstration `/organizer/customers` (données fictives).

### WhatsApp et SMS
- Contrats de fournisseurs séparés dans `src/lib/messaging/`.
- Modèle `MessageLog` prévu pour une file d'envoi, les tentatives et les accusés de réception.
- Les connecteurs sont volontairement inactifs tant que les comptes fournisseurs, identifiants, modèles WhatsApp et webhooks ne sont pas configurés. Aucun message réel n'est envoyé dans cette version.
- Les confirmations de billets devront être déclenchées uniquement après validation serveur du paiement. Les campagnes marketing nécessitent un consentement explicite, révocable et traçable.

### Préparation hors ligne
- Depuis `/organizer/check-in`, un organisateur ou un contrôleur assigné associe un appareil à un événement publié et télécharge les empreintes SHA-256 des billets payés et valides. Le serveur ne transmet ni code QR en clair ni fiche client dans ce manifeste.
- Le manifeste est paginé, conservé dans IndexedDB et expire après 24 heures. Une clé aléatoire propre à l'appareil est conservée localement; seule son empreinte est conservée en base. L'organisateur peut révoquer un appareil depuis la page de contrôle.
- Le service worker met en cache `/offline-checkin.html` et son script afin d'ouvrir l'écran autonome après une coupure ou un rechargement. L'appareil doit être préparé avant l'événement et le site déployé en HTTPS (localhost est accepté en développement).
- Hors réseau, seuls les billets présents dans le manifeste sont reconnus. Le contrôle reste provisoire et la même empreinte ne peut être rescannée sur ce même appareil. Les contrôles sont journalisés localement puis synchronisés au serveur avec une clé idempotente.
- À la synchronisation, PostgreSQL arbitre les scans concurrents dans une transaction, enregistre le résultat et son journal d'audit. Les conflits sont conservés pour revue. Deux appareils isolés ne peuvent pas connaître en temps réel le scan effectué par l'autre : le second contrôle sera signalé au retour du réseau.
- Les ventes cash peuvent aussi être mises en file localement, mais aucun billet n'est valide avant confirmation par le serveur. Une saturation du stock entre la vente locale et la synchronisation nécessite une résolution manuelle.
- La clé d'appareil et les empreintes sont accessibles au navigateur de cet appareil : n'autorise que des appareils contrôlés par l'équipe et révoque-les après l'événement. La synchronisation exige une session organisateur active.

### Vérification locale

```bash
npm test
npx tsc --noEmit
npm run build
```

### Avant toute mise en production
1. Choisir le fournisseur SMS et obtenir l'accès officiel WhatsApp Business Cloud API.
2. Implémenter l'outbox transactionnelle avec worker, retries bornés, clés d'idempotence et webhooks vérifiés.
3. Remplacer le limiteur Better Auth en mémoire par un stockage partagé; configurer vérification d'adresse, récupération de compte, MFA admin, supervision et sauvegardes restaurées en exercice.
4. Tester sur de vrais appareils la coupure, le redémarrage du navigateur, l'expiration du manifeste, la révocation et les conflits entre contrôleurs.
5. Tester les parcours de paiement tardif, de remboursement et de réconciliation avec les environnements sandbox Wave et Orange Money.

**Statut :** le contrôle hors ligne fonctionne dans le navigateur préparé et ses routes sont protégées; les tests automatisés actuels couvrent la validation du protocole. Les tests de bout en bout authentifiés, les paiements marchands, la messagerie réelle et le déploiement restent à faire.


## v0.4 — Workflow de validation des événements

Nouvelles pages de démonstration :
- `/organizer/events/new` : formulaire de création et soumission d'un événement.
- `/admin/review` : file de modération avec approbation ou refus motivé.
- Le bouton « Créer un événement » du tableau de bord ouvre maintenant le formulaire.
- Le schéma Prisma ajoute les statuts `PENDING_REVIEW` et `REJECTED`, ainsi que les métadonnées de revue.

### Tester le parcours
1. Depuis `/organizer`, choisir « Créer un événement ».
2. Remplir le formulaire et soumettre.
3. Ouvrir `/admin/review`.
4. Approuver l'événement ou le refuser avec un motif.

**État actuel :** la création d'événement et la modération utilisent PostgreSQL. La modération et l'espace organisateur sont protégés par rôle côté serveur. Le tableau de bord organisateur conserve encore des chiffres de démonstration.

## v0.5 — Comptes et rôles

- Connexion et inscription par e-mail et mot de passe avec Better Auth et sessions PostgreSQL.
- Les inscriptions publiques créent uniquement un compte `ORGANIZER`. Le rôle n'est pas accepté depuis le formulaire.
- L'espace organisateur, la création d'événements, l'administration et les routes de modération vérifient la session et le rôle côté serveur.
- Les événements créés sont liés à l'utilisateur connecté ; les décisions de modération sont ajoutées au journal d'audit.
- Le limiteur de tentatives Better Auth utilise PostgreSQL et partage les compteurs entre instances.

### Configuration locale

Définir `BETTER_AUTH_URL` et générer un secret unique pour `BETTER_AUTH_SECRET` dans `.env`. Ne pas réutiliser le secret de développement en production. Pour un environnement qui possède déjà la base, appliquer les migrations versionnées puis générer le client :

```bash
npx prisma migrate deploy
npx prisma generate
```

Pour donner le rôle administrateur, créer d'abord le compte avec `/register`, puis un opérateur de base de données peut promouvoir explicitement son adresse :

```sql
UPDATE "User" SET "role" = 'ADMIN' WHERE "email" = 'admin@example.com';
```

La vérification d'adresse et la réinitialisation de mot de passe nécessitent encore un fournisseur d'e-mail. Elles ne sont pas activées ; les configurer avant d'ouvrir les inscriptions au public. Le rôle `CUSTOMER` n'a pas encore de parcours d'achat rattaché à un compte.

## Agents de contrôle

- Un compte contrôleur doit exister et porter le rôle global `SCANNER`. L'inscription publique ne peut pas attribuer ce rôle.
- Après vérification de l'identité, un opérateur administrateur peut promouvoir un compte existant :

```sql
UPDATE "User" SET "role" = 'SCANNER' WHERE "email" = 'controleur@example.com';
```

- L'organisateur assigne ensuite le compte à ses événements depuis `/organizer/agents`. Les contrôleurs voient et scannent uniquement les événements qui leur sont assignés.
- Révoquer un agent révoque aussi ses appareils hors ligne associés à cet événement. La migration `20261114000000_add_event_agents` est additive et conserve les données existantes.
- Les administrateurs peuvent promouvoir les comptes existants vers `SCANNER`, `ORGANIZER` ou `CUSTOMER` depuis `/admin/users`. Les comptes `ADMIN` sont protégés; le premier administrateur reste une promotion opérateur documentée ci-dessus. Tout changement de rôle ferme les sessions et révoque les affectations et appareils actuels.
