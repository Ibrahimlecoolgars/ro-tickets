# Contrats API RO TICKETS — v1

Ce document décrit le contrat de migration du backend Express. Il ne déclare pas migrée une route qui reste servie par Next.js.

## Conventions communes

- Préfixe : `/api/v1`.
- Corps et réponses : JSON UTF-8.
- Succès : `{ "succes": true, "donnees": ... }`.
- Erreur : `{ "succes": false, "erreur": { "code": "...", "message": "..." } }`.
- Les codes HTTP restent sémantiques : 2xx succès, 400 entrée invalide, 401 session absente/invalide, 403 droit insuffisant, 404 ressource absente, 409 conflit métier/idempotence, 5xx indisponibilité ou erreur serveur.
- Les noms des propriétés existantes sont conservés pendant la migration. Toute modification de contrat doit être additive ou faire l'objet d'une nouvelle version.
- Les montants sont des entiers dans l'unité mineure de la devise (XOF : FCFA entiers). La devise accompagne toujours un montant.
- Les dates sont transmises en ISO 8601 avec fuseau explicite.
- Les opérations de création de commande, confirmation de paiement, émission de billets et écriture comptable doivent rester idempotentes.
- Les secrets, données de carte et corps sensibles des fournisseurs ne sont jamais renvoyés au client.

## Routes Express présentes

| Méthode | Chemin | Accès | Responsabilité / invariants |
|---|---|---|---|
| GET | `/sante` | Public technique | Vérifie l'API et PostgreSQL ; ne remplace pas un contrôle de disponibilité complet. |
| GET | `/auth/session` | Cookie de session | Lit la session Better Auth existante ; ne crée pas un second système d'identité. |
| GET | `/evenements` | Public | Liste uniquement les événements publiés ; pagination et filtres validés côté serveur. |
| GET | `/evenements/:slug` | Public | Expose le détail public d'un événement publié. |
| GET/POST/PATCH | `/organisateur/evenements` | Organisateur authentifié | Lecture, création et modification des événements appartenant à l'organisateur. |
| POST | `/commandes` | Public | Réserve le stock dans une transaction, valide les tarifs côté serveur et protège la création par `requestId`/empreinte. |
| POST | `/paiements/wave/:reference/initialiser` | Selon la commande | Initialise ou reprend la session Wave correspondant à la référence métier. |
| POST | `/paiements/wave/webhook` | Fournisseur signé | Vérifie le corps brut et la signature ; contrôle référence, montant et devise avant toute confirmation. |
| POST | `/paiements/wave/portefeuille/recharger` | Organisateur authentifié | Crée ou reprend une recharge de réserve ; aucun crédit avant webhook vérifié. |
| GET | `/organisateur/portefeuille` | Organisateur authentifié | Retourne le solde et les mouvements du portefeuille de l'organisateur courant. |
| GET | `/organisateur/commandes-especes/en-attente` | Organisateur authentifié | Liste les commandes espèces en attente relevant de l'organisateur courant. |
| POST | `/organisateur/commandes-especes/:orderId/confirmer` | Organisateur authentifié | Confirme l'encaissement et émet les billets atomiquement, sans double émission. |
| POST | `/organisateur/controle-billets/qr` | Organisateur, scanner affecté ou administrateur | Valide un QR, contrôle la commande payée, empêche le double scan et journalise le contrôle. |
| POST | `/organisateur/controle-billets/telephone` | Organisateur, scanner affecté ou administrateur | Recherche les billets d’un acheteur par téléphone ou confirme le contrôle d’un billet identifié. |\n| GET/POST | `/organisateur/hors-ligne/devices` | Organisateur, scanner affecté ou administrateur | Liste les appareils actifs ou crée un appareil avec clé secrète révélée une seule fois. |\n| DELETE | `/organisateur/hors-ligne/devices/:deviceId` | Propriétaire de l’appareil | Révoque un appareil actif et journalise l’action. |\n| GET | `/organisateur/hors-ligne/manifest` | Appareil autorisé + session | Télécharge un manifeste paginé de hashes de billets payés pour un événement accessible. |\n| POST | `/organisateur/hors-ligne/sync` | Appareil autorisé + session | Synchronise 1 à 100 contrôles avec idempotence, vérification du paiement, verrou transactionnel et audit. |

## Règles de sécurité et de compatibilité

1. L'identité provient exclusivement de la session serveur ; ne jamais accepter un `userId` fourni par le navigateur comme preuve d'autorisation.
2. Chaque ressource organisateur est filtrée par l'organisateur authentifié et les permissions applicables.
3. Les webhooks utilisent le corps brut, une signature vérifiée en temps constant et une fenêtre anti-rejeu.
4. Une répétition de requête avec la même clé et le même contenu retourne le résultat initial ; la même clé avec un contenu différent retourne un conflit `409`.
5. Une capture tardive ou un stock devenu indisponible déclenche un rapprochement ; elle ne doit jamais émettre de billets en dépassant la capacité.
6. Les écritures du registre financier sont append-only ; une correction est une contre-écriture, jamais une modification ou suppression d'une écriture passée.
7. Les notifications sont ajoutées à l'outbox dans la transaction métier ; l'envoi externe est asynchrone.
8. Le scan hors ligne ne peut être considéré synchronisé qu'après validation serveur idempotente.

## État de migration

Les chemins ci-dessus sont ceux du backend Express de la branche de refonte. Les routes historiques Next.js restent actives tant que leur équivalent n'a pas passé la matrice de non-régression et que le frontend n'a pas été basculé. La présence d'une route dans ce tableau ne signifie pas que le basculement de production est effectué.
