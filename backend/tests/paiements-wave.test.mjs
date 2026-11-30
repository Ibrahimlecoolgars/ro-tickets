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


test("Une recharge Wave confirmée crédite le portefeuille une seule fois, même avec un webhook rejoué", async () => {
  const suffix = crypto.randomUUID();
  const organizer = await prisma.user.create({
    data: {
      email: `wallet-topup-${suffix}@example.test`,
      fullName: "Organisateur test portefeuille",
      role: "ORGANIZER",
    },
    select: { id: true },
  });
  const reference = `RTW-${suffix}`;
  const providerReference = `cos-wallet-${suffix.replaceAll("-", "")}`;
  const amount = 5000;

  try {
    await prisma.organizerWalletTopUp.create({
      data: {
        reference,
        organizerId: organizer.id,
        amount,
        currency: "XOF",
        providerReference,
      },
    });

    const payload = JSON.stringify({
      type: "checkout.session.completed",
      data: {
        id: providerReference,
        client_reference: reference,
        amount: String(amount),
        currency: "XOF",
        payment_status: "succeeded",
      },
    });
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = createHmac("sha256", process.env.WAVE_WEBHOOK_SECRET)
      .update(timestamp + payload)
      .digest("hex");

    const envoyerWebhook = () => fetch(`${origine}/api/v1/paiements/wave/webhook`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "wave-signature": `t=${timestamp},v1=${signature}`,
      },
      body: payload,
    });

    const premier = await envoyerWebhook();
    assert.equal(premier.status, 200);
    const deuxieme = await envoyerWebhook();
    assert.equal(deuxieme.status, 200);

    const portefeuille = await prisma.organizerWallet.findUnique({
      where: { organizerId_currency: { organizerId: organizer.id, currency: "XOF" } },
    });
    const ecritures = await prisma.organizerWalletEntry.findMany({
      where: { idempotencyKey: `wallet-topup:${reference}` },
    });
    const recharge = await prisma.organizerWalletTopUp.findUnique({ where: { reference } });

    assert.equal(portefeuille?.balance, amount);
    assert.equal(ecritures.length, 1);
    assert.equal(recharge?.status, "SUCCEEDED");
    assert.ok(recharge?.verifiedAt);
  } finally {
    await prisma.organizerWalletEntry.deleteMany({ where: { idempotencyKey: `wallet-topup:${reference}` } });
    await prisma.organizerWallet.deleteMany({ where: { organizerId: organizer.id } });
    await prisma.organizerWalletTopUp.deleteMany({ where: { reference } });
    await prisma.auditLog.deleteMany({ where: { actorId: organizer.id } });
    await prisma.user.delete({ where: { id: organizer.id } });
  }
});

test("Une recharge Wave dont le montant ne correspond pas ne crédite pas la réserve", async () => {
  const suffix = crypto.randomUUID();
  const organizer = await prisma.user.create({
    data: {
      email: `wallet-mismatch-${suffix}@example.test`,
      fullName: "Organisateur test montant",
      role: "ORGANIZER",
    },
    select: { id: true },
  });
  const reference = `RTW-${suffix}`;
  const providerReference = `cos-mismatch-${suffix.replaceAll("-", "")}`;

  try {
    await prisma.organizerWalletTopUp.create({
      data: {
        reference,
        organizerId: organizer.id,
        amount: 5000,
        currency: "XOF",
        providerReference,
      },
    });

    const payload = JSON.stringify({
      type: "checkout.session.completed",
      data: {
        id: providerReference,
        client_reference: reference,
        amount: "4999",
        currency: "XOF",
        payment_status: "succeeded",
      },
    });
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

    assert.equal(reponse.status, 400);
    const portefeuille = await prisma.organizerWallet.findUnique({
      where: { organizerId_currency: { organizerId: organizer.id, currency: "XOF" } },
    });
    const recharge = await prisma.organizerWalletTopUp.findUnique({ where: { reference } });
    assert.equal(portefeuille, null);
    assert.equal(recharge?.status, "PENDING");
  } finally {
    await prisma.organizerWalletTopUp.deleteMany({ where: { reference } });
    await prisma.user.delete({ where: { id: organizer.id } });
  }
});
