# Contrôle des billets — API v1

## Contrôle QR en ligne

- **POST** `/api/v1/organisateur/controle-billets/qr`
- Authentification : session Better Auth existante.
- Rôles admis : `ORGANIZER`, `SCANNER`, `ADMIN`.
- Corps : `{ "eventId": "...", "token": "..." }`.
- L'organisateur doit posséder l'événement publié ; un scanner doit disposer d'une affectation active à cet événement ; un administrateur peut contrôler tout événement publié.
- Le serveur hache le code présenté, vérifie que la commande est payée et que le paiement est confirmé, puis marque le billet comme utilisé.
- Le verrou de commande et la mise à jour conditionnelle empêchent la validation concurrente d'un même billet.
- Réponses : `200` billet validé, `401` session absente, `403` rôle refusé, `404` billet ou événement inaccessible/invalide, `409` billet déjà utilisé.

## Synchronisation des contrôles hors ligne (Express)

- **POST** `/api/v1/organisateur/hors-ligne/sync`
- Authentification : session Better Auth et rôle `ORGANIZER`, `SCANNER` ou `ADMIN`.
- En-tête : `x-ro-device-key` (clé secrète affichée uniquement à la création de l’appareil).
- Corps : `{ "operations": [{ "localOperationId": "UUID", "eventId": "...", "payload": { "ticketCodeHash": "sha256-hex" } }] }` ; de 1 à 100 opérations.
- Chaque appareil est retrouvé par le hash SHA-256 de sa clé, lié à son utilisateur, non révoqué et associé à un événement publié accessible.
- Chaque opération est idempotente par couple appareil/identifiant local. Un rejeu identique renvoie le résultat déjà enregistré ; une réutilisation avec un autre événement ou hash est rejetée.
- La synchronisation vérifie le paiement, verrouille la commande, consomme le billet une seule fois et journalise le contrôle dans `AuditLog`.
- Réponses individuelles : `SYNCED`, `REJECTED` ou `RETRY`.

## Gestion des appareils et manifeste (Express)

- **GET** `/api/v1/organisateur/hors-ligne/devices` : liste les appareils actifs de l'utilisateur connecté.
- **POST** `/api/v1/organisateur/hors-ligne/devices` : crée un appareil pour un événement publié accessible ; maximum de 10 appareils actifs par utilisateur. Le comptage et la création sont exécutés dans une transaction sérialisable avec reprise des conflits de sérialisation. La clé brute est générée aléatoirement, seul son hash SHA-256 est stocké et la clé brute n'est renvoyée qu'à la création.
- **DELETE** `/api/v1/organisateur/hors-ligne/devices/:deviceId` : révoque un appareil appartenant à l'utilisateur connecté.
- **GET** `/api/v1/organisateur/hors-ligne/manifest?eventId=...` : exige la clé `x-ro-device-key`, vérifie l'appareil, l'utilisateur et l'événement, puis renvoie au maximum 1 000 hashes de billets valides et payés par page. Le manifeste expire après 24 heures et ne contient aucun code QR brut.
- Toutes les routes exigent une session Better Auth et le rôle `ORGANIZER`, `SCANNER` ou `ADMIN`. Les créations et révocations sont journalisées dans `AuditLog`.

Les anciennes routes Next.js restent en place jusqu'à la bascule du frontend et la validation complète de non-régression. Les tests automatisés couvrent le refus HTTP sans session, les lots invalides, les doublons dans un lot, l'isolation stricte des champs, les hashes SHA-256 et les bornes de 1 à 100 opérations. Les tests PostgreSQL de bout en bout avec session Better Auth, la concurrence multi-scanners et les essais sur appareils réels restent à effectuer.
