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

Le contrôle hors ligne, l'enregistrement des appareils et la synchronisation restent sur les routes historiques tant que leurs contrats et tests dédiés ne sont pas migrés.
