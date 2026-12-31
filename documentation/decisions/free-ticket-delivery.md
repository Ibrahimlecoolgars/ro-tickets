# Décision d’architecture — Livraison FREE des billets

- Statut : décision produit adoptée
- Périmètre : achat public, confirmation de paiement et accès aux billets
- Modèle : aucun coût de messagerie transactionnelle au lancement

## Décision

RO TICKETS lance la livraison des billets sans SMS, sans WhatsApp et sans fournisseur de notification payant. La livraison est assurée dans le navigateur, directement après confirmation serveur du paiement.

Cette décision ne modifie ni les moyens de paiement ni les frais de plateforme. « FREE » signifie ici que RO TICKETS ne paie aucun canal de notification pour remettre le billet au client.

## Parcours cible

1. Le client passe commande en invité avec son numéro de téléphone, sans obligation de créer un compte.
2. Le client termine le paiement (Wave) ou présente sa référence au guichet pour une vente espèces.
3. Le serveur confirme le paiement. Le navigateur ne peut jamais déclencher lui-même l’émission d’un billet.
4. Le serveur émet les billets de façon idempotente et la page de confirmation les affiche immédiatement.
5. Le client peut imprimer la page ou télécharger un document contenant ses billets. Les QR codes restent les justificatifs de contrôle.
6. La page indique explicitement au client de sauvegarder ses billets avant de quitter le navigateur.

## Accès et confidentialité

La référence de commande ne doit pas être utilisée comme seul secret d’accès aux QR codes.

Le parcours cible doit utiliser un jeton de récupération opaque, dérivé par HMAC avec un secret serveur et distinct de la référence :
- seul le hash du jeton est conservé en base ;
- le jeton brut est remis au client dans l’URL privée de confirmation après création de la commande ;
- les routes de lecture des billets vérifient le jeton et l’état payé de la commande ;
- le jeton n’est jamais inclus dans les QR codes des billets ou les notifications ; les URL contenant le jeton doivent être exclues des journaux applicatifs et protégées par une politique Referrer-Policy stricte ;
- les réponses publiques ne divulguent pas les billets si le jeton est absent ou invalide.

Comme aucun canal de vérification n’est payé, la récupération sur un autre appareil après perte du lien ne peut pas être automatique. Le support organisateur/admin devra appliquer une procédure manuelle de vérification avant toute réémission ou assistance. Ne jamais utiliser le seul numéro de téléphone non vérifié comme preuve de propriété.

## Politique de messagerie

- Aucun SMS transactionnel automatique.
- Aucun message WhatsApp automatique.
- Aucun fallback payant.
- L’outbox SMS/WhatsApp n’est pas un prérequis à la confirmation de paiement ou à l’émission des billets.
- Les consentements de messagerie éventuellement collectés ne déclenchent aucun envoi dans le modèle FREE.
- Une future activation des notifications devra être une option commerciale distincte, activée explicitement et avec budget/fournisseur approuvés.

## États de commande

- PENDING : afficher la référence et l’état du paiement, sans billet.
- PAID : afficher les billets et les actions d’impression/téléchargement.
- FAILED / réservation expirée : aucun billet visible.
- CASH en attente : afficher la référence à présenter au guichet ; ne pas afficher de QR valide avant confirmation de l’encaissement.

## Changements techniques requis avant production

La branche auditée dispose déjà d’une page de statut qui affiche les QR codes lorsque la commande est PAID. Toutefois, elle recherche actuellement la commande avec sa référence seule. Le modèle de données Order ne possède pas encore de jeton privé de récupération. Ce mécanisme n’est donc pas considéré comme suffisamment protégé pour la production.

Travaux requis :
1. Ajouter un champ de hash de jeton de livraison sur Order et une migration additive.
2. Dériver un jeton opaque avec un secret serveur fort, puis ne conserver que son hash en base ; le même jeton peut être reproduit lors d'une reprise idempotente.
3. Remettre le jeton brut au client dans l’URL de suivi ; préserver le même jeton lors d’une reprise idempotente, sans permettre de le reconstruire depuis la base.
4. Protéger toutes les lectures publiques de billets par ce jeton et par le statut PAID.
5. Retirer la référence seule comme moyen d’accès aux QR codes.
6. Ajouter une action d'impression / « enregistrer en PDF » depuis la page de billets, sans envoyer de message.
7. Ajouter des tests : jeton invalide, absence de jeton, commande non payée, commande payée, reprise idempotente, absence de fuite du jeton dans les logs.
8. Désactiver le déclenchement de l’outbox de notification dans le flux de paiement tant que le modèle FREE est actif.

## Critères d’acceptation

- Un achat payé affiche les billets sans compte client et sans envoi SMS/WhatsApp.
- Une commande non payée ne donne jamais accès à un QR valide.
- La référence de commande seule ne permet jamais de consulter les billets.
- Le lien privé permet de retrouver les billets sur un autre appareil tant que le client l’a conservé.
- L’impression/téléchargement fonctionne depuis la page de confirmation.
- Aucun appel à un fournisseur de messagerie n’est nécessaire pour finaliser une commande.
- La perte du lien est traitée par le support selon une vérification manuelle, sans divulgation automatique au seul détenteur du numéro saisi.
