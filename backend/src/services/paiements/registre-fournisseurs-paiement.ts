import type {
  AdaptateurFournisseurPaiement,
  FournisseurPaiementId,
} from "./types-fournisseur-paiement.js";

/**
 * Registre en mémoire des adaptateurs disponibles dans ce processus.
 * Les adaptateurs sont enregistrés au démarrage par le composition root.
 * Aucun fournisseur n'est activé implicitement.
 */
const adaptateurs = new Map<FournisseurPaiementId, AdaptateurFournisseurPaiement>();

export function enregistrerFournisseurPaiement(adaptateur: AdaptateurFournisseurPaiement): void {
  if (adaptateurs.has(adaptateur.id)) {
    throw new Error("FOURNISSEUR_PAIEMENT_DEJA_ENREGISTRE:" + adaptateur.id);
  }
  adaptateurs.set(adaptateur.id, adaptateur);
}

export function obtenirFournisseurPaiement(id: FournisseurPaiementId): AdaptateurFournisseurPaiement {
  const adaptateur = adaptateurs.get(id);
  if (!adaptateur) throw new Error("FOURNISSEUR_PAIEMENT_NON_CONFIGURE:" + id);
  return adaptateur;
}

export function listerFournisseursPaiementDisponibles(): FournisseurPaiementId[] {
  return [...adaptateurs.keys()];
}

/** Réservé aux tests pour isoler le registre entre scénarios. */
export function reinitialiserRegistreFournisseursPaiement(): void {
  adaptateurs.clear();
}
