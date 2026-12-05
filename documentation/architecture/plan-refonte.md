# Plan de refonte RO TICKETS

## Phase 0 — Socle et gouvernance
- [x] Créer une branche dédiée à la refonte.
- [x] Formaliser la décision MVC et les règles de migration.
- [x] Initialiser le serveur Express et sa route de santé.
- [x] Ajouter les contrôles CI propres au backend (Prisma, PostgreSQL, typecheck, build et tests HTTP).

## Phase 1 — Cartographie et contrats
- [x] Réaliser une première cartographie des domaines API Next.js ; détailler les contrats et autorisations avant migration de chaque domaine.
- [x] Terminer la cartographie des dépendances Prisma, Better Auth, paiements, notifications et stockage — voir [dépendances techniques](./dependances-techniques.md). Les points de fermeture production restent listés dans ce document.
- [x] Définir les contrats REST versionnés et les erreurs standard — voir [contrats API v1](./contrats-api-v1.md).
- [x] Établir la matrice de tests de non-régression — voir [matrice de non-régression](./matrice-non-regression.md).

## Phase 2 — Extraction du frontend Web
- [ ] Déplacer l'application Next.js vers `frontend/web`.
- [ ] Adapter les chemins, scripts, configurations et workflows.
- [ ] Vérifier le build et les tests avant toute suppression de fichiers historiques.

## Phase 3 — Migration du backend
- [ ] Migrer l'authentification et les autorisations.
- [ ] Migrer événements et billetterie/inventaire.
- [ ] Migrer commandes et paiements.
- [ ] Migrer ventes comptant, ambassadeurs et commissions.
- [x] Ajouter le contrôle QR en ligne dans Express (droits organisateur/scanner/admin, vérification paiement, anti double-scan, audit) — tests d'accès sans session ajoutés.
- [x] Migrer la recherche et le contrôle par téléphone dans Express, avec accès événementiel et audit.
- [ ] Migrer la création/révocation des appareils et le téléchargement du manifeste.
- [x] Exposer la synchronisation des contrôles hors ligne dans Express avec clé d’appareil hachée, contrôle d’accès, idempotence, paiement vérifié, verrouillage transactionnel et audit ; test HTTP de refus sans session ajouté.
- [ ] Ajouter les tests d’intégration avec appareils réels, rejeu idempotent et concurrence multi-scanners.
- [ ] Migrer administration, finances et remboursements.
- [ ] Basculer le frontend Web vers l'API Express.
- [ ] Retirer les routes API Next.js uniquement après validation.

## Phase 4 — Base de données et nomenclature
- [ ] Centraliser le schéma Prisma et les migrations.
- [ ] Renommer les modules internes progressivement.
- [ ] Conserver les identifiants et contrats externes stables.
- [ ] Documenter les correspondances entre anciens et nouveaux noms.

## Phase 5 — Application mobile
- [ ] Initialiser React Native + Expo dans `frontend/mobile`.
- [ ] Réutiliser les contrats REST et l'authentification.
- [ ] Construire le portefeuille de billets.
- [ ] Construire les espaces organisateur et scanner.
- [ ] Ajouter la synchronisation hors ligne et les tests anti double-scan.

## Critères de sortie
- Build Web et backend reproductibles.
- Tests métier et API verts.
- Aucune route critique perdue.
- Authentification et autorisations testées sur Web et Mobile.
- Paiements idempotents et webhooks sécurisés.
- Scan hors ligne avec synchronisation contrôlée.
- Documentation d'installation et d'exploitation à jour.
