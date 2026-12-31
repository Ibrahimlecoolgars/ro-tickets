# Architecture frontend — quatre espaces RO TICKETS

## Objectif

Présenter RO TICKETS comme une plateforme unique composée de quatre espaces d'application clairement séparés. Chaque espace possède son propre shell, sa navigation, son tableau de bord d'entrée et son périmètre fonctionnel. Les services métier, API, permissions, paiements, billets et données existants restent partagés et ne sont pas réécrits.

## Principes non négociables

- Séparation de présentation ET de navigation, avec contrôle d'accès serveur conservé.
- Ne pas confondre séparation des interfaces et duplication des données ou des services.
- Aucun accès direct public aux outils d'organisation, d'administration ou de contrôle.
- Aucun accès contrôleur aux outils d'organisation ou d'administration.
- Un administrateur ne doit pas atterrir dans l'espace organisateur par défaut.
- Les permissions administrateur existantes continuent de déterminer les entrées visibles et autorisées.
- Les paiements Wave, webhooks, réconciliation, émission des billets, QR, contrôle hors ligne et synchronisation ne sont pas modifiés dans le chantier visuel.
- Les routes et contrats API existants sont préservés. Toute nouvelle route d'interface doit réutiliser les handlers existants.

## Les quatre espaces

### Public
Périmètre : accueil public, recherche et découverte d'événements, pages événement, achat, paiement, confirmation et consultation privée des billets. Aucun menu interne.

### Organisateur
Périmètre : tableau de bord organisateur, événements, tarifs, ventes, clients, équipe et agents, rapports et accès aux opérations de contrôle quand le rôle le permet. Le tableau de bord ne contient plus de raccourcis d'administration.

### Administration
Périmètre : tableau de bord de supervision, revue d'événements, utilisateurs et rôles, permissions, finances, réconciliation et support selon permissions. Ne pas inclure la vue d'ensemble organisateur comme page d'accueil.

### Contrôle
Périmètre : choix de l'événement autorisé, scan QR, saisie de secours, résultat de validation, état réseau, file hors ligne, synchronisation et état de l'appareil. Interface optimisée mobile/tablette, sans menu organisateur.

## Architecture de routes cible

- Public : routes publiques existantes sous /, /events, /checkout et pages de billets.
- Organisateur : /organizer/**.
- Administration : /admin/**, avec /admin comme page d'entrée dédiée.
- Contrôle : /scan comme espace autonome. Les endpoints et services existants de contrôle et de synchronisation restent inchangés.

Les routes historiques de contrôle peuvent rester disponibles pour les utilisateurs autorisés pendant la transition, mais le rôle SCANNER doit arriver sur le shell autonome /scan.

## Système de composants

- shadcn/ui comme fondation de composants.
- Tailwind CSS pour les tokens et la composition visuelle.
- Lucide React pour les icônes.
- TanStack Table pour les tableaux complexes, avec logique métier et pagination serveur conservées.
- React DayPicker et date-fns pour le calendrier et la sélection de date.
- Un sélecteur d'heure dédié 24 h, accessible au clavier et utilisable sur mobile, remplaçant le champ time natif dans les formulaires concernés.
- qr-code-styling pour la présentation des QR, sans changer les données ni la signature des billets.

Les composants doivent être ajoutés progressivement et adoptés par domaine. Éviter de mélanger des primitives Base UI et Radix/shadcn dans un même composant sans raison.

## Direction visuelle

- Public : expérience événementielle, visuelle, immersive, orientée découverte et achat simple.
- Organisateur : interface opérationnelle, lisible, hiérarchie claire, données et actions rapides.
- Administration : supervision dense mais structurée, tableaux, filtres, statuts et permissions.
- Contrôle : interface très contrastée, commandes tactiles larges, retour de scan immédiatement compréhensible, états réseau/offline visibles.

Chaque espace affiche en haut une identification forte et explicite de son nom.

## Plan de migration

1. Inventorier les routes, layouts, composants et permissions actuels.
2. Installer/configurer shadcn/ui et établir les tokens et primitives communes.
3. Construire quatre shells indépendants et les pages d'entrée sans supprimer les parcours existants.
4. Déplacer le point d'entrée contrôleur vers /scan tout en réutilisant le composant et les API existants.
5. Créer un vrai tableau de bord /admin et retirer les raccourcis admin du tableau de bord organisateur.
6. Remplacer progressivement les menus, tableaux, dialogues, formulaires et sélecteurs de date/heure.
7. Vérifier les parcours public, organisateur, admin et contrôleur par tests de routes, permissions, responsive et CI.

## Validation

- Aucun utilisateur ne peut accéder à un espace non autorisé.
- Chaque rôle arrive sur le bon espace après connexion.
- Navigation et identité de chaque espace sont autonomes.
- Les flux métier existants restent fonctionnels.
- Tests frontend, type-check et build production passent.
- Les paiements et le backend ne sont pas modifiés par le chantier de présentation.
