import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { after, before, test } from "node:test";
import { application } from "../dist/application.js";
import { prisma } from "../dist/configuration/base-donnees.js";

let serveur;
let origine;

before(async () => {
  process.env.WAVE_WEBHOOK_SECRET = "test-wave-webhook-secret-which-is-long-enough";
  process.env.TICKET_SIGNING_SECRET = "test-ticket-signing-secret-which-is-long-enough";
  serveur = application.listen(0);
  await new Promise((resolve, reject) => {
    serveur.once("listening", resolve);
    serveur.once("error", reject);
  });
  const adresse = serveur.address();
  if (!adresse || typeof adresse === "string") throw new Error("Port HTTP de test indisponible.");
  origine = `http://127.0.0.1:${adresse.port}`;
});

after(async () => {
  if (serveur) await new Promise((resolve, reject) => serveur.close((erreur) => erreur ? reject(erreur) : resolve()));
  await prisma.$disconnect();
});

test("Webhook Wave rejette une signature absente ou invalide", async () => {
  const payload = JSON.stringify({ type: "checkout.session.payment_failed", data: { id: "cos-test123" } });
  const reponse = await fetch(`${origine}/api/v1/paiements/wave/webhook`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: payload,
  });
  const corps = await reponse.json();

  assert.equal(reponse.status, 401);
  assert.equal(corps.succes, false);
  assert.equal(corps.erreur.code, "SIGNATURE_OU_EVENEMENT_INVALIDE");
});

test("Webhook Wave vérifie la signature avant toute recherche de paiement", async () => {
  const payload = JSON.stringify({ type: "checkout.session.payment_failed", data: { id: "cos-inconnu123" } });
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = createHmac("sha256", process.env.WAVE_WEBHOOK_SECRET)
    .update(timestamp + payload)
    .digest("hex");
  const reponse = await fetch(`${origine}/api/v1/paiements/wave/webhook`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "wave-signature": `t=${timestamp},v1=${signature}`,
    },
    body: payload,
  });
  const corps = await reponse.json();

  assert.equal(reponse.status, 400);
  assert.equal(corps.succes, false);
  assert.equal(corps.erreur.code, "PAIEMENT_NON_ASSOCIE");
});

test("Initialisation Wave rejette une référence de commande mal formée", async () => {
  const reponse = await fetch(`${origine}/api/v1/paiements/wave/invalide/initialiser`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}",
  });
  const corps = await reponse.json();

  assert.equal(reponse.status, 400);
  assert.equal(corps.succes, false);
  assert.equal(corps.erreur.code, "REFERENCE_INVALIDE");
});


test("La création d'une recharge de réserve Wave exige une session organisateur", async () => {
  const reponse = await fetch(`${origine}/api/v1/paiements/wave/portefeuille/recharger`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      requestId: "a4b6a62f-5b22-4f7a-ae72-f5b8d8a4f71e",
      amount: 5000,
      currency: "XOF",
    }),
  });
  const corps = await reponse.json();

  assert.equal(reponse.status, 401);
  assert.equal(corps.succes, false);
  assert.equal(corps.erreur.code, "AUTHENTIFICATION_REQUISE");
});
