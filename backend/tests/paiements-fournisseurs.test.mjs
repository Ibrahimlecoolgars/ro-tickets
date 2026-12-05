import assert from "node:assert/strict";
import { test } from "node:test";
import { createHmac } from "node:crypto";
import { creerAdaptateurWave, verifierEvenementWave } from "../dist/services/paiements/wave.adapter.js";
import {
  enregistrerFournisseurPaiement,
  obtenirFournisseurPaiement,
  listerFournisseursPaiementDisponibles,
  reinitialiserRegistreFournisseursPaiement,
} from "../dist/services/paiements/registre-fournisseurs-paiement.js";
import { initialiserFournisseursPaiement } from "../dist/configuration/initialiser-fournisseurs-paiement.js";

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

test("L'adaptateur Wave normalise un webhook signé et rejette une signature altérée", () => {
  process.env.WAVE_WEBHOOK_SECRET = "secret-de-test-wave-suffisamment-long";
  const payload = JSON.stringify({
    type: "checkout.session.completed",
    data: {
      id: "cos-test123",
      client_reference: "RT-test",
      amount: "2500",
      currency: "XOF",
      payment_status: "succeeded",
    },
  });
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = createHmac("sha256", process.env.WAVE_WEBHOOK_SECRET)
    .update(timestamp + payload)
    .digest("hex");

  assert.deepEqual(
    verifierEvenementWave(payload, `t=${timestamp},v1=${signature}`),
    {
      providerReference: "cos-test123",
      clientReference: "RT-test",
      status: "PAID",
      amount: 2500,
      currency: "XOF",
    },
  );
  assert.throws(
    () => verifierEvenementWave(payload, `t=${timestamp},v1=${"0".repeat(64)}`),
    /SIGNATURE_INVALIDE/,
  );
});

test("L'adaptateur Wave reconnaît un événement de paiement échoué", () => {
  process.env.WAVE_WEBHOOK_SECRET = "secret-de-test-wave-suffisamment-long";
  const payload = JSON.stringify({
    type: "checkout.session.payment_failed",
    data: { id: "cos-failed123", client_reference: "RT-failed" },
  });
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = createHmac("sha256", process.env.WAVE_WEBHOOK_SECRET)
    .update(timestamp + payload)
    .digest("hex");

  assert.deepEqual(
    verifierEvenementWave(payload, `t=${timestamp},v1=${signature}`),
    {
      providerReference: "cos-failed123",
      clientReference: "RT-failed",
      status: "FAILED",
    },
  );
});

test("L'adaptateur Wave respecte le contrat fournisseur commun", async () => {
  process.env.WAVE_WEBHOOK_SECRET = "secret-de-test-wave-suffisamment-long";
  const adaptateurWave = creerAdaptateurWave("cle-api-de-test");
  const payload = JSON.stringify({
    type: "checkout.session.completed",
    data: {
      id: "cos-contract123",
      client_reference: "RT-contract",
      amount: "5000",
      currency: "XOF",
      payment_status: "succeeded",
    },
  });
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = createHmac("sha256", process.env.WAVE_WEBHOOK_SECRET)
    .update(timestamp + payload)
    .digest("hex");

  assert.equal(adaptateurWave.id, "WAVE");
  const evenement = await adaptateurWave.verifierWebhook({
    corpsBrut: payload,
    entetes: { "Wave-Signature": `t=${timestamp},v1=${signature}` },
  });
  assert.equal(evenement.referenceFournisseur, "cos-contract123");
  assert.equal(evenement.referenceClient, "RT-contract");
  assert.equal(evenement.statut, "PAID");
  assert.equal(evenement.montant, 5000);
  assert.equal(evenement.devise, "XOF");
  assert.ok(evenement.dateEvenement instanceof Date);
});

test("L'adaptateur Wave exige une clé API explicite", () => {
  assert.throws(() => creerAdaptateurWave(" "), /WAVE_API_KEY_ABSENTE/);
});

test("Le démarrage enregistre Wave uniquement avec ses deux secrets", () => {
  const ancienneCle = process.env.WAVE_API_KEY;
  const ancienSecret = process.env.WAVE_WEBHOOK_SECRET;
  reinitialiserRegistreFournisseursPaiement();

  try {
    process.env.WAVE_API_KEY = "cle-api-test";
    delete process.env.WAVE_WEBHOOK_SECRET;
    assert.deepEqual(initialiserFournisseursPaiement(), []);

    process.env.WAVE_WEBHOOK_SECRET = "secret-webhook-test";
    assert.deepEqual(initialiserFournisseursPaiement(), ["WAVE"]);
    assert.equal(obtenirFournisseurPaiement("WAVE").id, "WAVE");
  } finally {
    reinitialiserRegistreFournisseursPaiement();
    if (ancienneCle === undefined) delete process.env.WAVE_API_KEY;
    else process.env.WAVE_API_KEY = ancienneCle;
    if (ancienSecret === undefined) delete process.env.WAVE_WEBHOOK_SECRET;
    else process.env.WAVE_WEBHOOK_SECRET = ancienSecret;
  }
});

test("L'adaptateur Wave crée une session avec deux URLs de retour distinctes", async () => {
  const ancienFetch = globalThis.fetch;
  const appels = [];
  globalThis.fetch = async (url, options = {}) => {
    appels.push({ url: String(url), options });
    if (options.method !== "POST") {
      return new Response(JSON.stringify({ result: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response(JSON.stringify({
      id: "cos-session123",
      client_reference: "RT-session",
      amount: "7500",
      currency: "XOF",
      wave_launch_url: "https://pay.wave.com/c/pay/cos-session123",
    }), {
      status: 201,
      headers: { "Content-Type": "application/json" },
    });
  };

  try {
    const adaptateurWave = creerAdaptateurWave("cle-api-test");
    const session = await adaptateurWave.creerSession({
      reference: "RT-session",
      idempotencyKey: "payment-session-test",
      montant: 7500,
      devise: "XOF",
      urlRetourSucces: "https://tickets.example.com/retour?result=success",
      urlRetourEchec: "https://tickets.example.com/retour?result=failed",
    });

    assert.deepEqual(session, {
      referenceFournisseur: "cos-session123",
      urlPaiement: "https://pay.wave.com/c/pay/cos-session123",
    });
    assert.equal(appels.length, 2);
    const corps = JSON.parse(appels[1].options.body);
    assert.equal(corps.success_url, "https://tickets.example.com/retour?result=success");
    assert.equal(corps.error_url, "https://tickets.example.com/retour?result=failed");
    assert.equal(corps.client_reference, "RT-session");
  } finally {
    globalThis.fetch = ancienFetch;
  }
});
