# RO TICKETS — Continuité du projet et garde-fous techniques

> Document de reprise obligatoire. À lire avant toute intervention après une interruption, un changement d'agent ou une nouvelle session.
>
> Dernière mise à jour documentaire : 2026-12-31.
> Branche de référence observée : `work/ro-tickets-mvp-hardening-20261230`.
> Cette fiche décrit les faits connus à cette date. Elle ne remplace jamais un nouvel audit Git, applicatif et base de données.

## 1. Règle absolue de reprise

Ne jamais supposer que la conversation précédente, une ancienne capture de terminal ou ce document reflète encore l'état courant du dépôt.

Au début de chaque reprise :

1. Identifier le dépôt exact : `Ibrahimlecoolgars/ro-tickets`.
2. Lire ce document, puis `README.md`, les fichiers de configuration et les workflows CI.
3. Relever la branche active, le SHA HEAD, `git status --short`, les commits locaux/distants et les PR ouvertes.
4. Identifier les modifications non commitées et les fichiers non suivis. Ne jamais les écraser, déplacer ou supprimer sans autorisation explicite.
5. Vérifier les versions Node/npm/Prisma/PostgreSQL et les scripts réellement présents.
6. Comparer le schéma Prisma, les migrations locales, l'historique `_prisma_migrations` de la base ciblée et le schéma physique réel.
7. Exécuter les validations non destructives avant de proposer une correction.
8. Écrire les résultats dans la section « Journal de reprise » avant de poursuivre.

**Interdictions par défaut :** aucun `migrate dev`, `migrate deploy`, `db push`, `migrate resolve`, reset, seed destructif, suppression de données, déploiement, commit, push ou merge sans audit préalable et autorisation explicite adaptée. Une migration de production exige en plus sauvegarde vérifiée, plan de retour arrière et validation du propriétaire.

## 2. Identité et architecture connues

- Produit : RO TICKETS, plateforme de billetterie multi-pays, lancement Sénégal en priorité.
- Dépôt : `Ibrahimlecoolgars/ro-tickets`.
- Frontend : `frontend/web/`, Next.js.
- Backend : `backend/`, API REST Express.js en architecture MVC.
- Données : PostgreSQL, schéma central `prisma/schema.prisma`, migrations dans `prisma/migrations/`.
- Le frontend et le backend ont des dépendances et scripts distincts.
- Ne pas lancer de réécriture globale : corrections ciblées, incrémentales et testées.
- Paiements : préserver l'initialisation Wave, webhooks, rapprochement, gestion des incidents et traces d'audit. Ne pas réintroduire de remboursement sans décision produit explicite.
- Contrôle : fonctionnement hors ligne à préserver ; les règles de synchronisation et d'intégrité des billets sont critiques.

## 3. Décisions produit et techniques à préserver

- Marché initial : Sénégal.
- Parcours mobile d'achat simple, accessible, avec priorité Android.
- Langues prévues au lancement : français, wolof et pular.
- Accompagnement vocal RO VOICE sur les écrans clés ; voix enregistrées par le propriétaire, pas générées par IA.
- Paiement Wave prévu au lancement ; ne jamais considérer un paiement confirmé sur la seule base d'un retour navigateur.
- Contrôleur de billets dédié et fonctionnement hors ligne.
- Architecture hybride : application publique, organisateurs, administration et contrôle.
- Mode test isolé de la production : parcours complet simulé, données séparées et remise à zéro à la sortie sans toucher à la production.
- Les remboursements ont été demandés à la suppression ; conserver les mécanismes de paiement, rapprochement et audit qui ne sont pas des remboursements.

## 4. Incident Prisma à ne pas reproduire

### Contexte vérifié au 2026-12-31

La base locale PostgreSQL 16.13 `ro_tickets` contenait 19 entrées dans `_prisma_migrations`. Les connexions `localhost` (IPv6) et `127.0.0.1` (IPv4) pointaient vers la même instance lors de l'audit.

Deux migrations présentes dans l'historique de la base mais absentes du checkout local avaient été retrouvées dans l'historique Git :

- `20261221100000_add_cash_confirmation_permission`
- `20261224120000_orders_and_payment_disputes_permissions`

Leurs empreintes SQL avaient été comparées aux checksums enregistrés en base et correspondaient. Les fichiers avaient été restaurés localement, mais leur statut Git avait été signalé comme non suivi lors du dernier état local connu. **Vérifier leur présence et leur statut dans le checkout réel avant toute action.** Ne pas les recréer arbitrairement.

Après cette restauration, `prisma migrate status` avait signalé une seule migration locale en attente :

- `20261215010000_add_ticket_access_token`

Cette migration est datée avant les deux migrations déjà appliquées les 21 et 24 décembre. Elle ajoute `Order.ticketAccessTokenHash CHAR(64)` et un index unique. Lors du dernier audit, la colonne était absente de la base locale. L'ordre chronologique inhabituel et les données historiques imposent une analyse préalable ; ne pas appliquer automatiquement.

### Risque fonctionnel associé

Le code utilise `ticketAccessTokenHash` pour l'accès privé aux billets :

- service `backend/src/services/securite/jeton-acces-billets.ts` : jeton HMAC-SHA256, hash SHA-256 stocké, comparaison à temps constant ;
- contrôleur de commandes : création et, selon le parcours, remplissage différé du hash ;
- contrôleur de billets privés : validation du jeton avant exposition des billets ;
- checkout Next.js : le chemin historique exige aussi le hash.

La table `Order` comptait 9 commandes au moment de l'audit, dont plusieurs payées. Une migration qui ajoute une colonne nullable ne règle pas à elle seule l'accès des anciennes commandes : définir et tester un parcours de compatibilité sûr sans divulguer de jeton à un tiers.

### Contrôles obligatoires avant toute migration Prisma

- Vérifier la branche et le SHA exacts.
- Comparer la liste des dossiers de migrations locaux à `_prisma_migrations` de la base ciblée.
- Comparer les checksums pour toute migration déjà appliquée.
- Vérifier les migrations absentes, divergentes, échouées et en attente.
- Examiner SQL, ordre chronologique, contraintes, index, verrous, volume de données et compatibilité avec le code.
- Générer Prisma Client depuis le schéma du dépôt.
- Valider le schéma.
- Tester l'ensemble des migrations sur une base PostgreSQL jetable vide et, si pertinent, sur une copie anonymisée représentative.
- Vérifier les anciennes commandes payées et les parcours de consultation des billets.
- Ne jamais modifier manuellement `_prisma_migrations` pour faire disparaître un écart.
- Ne jamais utiliser `migrate resolve` pour masquer une incohérence sans diagnostic et décision documentés.
- Ne jamais appliquer une migration sur la base locale de l'utilisateur comme simple moyen de « voir si ça passe ».

## 5. Barrières CI/CD à exiger

Les workflows présents lors de l'audit étaient :

- `.github/workflows/ci.yml` : tests Web, génération Prisma, migrations sur PostgreSQL 16 éphémère, TypeScript et build.
- `.github/workflows/backend.yml` : génération Prisma, migrations sur PostgreSQL 16 éphémère, typecheck, build et tests backend.

Ces workflows constituent une base, pas une garantie complète. Une migration réussie sur une base CI neuve ne prouve pas que la base persistante d'un environnement existant est compatible.

### Barrières minimales à implémenter et maintenir

1. **Migration integrity** : vérifier qu'aucune migration déjà appliquée n'est absente du dépôt ; vérifier les checksums ; détecter les migrations locales manquantes ou divergentes.
2. **Fresh database** : exécuter toutes les migrations depuis zéro sur PostgreSQL 16 éphémère.
3. **Upgrade database** : tester le passage depuis une version de schéma précédente représentative, avec données de test, notamment commandes et billets existants.
4. **Prisma contract** : `prisma validate`, génération Prisma Client, contrôle de cohérence schéma/migrations et compilation des deux applications.
5. **Tests obligatoires** : tests unitaires, intégration API, paiements/webhooks, commandes invitées, jetons privés, QR/offline, permissions et réconciliation.
6. **No silent skip** : un contrôle absent, ignoré ou non exécuté doit être signalé ; aucun job critique ne doit être marqué réussi par défaut.
7. **Branch protection** : exiger que tous les contrôles obligatoires soient verts avant merge dans `main`. Vérifier les règles GitHub réellement actives ; ne pas prétendre qu'elles existent sans lecture de la configuration distante.
8. **Release gate** : interdire toute livraison si les migrations, tests, builds, sécurité ou compatibilités sont en échec.
9. **Environment separation** : CI utilise uniquement une base jetable et des secrets factices. Aucune commande CI ne doit cibler la base réelle.
10. **Artifact traceability** : enregistrer commit SHA, versions d'outils, résultats des tests et migrations exécutées.

### Conditions de blocage

Le pipeline doit échouer si :
- une migration appliquée est introuvable ou son checksum diffère ;
- une migration échoue sur base neuve ou sur scénario de mise à niveau ;
- Prisma schema validation ou generation échoue ;
- typecheck, tests ou build échouent ;
- une route critique n'a pas ses tests de contrat ;
- un secret réel est détecté dans le dépôt ;
- les contrôles obligatoires ne se sont pas exécutés.

**Ne pas contourner un échec avec `continue-on-error`, `|| true`, désactivation temporaire d'un test ou fusion forcée.** Toute exception doit être motivée, limitée, datée et explicitement autorisée.

## 6. État connu et tâches ouvertes au 2026-12-31

### Faits vérifiés lors du dernier audit
- PostgreSQL 16.13 ; base locale `ro_tickets`.
- Le schéma Prisma a passé `prisma validate`.
- Après restauration locale des deux migrations historiques, Prisma signalait seulement `20261215010000_add_ticket_access_token` comme en attente.
- La colonne `Order.ticketAccessTokenHash` n'existait pas encore dans la base locale au moment du diagnostic.
- Le code backend et le checkout historique utilisent ce champ pour l'accès privé aux billets.
- Les variables `DATABASE_URL`, `BETTER_AUTH_SECRET` et `TICKET_SIGNING_SECRET` étaient présentes dans les fichiers d'environnement locaux ; ne jamais afficher ni copier leurs valeurs dans ce document, logs, commits ou issues.
- Le dernier état Git local connu signalait deux dossiers de migrations restaurés non suivis et cinq images utilisateur non suivies sous `public/uploads/events/`. Les préserver et vérifier leur présence avant toute opération Git.
- Les PR #25, #26 et #27 étaient ouvertes lors de l'audit précédent ; vérifier leur état actuel avant d'agir.

### À faire ensuite — ordre recommandé
1. Refaire l'audit Git complet et comparer checkout local ↔ branche distante.
2. Vérifier les deux migrations restaurées, leurs checksums et leur statut Git.
3. Auditer en détail les contrôleurs commandes et billets privés, ainsi que les tests de commandes invitées et Wave.
4. Définir une stratégie sûre pour les commandes payées historiques sans hash d'accès.
5. Écrire les tests de non-régression avant de toucher à la migration en attente.
6. Concevoir et ajouter le contrôle automatisé de cohérence des migrations.
7. Ajouter un test d'upgrade de base représentatif.
8. Vérifier et configurer la protection de branche GitHub avec les statuts CI requis.
9. Ne décider de l'application de la migration `ticket_access_token` qu'après les étapes précédentes et une sauvegarde vérifiée.

## 7. Commandes d'audit non destructives

À exécuter depuis le dépôt, après avoir confirmé le chemin et la branche :

```bash
git rev-parse --show-toplevel
git branch --show-current
git rev-parse HEAD
git status --short --branch
git log -8 --oneline --decorate
git diff --stat
git diff --cached --stat
git ls-files --others --exclude-standard

node --version
npm --version
psql --version

cd frontend/web
npx prisma validate --schema ../../prisma/schema.prisma
npx prisma migrate status --schema ../../prisma/schema.prisma
```

Les commandes de test/build doivent être lancées séparément selon les scripts réellement présents dans `frontend/web/package.json` et `backend/package.json`. Avant toute commande qui se connecte à PostgreSQL, confirmer explicitement la cible de `DATABASE_URL` sans afficher de secret.

## 8. Journal de reprise

Ajouter une entrée à chaque reprise significative. Ne jamais remplacer les anciennes entrées.

### 2026-12-31 — Création de la fiche de continuité
- Dépôt identifié : `Ibrahimlecoolgars/ro-tickets`.
- Branche de travail observée : `work/ro-tickets-mvp-hardening-20261230`.
- Documentation initiale créée sur une branche dédiée : `docs/ro-tickets-continuity-20261231`.
- Les workflows Web et Backend ont été lus ; ils valident des bases PostgreSQL CI neuves mais ne suffisent pas à garantir la compatibilité d'une base persistante existante.
- Aucune migration, commande SQL, modification applicative, suppression, fusion ou déploiement n'a été effectué dans le cadre de cette documentation.
- Prochaine action : implémenter et tester les barrières CI de cohérence Prisma et de mise à niveau, après audit du contenu exact des workflows et des migrations.

### Modèle d'entrée
- Date / heure :
- Branche et SHA :
- État Git (modifications suivies/non suivies) :
- État Prisma (schema, migrations, checksums) :
- Base ciblée (type/environnement, jamais de secret) :
- Tests / builds exécutés et résultats :
- Fichiers modifiés :
- Décisions prises :
- Risques / blocages :
- Prochaine action exacte :

## 9. Règle de clôture de chaque session

Avant de terminer une session de travail :
1. Mettre à jour ce document avec les faits réellement vérifiés.
2. Lister précisément les fichiers modifiés et les commandes exécutées.
3. Distinguer clairement terminé, en cours et bloqué.
4. Noter la branche, le SHA et les PR pertinentes.
5. Indiquer la prochaine action exécutable sans devoir relire toute la conversation.
6. Ne jamais marquer une tâche terminée si le test correspondant n'a pas été exécuté et observé comme réussi.

Ce document est la mémoire opérationnelle du dépôt ; les conversations sont un contexte secondaire.
