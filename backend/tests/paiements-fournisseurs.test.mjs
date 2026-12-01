import assert from "node:assert/strict";
import { test } from "node:test";
import {
  enregistrerFournisseurPaiement,
  obtenirFournisseurPaiement,
  listerFournisseursPaiementDisponibles,
  reinitialiserRegistreFournisseursPaiement,
} from "../dist/services/paiements/registre-fournisseurs-paiement.js";

function adaptateur(id) {
  return {
    id,
    async creerSession() {
      return { referenceFournisseur: "provider-ref", urlPaiement: "https://example.test/pay" };
    },
    async verifierWebhook() {
      return { referenceFournisseur: "provider-ref", statut: "PAID" };
    },
  };
}

test("Le registre expose uniquement les adaptateurs explicitement enregistrés", () => {
  reinitialiserRegistreFournisseursPaiement();
  const wave = adaptateur("WAVE");
  enregistrerFournisseurPaiement(wave);

  assert.equal(obtenirFournisseurPaiement("WAVE"), wave);
  assert.deepEqual(listerFournisseursPaiementDisponibles(), ["WAVE"]);
  reinitialiserRegistreFournisseursPaiement();
});

test("Le registre refuse un fournisseur non configuré", () => {
  reinitialiserRegistreFournisseursPaiement();
  assert.throws(
    () => obtenirFournisseurPaiement("PAYDUNYA"),
    /FOURNISSEUR_PAIEMENT_NON_CONFIGURE:PAYDUNYA/,
  );
});

test("Le registre empêche le remplacement silencieux d'un adaptateur", () => {
  reinitialiserRegistreFournisseursPaiement();
  enregistrerFournisseurPaiement(adaptateur("WAVE"));
  assert.throws(
    () => enregistrerFournisseurPaiement(adaptateur("WAVE")),
    /FOURNISSEUR_PAIEMENT_DEJA_ENREGISTRE:WAVE/,
  );
  reinitialiserRegistreFournisseursPaiement();
});
