# Configuration des environnements RO TICKETS

Cette fiche décrit les variables réellement consommées par le frontend Next.js et l'API Express. Elle ne constitue pas une procédure de déploiement.

## Routage Web vers Express

Le frontend utilise `frontend/web/lib/api-client.ts`.

- Si `NEXT_PUBLIC_RO_API_URL` est définie au moment de la compilation Next.js, `apiFetch` envoie les requêtes vers cette origine, avec le chemin fourni par le module appelant.
- Si elle est absente ou vide, `apiFetch` utilise les routes historiques Next.js sous `/api`.
- `apiPath(routeHistorique, routeMvc)` choisit la route MVC lorsque la variable est définie ; les écrans qui utilisent cette fonction doivent fournir les deux routes correspondantes.
- La variable est publique et intégrée au bundle navigateur. Elle ne doit contenir aucun secret.

Pour un environnement local de développement Web + Express :

```dotenv
# frontend/web/.env
NEXT_PUBLIC_RO_API_URL=http://localhost:4000/api/v1
```

Pour conserver temporairement le routage historique Next.js, laisser cette variable vide ou la supprimer. Ne pas supprimer les routes Next historiques avant que la parité Express et les tests de parcours concernés soient démontrés.

## API Express

Variables lues par le backend :

| Variable | Usage |
| --- | --- |
| `NODE_ENV` | `development`, `test` ou `production` |
| `PORT` | Port HTTP, défaut 4000 |
| `API_PREFIX` | Préfixe REST, défaut `/api/v1` |
| `FRONTEND_URL` | Origine autorisée par CORS |
| `BETTER_AUTH_URL` | Origine Better Auth et contrôle d'origine des mutations |
| `BETTER_AUTH_SECRET` | Secret Better Auth, au moins 32 caractères |
| `DATABASE_URL` | Connexion PostgreSQL utilisée par Prisma |
| `APP_URL` | URL publique utilisée pour les retours de paiement |
| `WAVE_API_KEY` | Clé Wave Business côté serveur uniquement |
| `WAVE_WEBHOOK_SECRET` | Secret de signature du webhook Wave |
| `TICKET_SIGNING_SECRET` | Secret de signature des billets, distinct des autres secrets |

Les trois secrets Better Auth, Wave et signature de billets doivent être distincts. Les valeurs de remplacement présentes dans les fichiers `.env.example` ne sont pas des secrets utilisables.

## Cookies, CORS et authentification

Quand le navigateur appelle directement Express depuis une autre origine, le backend doit autoriser exactement l'origine Web avec `FRONTEND_URL` et `credentials: true`. Le client Web envoie les cookies avec `credentials: "include"`.

Les cookies d'authentification doivent être configurés pour le domaine et le contexte HTTPS réels. Une configuration locale HTTP ne prouve pas le comportement des cookies cross-site en production. Ne pas contourner les protections SameSite, Secure ou CSRF pour faire passer un test.

## Paiement Wave

Wave est initialisé dans Express uniquement lorsque `WAVE_API_KEY` et `WAVE_WEBHOOK_SECRET` sont tous deux présents et ne sont pas les valeurs factices du modèle. Les clés restent dans l'environnement serveur ; elles ne doivent jamais être placées dans une variable `NEXT_PUBLIC_*`, dans le code navigateur, dans Git ou dans les journaux.

Les tests automatisés doivent remplacer `fetch` et utiliser des réponses simulées. Cette documentation ne demande aucun appel à Wave et ne prouve aucune validation sandbox.

La documentation officielle décrit la création d'une session Checkout via `POST /v1/checkout/sessions`, le renvoi du client vers `wave_launch_url` et la corrélation par `client_reference` : https://docs.wave.com/checkout.

## Limites de validation

- CI : tests automatisés et fournisseurs simulés sur les services éphémères configurés par GitHub Actions.
- Sandbox Wave : non validée par la seule réussite de la CI.
- Appareils réels : scan, synchronisation hors ligne et comportement réseau à tester sur les appareils physiques.
- Paiements réels : non exécutés dans le cadre de la validation du dépôt.

Ne jamais utiliser une base persistante ou de production pour les tests de cette branche. Ne jamais exécuter une migration dans le cadre de la CI de cette PR sauf sur une base PostgreSQL éphémère dédiée.
