# Expérience de paiement RO TICKETS

## Décision produit

**Wave est l'unique moyen de paiement mobile retenu pour le lancement.** Orange Money est mis de côté et ne fait pas partie du périmètre actuel. Le paiement en espèces au guichet reste un mode distinct si l'organisateur l'active.

Le parcours Wave est direct :

1. Le client choisit un événement et un tarif.
2. Il saisit son numéro de téléphone.
3. Il choisit Wave et appuie sur « Payer ».
4. RO TICKETS crée une commande en attente et une session Wave.
5. Le navigateur ouvre directement l'URL de paiement Wave fournie par Checkout (`wave_launch_url`).
6. Le client confirme le paiement dans Wave.
7. Wave notifie le backend.
8. Le backend vérifie la signature, la référence, le montant, la devise et l'état de la commande avant de confirmer le paiement et d'émettre les billets.
9. Au retour du client, RO TICKETS affiche le popup de réussite et donne accès au billet.

## Règle de vérité

Le retour navigateur, un paramètre `result=success`, une capture d'écran ou un clic du client ne constituent jamais une preuve de paiement. Seule la confirmation vérifiée côté serveur déclenche l'émission des billets et le popup « C'est validé ! ».

Si le client revient avant la notification Wave, la page affiche « Vérification de votre paiement en cours… » et actualise l'état depuis le serveur. Si Wave confirme un échec, aucun billet n'est émis.

## Expérience de confirmation

- Popup plein écran, visuel RO TICKETS, validation verte et confettis légers.
- Afficher le montant et la référence de la commande.
- Action principale : « Découvrir mon billet ».
- Animation respectueuse de `prefers-reduced-motion`.
- Aucun son forcé ; toute lecture audio éventuelle devra être activée explicitement par le client.

## Périmètre fournisseur

### Wave — actif pour le lancement

Le backend Express possède déjà une initialisation de session Wave, une redirection vers l'URL de lancement et un webhook signé qui vérifie montant, devise et référence avant l'émission des billets. Le frontend checkout ouvre directement l'URL retournée.

### Orange Money — hors périmètre

Aucun développement, écran, adaptateur actif ni test Orange Money n'est requis pour cette phase. La décision pourra être réexaminée ultérieurement, sans bloquer le lancement Wave.

## État de cette livraison

- [x] Wave retenu comme unique paiement mobile du lancement.
- [x] Clarification du parcours direct Wave.
- [x] Popup client affiché uniquement après confirmation serveur.
- [x] Montant et référence affichés dans le popup.
- [x] Animation avec prise en compte de la réduction des animations.
- [x] Texte de checkout précisant l'ouverture directe de Wave.
- [ ] Tests automatisés du popup et du parcours complet de retour après webhook.
- [ ] Vérification end-to-end sur iOS et Android, y compris le retour de Wave vers le navigateur.
