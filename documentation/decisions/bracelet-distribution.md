# Spécification produit — Distribution des bracelets

Cette spécification complète la décision de livraison FREE des billets. Le billet numérique est le titre d'accès ; le bracelet est un support physique remis au participant après vérification du billet.

## Deux modes de retrait

### 1. Remise à l'entrée de l'événement
- Le participant présente son billet numérique (QR code).
- Le contrôleur scanne le billet en ligne ou via le protocole de scan hors ligne préparé.
- Le serveur ou l'appareil autorisé vérifie que le billet est payé, valide et non déjà utilisé.
- Le système enregistre la validation d'entrée et la remise du bracelet dans la même opération logique, avec une protection contre la double remise.
- Le personnel remet le bracelet correspondant à la catégorie/droit d'accès du billet.
- Le statut de remise est synchronisé au serveur ; les conflits hors ligne sont signalés pour arbitrage.

### 2. Retrait anticipé chez un partenaire distributeur
- L'organisateur configure des points de retrait partenaires pour un événement.
- Chaque point dispose d'un profil partenaire et d'utilisateurs habilités.
- Le client choisit un point de retrait disponible depuis la page de commande ou consulte les points proposés.
- Le client présente son billet QR code au partenaire.
- Le partenaire vérifie le billet via l'application de scan RO TICKETS.
- Si le billet est payé, valide, non utilisé et non déjà associé à un retrait, le partenaire enregistre la remise.
- Le partenaire remet le bracelet et le système enregistre l'heure, le point, l'utilisateur opérateur et le billet concerné.
- Une confirmation visuelle est affichée à l'écran. Aucun SMS/WhatsApp n'est requis dans le modèle FREE.

## Règles métier obligatoires

- Un billet donne droit à un seul bracelet correspondant à son type/catégorie.
- Un même billet ne peut être utilisé pour retirer un bracelet chez plusieurs partenaires ou à l'entrée.
- Un billet dont le bracelet a déjà été remis ne doit pas permettre une seconde remise.
- Un billet déjà utilisé à l'entrée ne peut pas être retiré ensuite chez un partenaire.
- Un billet retiré chez un partenaire reste valide pour accéder à l'événement, sauf si l'organisateur choisit explicitement une politique de contrôle différente. Le scan à l'entrée doit alors reconnaître le statut « bracelet déjà remis » et appliquer la règle d'accès configurée.
- La remise du bracelet et le contrôle d'entrée sont deux opérations distinctes. Le retrait anticipé ne doit pas marquer automatiquement le billet comme « entré » ou « utilisé ».
- Le personnel ne doit jamais pouvoir créer un droit d'accès en remettant un bracelet sans billet valide.
- Chaque remise doit être idempotente et journalisée.
- Les quantités de bracelets par catégorie et par point de retrait doivent être suivies afin d'éviter les ruptures et les remises au-delà du stock affecté.
- Les annulations, remboursements et révocations doivent empêcher toute remise ultérieure ; si un bracelet a déjà été remis, l'interface doit signaler un incident à traiter par l'organisateur.
- Les opérations hors ligne de remise chez les partenaires ne doivent être autorisées que si l'organisateur active explicitement ce mode et que l'appareil a téléchargé un manifeste de billets et un stock de bracelets. Les conflits de remise entre appareils isolés sont mis en quarantaine lors de la synchronisation ; ne jamais présenter une garantie anti-double-remise globale en mode hors ligne isolé.

## Rôles et périmètres

- Organisateur : crée les points partenaires, attribue les stocks, active/désactive les points, consulte les remises et les écarts.
- Responsable de point partenaire : consulte uniquement son point, ses stocks et ses remises ; ne peut pas modifier les billets ni les événements.
- Agent de distribution : scanne et enregistre les remises selon les droits affectés.
- Contrôleur à l'entrée : contrôle l'accès et voit si le bracelet a déjà été remis.
- Administrateur RO TICKETS : supervise les points, les habilitations, les journaux et les litiges.

## Données et états à prévoir

Modèle conceptuel à valider avant migration :
- DistributionPoint : événement, nom, adresse, coordonnées facultatives, horaires, statut, contact opérationnel.
- DistributionPointUser : utilisateur, point, rôle, dates d'activation/révocation.
- BraceletInventory : point ou entrée événement, type de billet, quantité reçue, quantité remise, mouvements et ajustements audités.
- BraceletHandover : billet, point ou entrée, opérateur, date/heure, canal de remise, clé d'idempotence et statut.
- Les journaux d'audit doivent conserver l'historique des transferts de stock, remises, annulations et tentatives en doublon.

Le statut de remise du bracelet doit être distinct du statut du billet (VALID/USED/CANCELLED/REFUNDED) et du statut d'entrée. Ne pas réutiliser le champ Ticket.status pour représenter la remise d'un bracelet.

## Écrans nécessaires

### Organisateur
- Gestion des points partenaires et des accès opérateurs.
- Affectation et transfert de stock de bracelets par catégorie.
- Vue temps réel des quantités distribuées, restantes et des anomalies.
- Export des listes de remise et rapprochement après événement.

### Partenaire distributeur
- Sélection de son point.
- Scan QR.
- Résultat immédiat : billet valide / déjà retiré / non payé / annulé / déjà entré.
- Bouton de confirmation de remise, avec validation atomique côté serveur.
- Consultation de l'historique de son point.

### Entrée de l'événement
- Scan du billet.
- Indication « bracelet déjà remis chez partenaire » ou « bracelet à remettre ».
- Contrôle d'accès séparé de la remise physique.
- Si le bracelet est remis à l'entrée, enregistrer la remise et l'entrée selon la politique de l'événement.

## Critères d'acceptation

- Un participant peut obtenir son bracelet à l'entrée ou à un point partenaire autorisé.
- Un billet ne peut recevoir qu'une seule remise de bracelet.
- Un retrait anticipé ne consomme pas le droit d'entrée.
- Le scan à l'entrée reconnaît un bracelet déjà remis et laisse passer un billet toujours valide.
- Les stocks sont suivis par événement, catégorie et point de retrait.
- Chaque remise et chaque mouvement de stock sont auditables.
- Les permissions des partenaires sont strictement limitées à leur point.
- Aucun service SMS/WhatsApp payant n'est nécessaire pour choisir un point ou confirmer une remise.

## Identifiant imprimé sur le bracelet

Chaque bracelet remis doit porter l'identifiant unique du billet auquel il est associé. Cette règle s'applique aux remises chez un partenaire comme aux remises à l'entrée.

- L'identifiant imprimé doit être exactement celui du billet, sans être tronqué ni réutilisé.
- Le bracelet comporte l'identifiant en clair, lisible par un agent, ainsi qu'un QR code ou code-barres permettant de retrouver le billet dans RO TICKETS.
- Le QR code du bracelet doit être un identifiant de contrôle opaque ou un pointeur sécurisé ; il ne doit pas exposer le jeton privé de récupération du billet ni permettre de révéler les données personnelles du participant.
- À la remise, l'application associe atomiquement le billet et l'identifiant du bracelet, puis enregistre le point, l'opérateur et l'heure.
- Le système refuse toute tentative d'associer un second bracelet au même billet ou de réassocier un identifiant de bracelet déjà attribué.
- Le contrôle à l'entrée compare le billet présenté avec l'identifiant imprimé/scanné sur le bracelet et signale toute discordance.
- Si l'impression est illisible, endommagée ou si le bracelet doit être remplacé, seul un responsable habilité peut effectuer un remplacement tracé : ancien identifiant invalidé, nouveau identifiant lié au même billet, motif et opérateur enregistrés.
- L'identifiant imprimé ne remplace jamais la validation serveur du billet : une copie visuelle ou un bracelet contrefait ne doit pas suffire à autoriser l'accès.

Le modèle de données devra donc conserver un identifiant de bracelet unique et son lien avec le billet dans l'enregistrement de remise (ou une entité Bracelet dédiée si nécessaire). Les contraintes d'unicité doivent être garanties en base de données, pas seulement dans l'interface.
