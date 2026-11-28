# RO TICKETS — Navigation hybride et référentiel unifié des personnes

## Décisions retenues
- Navigation hybride : une structure de navigation partagée, filtrée côté serveur selon le rôle et les permissions.
- Référentiel unifié : une personne peut disposer d'un compte utilisateur et d'une fiche client liée, sans multiplier les identités.
- Séparation stricte entre identité, rôle d'accès et relation métier (client, organisateur, agent, administrateur).

## Modèle de données introduit
- `User.firstName`, `User.lastName`, `User.phoneE164` : attributs de profil facultatifs, compatibles avec les comptes existants.
- `Customer.userId` : relation facultative et unique vers un compte utilisateur.
- Les clients invités existants restent des fiches Customer autonomes.
- Aucune fusion ni association automatique n'est effectuée sur la base d'un e-mail ou d'un téléphone.

## Sécurité et confidentialité
- Un rattachement futur doit exiger une preuve de contrôle du compte et du numéro concerné, puis une opération serveur auditée.
- Les permissions d'administration restent indépendantes des rôles métier.
- Les menus sont une aide à la navigation, jamais une barrière de sécurité : chaque page et chaque API doivent conserver leur propre contrôle d'accès.
- Les données clients ne sont visibles que dans les périmètres autorisés.

## Navigation introduite
- Espace organisateur : Vue d'ensemble, Événements, Clients, Équipe, Ventes, Contrôle.
- Espace contrôleur : Contrôle uniquement.
- Espace administrateur : Vue d'ensemble, validation des événements, Personnes (si USERS_MANAGE), Finances (si FINANCE_VIEW), Permissions (SUPER ADMIN uniquement).

## Limites de cette tranche
- Le répertoire administratif affiche les comptes et les clients invités dans une même interface, mais ne réalise pas encore leur fusion ni leur rattachement.
- La modification de profil, la vérification du téléphone (OTP), la recherche globale et les liens contextuels entre commandes, événements, clients et agents restent des étapes suivantes.
- La migration doit être appliquée localement puis le client Prisma régénéré avant les tests TypeScript et le build.
