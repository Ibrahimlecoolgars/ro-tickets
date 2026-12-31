import assert from "node:assert/strict";
import { test } from "node:test";
import { createHash, createHmac } from "node:crypto";
import { creerAdaptateurPayTech, verifierNotificationPayTech } from "../dist/services/paiements/paytech.adapter.js";

const apiKey = "cle-paytech-test";
const apiSecret = "secret-paytech-test";

function notification(overrides = {}) {
  const data = {
    type_event: "sale_complete",
    ref_command: "RT-CMD-123",
    token: "paytech-token-123",
    item_price: 5000,
    currency: "XOF",
    ...overrides,
  };
  const message = `${data.final_item_price ?? data.item_price}|${data.ref_command}|${apiKey}`;
  data.hmac_compute = createHmac("sha256", apiSecret).update(message).digest("hex");
  return JSON.stringify(data);
}

test("PayTech valide un IPN sale_complete signé HMAC et le normalise", () => {
  const resultat = verifierNotificationPayTech(notification(), apiKey, apiSecret);
  assert.equal(resultat.referenceFournisseur, "paytech-token-123");
  assert.equal(resultat.referenceClient, "RT-CMD-123");
  assert.equal(resultat.statut, "PAID");
  assert.equal(resultat.montant, 5000);
  assert.equal(resultat.devise, "XOF");
});

test("PayTech rejette un HMAC falsifié", () => {
  const corps = JSON.parse(notification());
  corps.hmac_compute = "0".repeat(64);
  assert.throws(() => verifierNotificationPayTech(JSON.stringify(corps), apiKey, apiSecret), /PAYTECH_HMAC_INVALIDE/);
});

test("PayTech accepte la vérification SHA256 documentée en secours", () => {
  const corps = JSON.parse(notification());
  delete corps.hmac_compute;
  corps.api_key_sha256 = createHash("sha256").update(apiKey).digest("hex");
  corps.api_secret_sha256 = createHash("sha256").update(apiSecret).digest("hex");
  const resultat = verifierNotificationPayTech(JSON.stringify(corps), apiKey, apiSecret);
  assert.equal(resultat.statut, "PAID");
});

test("PayTech normalise une annulation sans valider la commande", () => {
  const resultat = verifierNotificationPayTech(notification({ type_event: "sale_canceled" }), apiKey, apiSecret);
  assert.equal(resultat.statut, "FAILED");
});

test("PayTech rejette les événements non gérés, devise incorrecte et signature absente", () => {
  assert.throws(() => verifierNotificationPayTech(notification({ type_event: "refund_complete" }), apiKey, apiSecret), /PAYTECH_TYPE_EVENEMENT_NON_GERE/);
  assert.throws(() => verifierNotificationPayTech(notification({ currency: "EUR" }), apiKey, apiSecret), /PAYTECH_DEVISE_INVALIDE/);
  const corps = JSON.parse(notification());
  delete corps.hmac_compute;
  assert.throws(() => verifierNotificationPayTech(JSON.stringify(corps), apiKey, apiSecret), /PAYTECH_SIGNATURE_INVALIDE/);
});

test("PayTech crée une session Wave et Orange Money en sandbox et vérifie le domaine de redirection", async () => {
  const ancienFetch = globalThis.fetch;
  let requete;
  globalThis.fetch = async (url, options) => {
    requete = { url: String(url), options };
    return new Response(JSON.stringify({
      success: 1,
      token: "paytech-token",
      redirect_url: "https://paytech.sn/payment/checkout/paytech-token",
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  try {
    const adaptateur = creerAdaptateurPayTech({ apiKey, apiSecret, environnement: "test" });
    const session = await adaptateur.creerSession({
      reference: "RT-ORDER-1",
      idempotencyKey: "payment-1",
      montant: 7500,
      devise: "XOF",
      urlRetourSucces: "https://tickets.example/success",
      urlRetourEchec: "https://tickets.example/cancel",
    });
    assert.deepEqual(session, {
      referenceFournisseur: "paytech-token",
      urlPaiement: "https://paytech.sn/payment/checkout/paytech-token",
    });
    assert.equal(requete.url, "https://paytech.sn/api/payment/request-payment");
    const corps = JSON.parse(requete.options.body);
    assert.equal(corps.target_payment, "Wave, Orange Money");
    assert.equal(corps.env, "test");
    assert.equal(corps.ref_command, "RT-ORDER-1");
    assert.equal(requete.options.headers.API_SECRET, apiSecret);
  } finally {
    globalThis.fetch = ancienFetch;
  }
});

test("PayTech refuse les secrets absents et les montants invalides", async () => {
  assert.throws(() => creerAdaptateurPayTech({ apiKey: " ", apiSecret }), /PAYTECH_SECRETS_ABSENTS/);
  const adaptateur = creerAdaptateurPayTech({ apiKey, apiSecret });
  await assert.rejects(() => adaptateur.creerSession({
    reference: "RT-ORDER-2",
    idempotencyKey: "payment-2",
    montant: 0,
    devise: "XOF",
    urlRetourSucces: "https://tickets.example/success",
    urlRetourEchec: "https://tickets.example/cancel",
  }), /PAYTECH_MONTANT_OU_DEVISE_INVALIDE/);
});
