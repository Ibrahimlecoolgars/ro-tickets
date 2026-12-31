# ADR — Environnements isolés TEST et PRODUCTION

- Statut : accepté comme cible d'architecture produit
- Date : 2026-12-30
- Portée : RO TICKETS, backend, API, Super Admin, Web et futures applications mobiles

## Contexte observé dans le dépôt

Le backend possède déjà un contrat commun de fournisseur de paiement et un adaptateur Wave qui sait appeler l'API Wave lorsque des identifiants serveur sont fournis. L'enregistrement actuel du fournisseur est effectué au démarrage à partir de variables d'environnement. Le registre des fournisseurs est en mémoire.

Il n'existe pas encore de gestionnaire central persistant TEST/PRODUCTION piloté par le Super Admin. Il ne faut donc pas présenter le mode test/production comme une fonction déjà disponible.

## Décision produit

RO TICKETS disposera de deux environnements métier strictement isolés :

1. TEST : environnement complet permettant de reproduire les parcours réels de la plateforme, avec fournisseurs de paiement simulés.
2. PRODUCTION : environnement réel, avec les fournisseurs officiels configurés et validés.

Le mode TEST ne sera pas un simple drapeau qui change le fournisseur de paiement dans la même base. Il devra isoler toutes les données métier, les sessions, les opérations hors ligne, les commandes, les billets, les statistiques, les journaux métier et les tâches asynchrones.

## Cycle de vie

États persistants proposés :

- TEST_READY : environnement de test disponible et vierge.
- TEST_ACTIVE : session de test en cours.
- PRODUCTION_READY : contrôles préalables réussis, production non encore engagée.
- PRODUCTION_LOCKED : production engagée ; activation ordinaire du test interdite.

Transitions autorisées :

- TEST_READY -> TEST_ACTIVE : action Super Admin autorisée.
- TEST_ACTIVE -> TEST_READY : arrêt explicite et remise à zéro de l'environnement TEST.
- TEST_READY -> PRODUCTION_READY : contrôle des prérequis.
- PRODUCTION_READY -> PRODUCTION_LOCKED : activation explicite, authentification renforcée et confirmation.
- PRODUCTION_LOCKED -> TEST_ACTIVE : interdit par l'interface et l'API ordinaires. Toute procédure exceptionnelle future devra être distincte, fortement autorisée, auditée et ne devra jamais réutiliser ni réinitialiser les données de production.

L'activation de la production est un jalon durable. Elle ne doit pas être une simple bascule réversible.

## Isolation des données

Cible recommandée : deux bases PostgreSQL distinctes, avec identifiants et rôles de connexion distincts :

- base TEST dédiée, réinitialisable ;
- base PRODUCTION dédiée, jamais accessible à l'opération de reset TEST.

Le backend doit résoudre l'environnement au niveau du contexte de requête et des services, jamais à partir d'une valeur fournie par le navigateur. Les jobs, webhooks, tâches différées et synchronisations offline doivent transporter un identifiant d'environnement immuable.

Une transaction ou un billet doit toujours conserver l'environnement dans lequel il a été créé. Un changement d'état global ne doit jamais rediriger une transaction existante vers l'autre base.

Le processus de remise à zéro doit :
- être disponible uniquement pour TEST ;
- refuser de fonctionner si la cible ne correspond pas à la base TEST explicitement configurée ;
- utiliser un compte de base TEST sans privilèges sur PRODUCTION ;
- invalider les sessions et appareils de test ;
- supprimer les données métier de test dans un ordre transactionnel/contrôlé ;
- produire un audit hors de la base réinitialisée ;
- vérifier ensuite que l'environnement TEST est vierge.

Aucun endpoint de reset ne doit accepter un nom de base, une URL de connexion ou un environnement cible envoyé par le client.

## Paiements

Les fournisseurs doivent être sélectionnés par une fabrique centralisée à partir du contexte d'environnement :

- TEST : fournisseurs simulés uniquement, sans sortie réseau vers Wave ou Orange Money.
- PRODUCTION : adaptateurs réels uniquement, et seulement si les identifiants requis sont présents et validés.

Les tests doivent intercepter les sorties réseau et prouver qu'aucune requête n'est envoyée à un fournisseur réel en TEST.

Wave n'est pas considéré comme prêt à encaisser tant que les identifiants officiels, les paramètres webhook et les validations sandbox/production n'ont pas été fournis et vérifiés. Les secrets restent côté serveur ; le Super Admin ne doit jamais les relire en clair après leur enregistrement.

## Super Admin

L'interface devra afficher clairement :
- l'environnement actif ;
- l'état du cycle de vie ;
- la disponibilité de chaque fournisseur ;
- les prérequis manquants ;
- la date et l'auteur des transitions ;
- l'avertissement irréversible avant engagement en production.

Les commandes sensibles doivent être autorisées côté backend, protégées par authentification renforcée, confirmation explicite, protection CSRF/origine, contrôle de permission dédié et journal d'audit append-only.

Le frontend ne décide jamais du mode effectif. Il affiche l'état retourné par le backend.

## Architecture backend et API-first

Le backend reste la source de vérité pour les règles métier. Les clients Web, Android, iOS et scanner consomment les mêmes contrats API versionnés.

Les contrats de domaine ne doivent pas exposer Prisma ni les modèles de base de données. Les services applicatifs doivent être réutilisables par les différents transports et interfaces.

La documentation OpenAPI et les tests de contrat doivent permettre de créer un nouveau frontend sans réimplémenter :
- les autorisations ;
- les paiements ;
- les commissions ;
- l'émission et la validation des billets ;
- la synchronisation hors ligne ;
- les règles d'environnement.

## Séquence d'implémentation

1. Introduire les contrats et types du cycle de vie, sans modifier le comportement de paiement existant.
2. Ajouter les tests de transitions et de verrouillage production.
3. Définir le routage de connexion par environnement et les garde-fous de base.
4. Introduire les adaptateurs simulés et prouver l'absence de sortie réseau en TEST.
5. Ajouter le reset TEST avec protections de destination, audit externe et tests destructifs sur base éphémère exclusivement.
6. Exposer les endpoints Super Admin avec autorisation et audit.
7. Ajouter l'interface Super Admin.
8. Migrer les flux checkout, webhook, scan et jobs vers le contexte d'environnement immuable.
9. Ajouter les tests end-to-end multi-environnements et tests de non-régression.

## Critères d'acceptation non négociables

- Un parcours complet client/organisateur/admin fonctionne en TEST.
- Le TEST ne peut pas appeler de passerelle réelle, même avec des secrets de production présents.
- La désactivation du TEST remet uniquement la base TEST à zéro.
- Une transaction démarrée en TEST ne peut jamais être interprétée comme production.
- L'activation de production verrouille l'activation ordinaire du TEST.
- Aucun reset TEST ne peut se connecter à la base PRODUCTION.
- Les transitions sont authentifiées, autorisées, confirmées et auditées.
- Web, mobile et scanner utilisent les mêmes contrats backend.
- Les tests de sécurité incluent les tentatives de contournement, les courses et les mauvais routages de base.

## Garde-fous de livraison

Cette décision ne constitue pas une autorisation de déployer, de fusionner la PR, de modifier main, d'appliquer une migration sur une base persistante ou d'appeler un fournisseur réel. Les migrations éventuelles seront ajoutées au dépôt et validées en CI sur PostgreSQL éphémère uniquement.
