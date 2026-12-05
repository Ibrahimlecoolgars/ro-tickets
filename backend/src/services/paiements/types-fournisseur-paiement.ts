/**
 * Contrat commun des prestataires de paiement.
 *
 * Le domaine RO TICKETS ne doit dépendre ni du SDK ni du format webhook
 * d'un opérateur. Chaque intégration (Wave, agrégateur, etc.) implémente ce contrat.
 */
export type FournisseurPaiementId =
  | "WAVE"
  | "PAYDUNYA"
  | "PAYTECH"
  | "CINETPAY"
  | "ORANGE_MONEY";

export type StatutPaiementNormalise = "PAID" | "FAILED" | "PENDING";

export interface CreerSessionPaiement {
  /** Référence métier stable : une même commande conserve la même clé aux retries. */
  reference: string;
  idempotencyKey: string;
  montant: number;
  devise: string;
  urlRetourSucces: string;
  urlRetourEchec: string;
  metadata?: Record<string, string>;
}

export interface SessionPaiementCreee {
  referenceFournisseur: string;
  urlPaiement: string;
  expireLe?: Date;
}

export interface EvenementPaiementNormalise {
  referenceFournisseur: string;
  referenceClient?: string;
  statut: StatutPaiementNormalise;
  montant?: number;
  devise?: string;
  dateEvenement?: Date;
}

export interface ContexteWebhookPaiement {
  corpsBrut: string;
  entetes: Record<string, string | undefined>;
}

/**
 * Toute implémentation doit vérifier cryptographiquement le webhook
 * avant de retourner un événement normalisé.
 */
export interface AdaptateurFournisseurPaiement {
  readonly id: FournisseurPaiementId;
  creerSession(input: CreerSessionPaiement): Promise<SessionPaiementCreee>;
  verifierWebhook(input: ContexteWebhookPaiement): Promise<EvenementPaiementNormalise>;
}
