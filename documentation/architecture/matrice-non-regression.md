# Matrice de non-régression — migration MVC

Cette matrice s'applique à chaque domaine déplacé de Next.js vers Express. Les tests unitaires seuls ne suffisent pas pour les invariants transactionnels.

| Domaine | Scénario nominal | Scénarios négatifs / limites | Invariant à démontrer | Niveau de test |
|---|---|---|---|---|
| Santé / configuration | API et PostgreSQL disponibles | DB indisponible, variable obligatoire absente | Pas de faux état opérationnel | HTTP + intégration PostgreSQL |
| Session / authentification | Cookie valide reconnu | Cookie absent, expiré, utilisateur désactivé | Session partagée avec Better Auth, aucun contournement par `userId` | HTTP + intégration |
| Événements publics | Liste et détail publiés | Brouillon, rejeté, slug inconnu, pagination invalide | Seuls les événements publiés sont publics | HTTP + intégration |
| Événements organisateur | CRUD sur son événement | Session absente, autre organisateur, rôle insuffisant, payload invalide | Isolation stricte par propriétaire et permission | HTTP + intégration |
| Commandes / stock | Réservation disponible | Quantité négative, doublons, fenêtre fermée, stock épuisé, événement non publié | Verrouillage transactionnel, aucune survente, prix serveur | HTTP + PostgreSQL multi-connexions |
| Idempotence commande | Rejeu identique | Même clé, panier ou coordonnées différents | Une seule commande ; conflit pour une empreinte différente | HTTP + PostgreSQL |
| Paiement Wave | Session créée ou retrouvée | Fournisseur non configuré, timeout, réponse malformée, référence incohérente | Pas de double session ; montant/devise/référence vérifiés | Tests adaptateur + HTTP |
| Webhook Wave | Paiement signé et concordant | Signature absente/invalide/expirée, mauvais montant/devise, replay, paiement tardif | Pas de billet avant confirmation vérifiée ; rapprochement des captures tardives | HTTP + PostgreSQL |
| Vente espèces | Encaissement confirmé | Organisateur étranger, confirmation répétée, commande non payable | Encaissement, stock, billets et ledger atomiques/idempotents | HTTP + PostgreSQL |
| Portefeuille organisateur | Solde et historique | Accès à un autre portefeuille, recharge non confirmée, montant incohérent | Aucun crédit avant webhook signé ; ledger append-only | HTTP + PostgreSQL |
| Notifications outbox | Message mis en file puis envoyé | Erreur fournisseur, crash après réservation, retry, message expiré | Pas d'envoi dans la transaction HTTP ; retries bornés et idempotence | Tests worker + intégration |
| Ambassadeurs / commissions | Vente attribuée puis payée | Code invalide/révoqué, répétition webhook, remboursement | Commission unique par commande et contre-écriture correcte | HTTP + PostgreSQL |
| Scan / hors ligne | Scan local puis synchronisation | Appareil révoqué, mauvais événement, hash invalide, double scan, replay | Un billet ne passe à USED qu'une fois ; rejeu retourne le résultat mémorisé | HTTP + PostgreSQL multi-connexions + appareils réels |
| Administration / remboursements | Action avec permission | Permission absente, utilisateur non autorisé, remboursement répété | Séparation des rôles, idempotence et audit | HTTP + PostgreSQL |
| Frontend Web | Parcours complet via Express | API indisponible, session expirée, erreur métier | Contrats et UX inchangés pendant le basculement | E2E navigateur |
| Mobile | Session et billets via API | Réseau interrompu, reprise, appareil révoqué | Même règles métier que Web ; aucune confiance dans l'état local | E2E appareils + tests offline |

## Portes de validation obligatoires

Pour chaque domaine, avant de désactiver son équivalent Next.js :

- [ ] Contrat d'entrée/sortie documenté et erreurs métier identifiées.
- [ ] Tests HTTP sur les statuts et enveloppes JSON.
- [ ] Tests d'autorisation pour propriétaire, rôle et permission.
- [ ] Tests d'idempotence et de concurrence sur PostgreSQL réel.
- [ ] Vérification des migrations sur une base jetable neuve et une base représentative.
- [ ] Build, type-check et suite de tests de l'ancien frontend toujours verts.
- [ ] Parcours de bout en bout Web validé.
- [ ] Plan de retour arrière documenté.

## Limites connues à ne pas masquer

- Les doubles de persistance ne prouvent pas l'absence de course PostgreSQL.
- Les tests unitaires de synchronisation offline ne remplacent pas les essais IndexedDB sur appareils réels.
- Les clés et webhooks Wave de production doivent être testés avec un compte marchand réel.
- Orange Money n'est pas activé par le seul fait que son identifiant existe dans le contrat fournisseur.


## Contrôle QR en ligne (backend MVC)

- [x] Route Express protégée par session et rôles ORGANIZER / SCANNER / ADMIN.
- [x] Vérification de l'accès à l'événement publié (propriétaire, affectation scanner active ou administrateur).
- [x] Recherche sur le hash du code, validation du paiement confirmé et mise à jour atomique du billet.
- [x] Journalisation de l'acteur dans AuditLog.
- [x] Test HTTP de refus sans session.
- [ ] Tests d'intégration avec sessions réelles : billet valide, déjà utilisé, mauvais événement, commande non payée et concurrence multi-scanners.
- [x] Route Express de synchronisation hors ligne avec vérification de la clé appareil, de l’affectation événement, du paiement, de l’idempotence et audit.
- [x] Tests HTTP de refus sans session sur les routes de synchronisation, appareils et manifeste.\n- [x] Tests unitaires du validateur : lot nominal, limites 1–100, identifiants dupliqués, événement différent, hash invalide et champs supplémentaires.
- [ ] Migrer création/révocation des appareils et manifeste.
- [ ] Tests PostgreSQL de rejeu idempotent, clé réutilisée avec payload différent, billet déjà consommé et concurrence multi-scanners.
