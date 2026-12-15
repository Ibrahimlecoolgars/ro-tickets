# Expérience de paiement RO TICKETS

## Décision produit

Le parcours de paiement doit être direct, sans écran intermédiaire inutile :

1. Le client choisit un événement et un tarif.
2. Il saisit le numéro de téléphone associé à l'achat.
3. Il choisit un fournisseur de paiement activé.
4. Il appuie sur « Payer ».
5. RO TICKETS crée une commande en attente et une session chez le fournisseur.
6. Le navigateur ouvre directement l'URL de paiement fournie par le fournisseur. Pour Wave, utiliser le `wave_launch_url` retourné par Checkout.
7. Le fournisseur traite le paiement et notifie le backend.
8. Le backend vérifie la signature, la référence, le montant, la devise et l'état de la commande avant de marquer le paiement comme réussi et d'émettre les billets.
9. À son retour, le client voit une célébration de confirmation puis accède à son billet.

## Règle de vérité

Le retour navigateur, un paramètre `result=success`, une capture d'écran ou un clic du client ne constituent jamais une preuve de paiement. Seule la confirmation vérifiée côté serveur déclenche l'émission des billets et le popup « C'est validé ! ».

Si le client revient avant la notification du fournisseur, la page affiche « Vérification de votre paiement en cours… » et actualise l'état depuis le serveur. Si le fournisseur confirme un échec, aucun billet n'est émis.

## Expérience de confirmation

- Popup plein écran, visuel RO TICKETS, validation verte et confettis légers.
- Afficher le montant et la référence de la commande.
- Action principale : « Découvrir mon billet ».
- Animation respectueuse de `prefers-reduced-motion`.
- Aucun son forcé ; toute lecture audio éventuelle devra être activée explicitement par le client.

## Fournisseurs

### Wave

Le backend Express possède déjà une initialisation de session Wave, une redirection vers l'URL de lancement et un webhook signé qui vérifie montant, devise et référence avant l'émission des billets. Le frontend checkout ouvre directement l'URL retournée.

### Orange Money

L'option doit être activée uniquement après intégration du produit marchand Orange Money retenu, réception des identifiants marchands et validation des callbacks en environnement de test. Ne pas simuler une URL de lancement ni afficher Orange Money comme moyen de paiement opérationnel avant ces prérequis.

Le portail développeur Orange Sonatel demande une entreprise légalement enregistrée et des pièces administratives, notamment RCCM et NINEA, pour le passage en production. Les contrats et identifiants du marchand sont requis avant d'activer les paiements réels.

## État de cette livraison

- [x] Clarification du parcours direct Wave.
- [x] Popup client affiché uniquement sur la page rendue après confirmation serveur du paiement.
- [x] Montant et référence affichés dans le popup.
- [x] Animation avec prise en compte de la réduction des animations.
- [x] Texte de checkout précisant l'ouverture directe de Wave.
- [ ] Tests automatisés du popup et du parcours complet de retour après webhook.
- [ ] Intégration Orange Money et tests sandbox avec les identifiants marchands.
- [ ] Vérification end-to-end sur iOS et Android, y compris le retour de l'application de paiement vers le navigateur.
