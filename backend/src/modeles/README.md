# Modèles et accès aux données

Les modèles encapsulent l'accès à PostgreSQL via Prisma et les opérations de persistance.

Règles :
- pas d'accès direct à Prisma depuis les vues ;
- pas de requête SQL complexe dans les contrôleurs ;
- les contraintes d'intégrité sont garanties par PostgreSQL et les transactions ;
- les règles métier partagées ne sont pas dupliquées entre Web et Mobile.
