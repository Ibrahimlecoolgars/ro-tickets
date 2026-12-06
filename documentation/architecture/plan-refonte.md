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
- [x] Migrer la création/révocation des appareils et le téléchargement du manifeste (clé secrète à usage unique, manifeste paginé de hashes, révocation contrôlée).
- [x] Exposer la synchronisation des contrôles hors ligne dans Express avec clé d’appareil hachée, contrôle d’accès, idempotence, paiement vérifié, verrouillage transactionnel et audit ; test HTTP de refus sans session ajouté.
- [x] Ajouter un test d’intégration PostgreSQL avec une vraie session Better Auth pour le cycle création/liste/manifeste/révocation des appareils.\n- [ ] Ajouter les tests d’intégration de synchronisation avec billet payé, rejeu idempotent et concurrence multi-scanners.
- [ ] Migrer administration, finances et remboursements.
- [ ] Basculer le frontend Web vers l'API Express.
- [ ] Retirer les routes API Next.js uniquement après validation.

## Phase 4 — Base de données et nomenclature
- [x] Centraliser le schéma Prisma et les migrations dans `prisma/`, partagé par Web et backend.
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


## Sprint d'accélération — 72 heures

Objectif : livrer une version de préproduction testable de bout en bout, sans présenter les validations externes comme acquises.

1. **Fiabilité backend** : sessions Better Auth réelles, droits, événements, commandes, paiements, contrôle QR et synchronisation hors ligne.
2. **Séparation Web/API** : déplacer Next.js vers `frontend/web` uniquement après adaptation vérifiée des scripts, alias, configurations, fichiers publics et CI.
3. **Parcours critiques** : création d'événement, achat, confirmation fournisseur, émission du billet, scan en ligne et hors ligne.
4. **Préproduction** : tests de non-régression, variables d'environnement, CORS, logs, procédure de déploiement et guide de test.

### Conditions de sortie

- CI Web et backend vertes sur le même commit.
- Tests d'intégration PostgreSQL avec sessions réelles.
- Tests de rejeu idempotent et de double scan concurrent.
- Aucun secret réel dans le dépôt et aucun paiement déclaré réussi sans confirmation fournisseur.
- La préproduction est testable ; l'ouverture commerciale attend les identifiants et validations des prestataires de paiement.

Le délai de 72 heures est un objectif de sprint, pas une garantie de disponibilité commerciale : les validations Wave/Orange Money et les essais sur appareils physiques dépendent aussi d'éléments externes.


## État après séparation physique du frontend

Le commit `22ec988` déplace l'application Next.js dans `frontend/web/` en conservant les routes API historiques pour assurer la continuité. Les dossiers `app/`, `components/`, `lib/`, `public/`, `src/` et `tests/` sont désormais sous le frontend Web. Le manifeste des dépendances et le lockfile y sont également déplacés.

Le schéma Prisma et ses migrations restent dans `prisma/`, partagés par le frontend et le backend. Les commandes de génération et de migration utilisent désormais ce chemin central. La CI Web s'exécute depuis `frontend/web/`; la CI Backend reste isolée dans `backend/`.

**À confirmer avant validation de cette étape :** CI Web verte sur le nouveau chemin, build Next.js, tests API historiques et tests backend sur le même commit. Les anciennes routes Next.js ne seront supprimées qu'après migration Express et tests de non-régression.
