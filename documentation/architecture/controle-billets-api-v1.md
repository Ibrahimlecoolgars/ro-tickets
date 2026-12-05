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

La création/révocation des appareils et le téléchargement du manifeste restent sur les routes Next.js historiques. Les tests d’intégration avec sessions et appareils réels restent à compléter avant bascule du scanner mobile.
