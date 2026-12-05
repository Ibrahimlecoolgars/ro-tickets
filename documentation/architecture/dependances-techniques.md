# Cartographie des dépendances techniques — RO TICKETS

État observé sur `refactor/architecture-mvc-separation`. Cette cartographie décrit les dépendances visibles dans le backend extrait et les points qui doivent être vérifiés avant le basculement complet. Elle ne présume pas que toutes les routes historiques ont été migrées.

## 1. Vue d'ensemble

```text
Frontend Web (Next.js) ─┐
                       ├── API REST /api/v1 (Express + TypeScript)
Frontend Mobile (Expo) ─┘              │
                                      ├── Better Auth (sessions partagées)
                                      ├── Contrôleurs → services métier → Prisma
                                      ├── Adaptateurs de paiement (Wave actif si secrets)
                                      ├── Outbox → worker notifications (adaptateur externe à fournir)
                                      └── PostgreSQL (schéma Prisma central)
```

## 2. Dépendances et responsabilités

| Couche | Dépendance / emplacement | Usage | État / contrainte |
|---|---|---|---|
| Runtime | Node.js 22+, TypeScript, Express 5 | Serveur REST et composition MVC | Présent dans `backend/`. |
| Web | Next.js 15, React 19 | Application Web historique | Le déplacement physique vers `frontend/web` n'est pas terminé ; ne pas supprimer les routes historiques. |
| Mobile | React Native + Expo | Futur client mobile | Répertoire préparatoire seulement ; application à initialiser. |
| Données | PostgreSQL 16 + Prisma 6 | Persistance, transactions et migrations | Schéma central `prisma/schema.prisma`, migrations communes à la racine. |
| Identité | Better Auth + adaptateur Prisma | Comptes, sessions et cookies existants | Le backend lit les sessions via `authentification.api.getSession`. Le basculement complet des routes d'inscription/connexion n'est pas fait. |
| Validation | Zod | Validation des variables et entrées HTTP | À appliquer uniformément à toutes les routes migrées. |
| Sécurité HTTP | Helmet, CORS, Express JSON | En-têtes, origine autorisée et limite JSON | CORS actuellement basé sur `FRONTEND_URL`; revoir pour les domaines Web/mobile réels avant production. |
| Paiements | Registre d'adaptateurs + Wave | Initialisation checkout et vérification webhook | Wave est enregistré seulement si clé API et secret webhook réels sont configurés. Aucun autre fournisseur n'est activé. |
| Notifications | `MessageLog` + outbox worker | Envoi asynchrone WhatsApp/SMS | Le worker accepte un adaptateur injecté ; aucun fournisseur réel ni modèle approuvé n'est livré ici. |
| Médias | `Event.coverImage` et références URL | Image de couverture événement | Aucune abstraction de stockage durable n'est identifiée dans le backend extrait ; auditer le stockage historique avant migration. |
| Observabilité | journal HTTP console | Méthode, chemin, statut, durée | Pas encore de corrélation de requête ni de pipeline central de logs identifié. |

## 3. Dépendances de données Prisma

Le schéma est partagé par les applications et ne doit pas être dupliqué dans `backend/`.

- Identité : `User`, `Session`, `Account`, `Verification`, `RateLimit`.
- CRM / consentement : `Customer`, `CustomerConsent`, `MessageLog`.
- Événements et accès : `Event`, `TicketType`, `EventAgent`.
- Commerce : `Order`, `OrderItem`, `Payment`, `Ticket`.
- Rapprochement et audit : `PaymentReconciliationCase`, `AuditLog`.
- Hors ligne : `OfflineDevice`, `OfflineOperation`.
- Administration : `AdminPermission`, `AdminInvitation`.
- Frais et comptabilité : `PlatformFeeSetting`, `PlatformLedgerEntry`.
- Portefeuille organisateur : les modèles de solde, mouvements et recharges doivent rester dans le même registre transactionnel que les paiements.

Toute nouvelle migration doit être créée une seule fois à la racine et testée sur PostgreSQL 16 vierge. Les transactions sensibles (stock, confirmation de paiement, émission, ledger, synchronisation) doivent rester atomiques.

## 4. Flux critiques et dépendances

### Authentification

1. Better Auth valide le cookie et lit la session PostgreSQL.
2. Le middleware Express place la session dans `res.locals`.
3. Les contrôleurs ne doivent jamais prendre l'identité depuis le corps de requête.
4. Les autorisations par rôle et permissions doivent être centralisées et testées par ressource.

Point de vigilance : le middleware actuel propose un garde de rôle générique, mais la matrice complète des permissions admin et organisateur doit être migrée avant le basculement des domaines correspondants.

### Paiement Wave

1. Le contrôleur demande l'adaptateur au registre.
2. L'adaptateur retrouve ou crée une session à partir d'une référence métier stable.
3. Le webhook vérifie la signature du corps brut et normalise l'événement.
4. Le traitement métier vérifie référence, montant, devise, expiration et stock.
5. La confirmation, les billets, le ledger, l'audit et les messages outbox sont transactionnels.

Les clés Wave restent dans l'environnement/gestionnaire de secrets. Les environnements de production doivent utiliser HTTPS et des webhooks réels testés avec le compte marchand.

### Notifications

1. Le paiement confirmé écrit un message `QUEUED` dans la même transaction.
2. Un worker séparé réserve les messages avec verrouillage PostgreSQL.
3. Un adaptateur externe envoie le message avec l'ID outbox comme clé d'idempotence.
4. Les tentatives sont bornées ; les erreurs définitives restent visibles pour traitement opérationnel.

Ne pas démarrer le worker en production avant l'intégration d'un fournisseur réel, la validation des modèles et la configuration des limites de débit.

### Stockage des médias

Le modèle d'événement contient une référence `coverImage`, mais cette cartographie ne trouve pas de contrat de stockage objet ou d'adaptateur média dans le backend extrait. Avant le déplacement de Next.js, identifier le fournisseur actuel, les URLs publiques/privées, les règles d'upload, les limites de taille, les suppressions et les droits d'accès. Ne pas copier des fichiers utilisateurs dans le système de fichiers éphémère du serveur.

## 5. Points à fermer avant production

- [ ] Formaliser les origines CORS autorisées par environnement (Web, domaines de préproduction et application mobile si applicable).
- [ ] Migrer et tester les permissions détaillées des administrateurs et organisateurs.
- [ ] Achever la migration des flux Better Auth sans casser les cookies et sessions existants.
- [ ] Identifier puis abstraire le stockage durable des images et médias.
- [ ] Ajouter corrélation de requête, logs structurés sans données sensibles et alertes.
- [ ] Configurer un worker de notifications réel avec gestionnaire de secrets et modèles approuvés.
- [ ] Tester Wave en environnement marchand réel ; ne pas considérer Orange Money comme intégré tant que son adaptateur et ses tests ne sont pas livrés.
- [ ] Exécuter les tests PostgreSQL concurrents pour commandes, paiements, ledger et scan offline.

## 6. Décision d'architecture

Conserver un monolithe modulaire MVC : une API Express, un schéma PostgreSQL/Prisma partagé, des services métier réutilisables par Web et Mobile. Les adaptateurs de fournisseurs restent des frontières d'intégration, pas des microservices. Les clients ne contiennent aucune règle d'autorité financière ou de disponibilité du stock.
