import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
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
  const suffix = randomUUID();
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

  // Les écritures de portefeuille sont un registre append-only.
  // Les fixtures utilisent des identifiants uniques dans la base jetable d'intégration ;
  // ne jamais supprimer ni contourner l'historique financier pendant le nettoyage.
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

  // Deux livraisons simultanées du même webhook doivent produire un seul crédit.
  const [premier, deuxieme] = await Promise.all([envoyerWebhook(), envoyerWebhook()]);
  assert.equal(premier.status, 200);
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

});

test("Une recharge Wave dont le montant ne correspond pas ne crédite pas la réserve", async () => {
  const suffix = randomUUID();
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

test("un webhook Wave signé confirme une commande, émet les billets une seule fois et supporte le rejeu", async () => {
  const suffix = randomUUID();
  const organizer = await prisma.user.create({
    data: {
      email: `wave-order-e2e-${suffix}@example.test`,
      fullName: "Organisateur Wave E2E",
      role: "ORGANIZER",
    },
    select: { id: true },
  });
  let eventId;
  let ticketTypeId;
  let orderId;
  const providerReference = `cos-order-${suffix.replaceAll("-", "")}`;
  try {
    const event = await prisma.event.create({
      data: {
        organizerId: organizer.id,
        title: "Concert Wave E2E",
        slug: `wave-e2e-${suffix}`,
        description: "Fixture d'intégration webhook.",
        venue: "Dakar",
        city: "Dakar",
        countryCode: "SN",
        currency: "XOF",
        startsAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        status: "PUBLISHED",
      },
      select: { id: true },
    });
    eventId = event.id;

    const ticketType = await prisma.ticketType.create({
      data: { eventId, name: "Entrée Wave", price: 7500, quantity: 10 },
      select: { id: true },
    });
    ticketTypeId = ticketType.id;

    const order = await prisma.order.create({
      data: {
        reference: `RT-WAVE-${suffix}`,
        status: "PENDING",
        currency: "XOF",
        subtotal: 15000,
        serviceFee: 0,
        total: 15000,
        expiresAt: new Date(Date.now() + 30 * 60 * 1000),
        payment: {
          create: {
            provider: "WAVE",
            providerReference,
            amount: 15000,
            currency: "XOF",
            status: "PENDING",
          },
        },
        items: { create: [{ ticketTypeId, quantity: 2, unitPrice: 7500 }] },
      },
      select: { id: true, reference: true },
    });
    orderId = order.id;

    const payload = JSON.stringify({
      type: "checkout.session.completed",
      data: {
        id: providerReference,
        client_reference: order.reference,
        amount: "15000",
        currency: "XOF",
        payment_status: "succeeded",
      },
    });
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = createHmac("sha256", process.env.WAVE_WEBHOOK_SECRET)
      .update(timestamp + payload)
      .digest("hex");
    const send = () => fetch(`${origine}/api/v1/paiements/wave/webhook`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "wave-signature": `t=${timestamp},v1=${signature}`,
      },
      body: payload,
    });

    const first = await send();
    assert.equal(first.status, 200, await first.clone().text());
    assert.equal((await first.json()).donnees.result, "paid");

    const [paidOrder, payment, tickets, type] = await Promise.all([
      prisma.order.findUnique({ where: { id: orderId } }),
      prisma.payment.findUnique({ where: { orderId } }),
      prisma.ticket.findMany({ where: { orderId } }),
      prisma.ticketType.findUnique({ where: { id: ticketTypeId } }),
    ]);
    assert.equal(paidOrder?.status, "PAID");
    assert.equal(payment?.status, "SUCCEEDED");
    assert.equal(tickets.length, 2);
    assert.equal(type?.sold, 2);

    const replay = await send();
    assert.equal(replay.status, 200, await replay.clone().text());
    assert.equal((await replay.json()).donnees.result, "duplicate");
    assert.equal(await prisma.ticket.count({ where: { orderId } }), 2);
    assert.equal((await prisma.ticketType.findUnique({ where: { id: ticketTypeId } }))?.sold, 2);
  } finally {
    if (orderId) {
      await prisma.auditLog.deleteMany({ where: { entityId: orderId } });
      await prisma.messageLog.deleteMany({ where: { relatedOrderId: orderId } });
      await prisma.platformLedgerEntry.deleteMany({ where: { orderId } });
      await prisma.ticket.deleteMany({ where: { orderId } });
      await prisma.payment.deleteMany({ where: { orderId } });
      await prisma.order.deleteMany({ where: { id: orderId } });
    }
    if (ticketTypeId) await prisma.ticketType.deleteMany({ where: { id: ticketTypeId } });
    if (eventId) await prisma.event.deleteMany({ where: { id: eventId } });
    await prisma.auditLog.deleteMany({ where: { actorId: organizer.id } });
    await prisma.user.deleteMany({ where: { id: organizer.id } });
  }
});


test("parcours complet checkout invité → session Wave simulée → webhook signé → billets émis", async () => {
  const suffix = randomUUID();
  const originalFetch = globalThis.fetch;
  const originalAppUrl = process.env.APP_URL;
  const organizer = await prisma.user.create({
    data: {
      email: `wave-e2e-${suffix}@example.test`,
      fullName: "Organisateur E2E Wave",
      role: "ORGANIZER",
    },
    select: { id: true },
  });
  const phoneE164 = `+22177${String(Date.now()).slice(-7)}`;
  const requestId = randomUUID();
  let eventId;
  let ticketTypeId;
  let orderId;
  let customerId;
  const providerReference = `cos-e2e${suffix.replaceAll("-", "")}`;

  try {
    process.env.APP_URL = "https://ro-tickets.test";
    const event = await prisma.event.create({
      data: {
        organizerId: organizer.id,
        title: "Concert Wave E2E",
        slug: `wave-e2e-${suffix}`,
        description: "Parcours complet simulé sans appel au fournisseur réel.",
        venue: "Dakar",
        city: "Dakar",
        countryCode: "SN",
        currency: "XOF",
        startsAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        status: "PUBLISHED",
      },
      select: { id: true },
    });
    eventId = event.id;

    const ticketType = await prisma.ticketType.create({
      data: { eventId, name: "Entrée standard", price: 5000, quantity: 10 },
      select: { id: true },
    });
    ticketTypeId = ticketType.id;

    globalThis.fetch = async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.startsWith("https://api.wave.com/v1/checkout/sessions/search")) {
        return new Response(JSON.stringify({ result: [] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (url === "https://api.wave.com/v1/checkout/sessions" && init?.method === "POST") {
        const payload = JSON.parse(String(init.body ?? "{}"));
        return new Response(JSON.stringify({
          id: providerReference,
          client_reference: payload.client_reference,
          amount: payload.amount,
          currency: payload.currency,
          wave_launch_url: "https://pay.wave.com/c/e2e-checkout",
        }), {
          status: 201,
          headers: { "content-type": "application/json" },
        });
      }
      // Fail closed: an unexpected provider URL must never reach the real Wave API.
      const hostname = new URL(url).hostname.toLowerCase();
      if (hostname === "wave.com" || hostname.endsWith(".wave.com")) {
        throw new Error("Appel Wave réel interdit dans ce test : endpoint non simulé.");
      }
      return originalFetch(input, init);
    };

    await assert.rejects(
      () => globalThis.fetch("https://api.wave.com/v1/unexpected-endpoint"),
      /Appel Wave réel interdit dans ce test : endpoint non simulé\./,
    );

    const creation = await originalFetch(`${origine}/api/v1/commandes`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        requestId,
        eventId,
        method: "WAVE",
        customer: { phoneE164, fullName: "Acheteur E2E", email: "" },
        items: [{ ticketTypeId, quantity: 2 }],
      }),
    });
    assert.equal(creation.status, 201, await creation.clone().text());
    const commandeCreee = (await creation.json()).donnees;
    assert.ok(commandeCreee.accessToken);
    const commande = await prisma.order.findUnique({ where: { reference: commandeCreee.reference } });
    assert.ok(commande);
    orderId = commande.id;
    customerId = commande.customerId ?? undefined;

    const initialisation = await originalFetch(`${origine}/api/v1/paiements/wave/${commande.reference}/initialiser`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    });
    assert.equal(initialisation.status, 200, await initialisation.clone().text());
    const session = (await initialisation.json()).donnees;
    assert.equal(session.checkoutUrl, "https://pay.wave.com/c/e2e-checkout");

    const paiementAvantWebhook = await prisma.payment.findUnique({ where: { orderId } });
    assert.equal(paiementAvantWebhook?.providerReference, providerReference);
    assert.equal(paiementAvantWebhook?.status, "PENDING");

    const payload = JSON.stringify({
      type: "checkout.session.completed",
      data: {
        id: providerReference,
        client_reference: commande.reference,
        amount: "10000",
        currency: "XOF",
        payment_status: "succeeded",
      },
    });
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = createHmac("sha256", process.env.WAVE_WEBHOOK_SECRET)
      .update(timestamp + payload)
      .digest("hex");
    const envoyerWebhook = () => originalFetch(`${origine}/api/v1/paiements/wave/webhook`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "wave-signature": `t=${timestamp},v1=${signature}`,
      },
      body: payload,
    });

    const webhook = await envoyerWebhook();
    assert.equal(webhook.status, 200, await webhook.clone().text());
    assert.equal((await webhook.json()).donnees.result, "paid");

    const [commandePayee, paiementConfirme, billets, tarif] = await Promise.all([
      prisma.order.findUnique({ where: { id: orderId } }),
      prisma.payment.findUnique({ where: { orderId } }),
      prisma.ticket.findMany({ where: { orderId } }),
      prisma.ticketType.findUnique({ where: { id: ticketTypeId } }),
    ]);
    assert.equal(commandePayee?.status, "PAID");
    assert.equal(paiementConfirme?.status, "SUCCEEDED");
    assert.equal(billets.length, 2);
    assert.equal(tarif?.sold, 2);

    // Le parcours client doit pouvoir récupérer les vrais billets émis par le webhook,
    // avec le jeton privé créé au checkout, et non un billet construit côté navigateur.
    const consultationPrivee = await originalFetch(
      `${origine}/api/v1/commandes/${encodeURIComponent(commande.reference)}/billets?token=${encodeURIComponent(commandeCreee.accessToken)}`,
    );
    assert.equal(consultationPrivee.status, 200, await consultationPrivee.clone().text());
    const billetsPrives = (await consultationPrivee.json()).donnees;
    assert.equal(billetsPrives.status, "PAID");
    assert.equal(billetsPrives.tickets.length, 2);
    assert.ok(billetsPrives.tickets.every((billet) => typeof billet.code === "string" && billet.code.length > 20));

    const accesPriveInvalide = await originalFetch(
      `${origine}/api/v1/commandes/${encodeURIComponent(commande.reference)}/billets?token=jeton-invalide`,
    );
    assert.equal(accesPriveInvalide.status, 404);

    const replay = await envoyerWebhook();
    assert.equal(replay.status, 200, await replay.clone().text());
    assert.equal((await replay.json()).donnees.result, "duplicate");
    assert.equal(await prisma.ticket.count({ where: { orderId } }), 2);
    assert.equal((await prisma.ticketType.findUnique({ where: { id: ticketTypeId } }))?.sold, 2);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalAppUrl === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = originalAppUrl;
    if (orderId) {
      await prisma.auditLog.deleteMany({ where: { entityId: orderId } });
      await prisma.messageLog.deleteMany({ where: { relatedOrderId: orderId } });
      await prisma.platformLedgerEntry.deleteMany({ where: { orderId } });
      await prisma.ticket.deleteMany({ where: { orderId } });
      await prisma.payment.deleteMany({ where: { orderId } });
      await prisma.order.deleteMany({ where: { id: orderId } });
    }
    if (customerId) await prisma.customer.deleteMany({ where: { id: customerId } });
    if (ticketTypeId) await prisma.ticketType.deleteMany({ where: { id: ticketTypeId } });
    if (eventId) await prisma.event.deleteMany({ where: { id: eventId } });
    await prisma.user.deleteMany({ where: { id: organizer.id } });
  }
});
