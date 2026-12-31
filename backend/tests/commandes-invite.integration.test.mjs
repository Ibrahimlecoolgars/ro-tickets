import assert from "node:assert/strict";
import { createHash, createHmac, randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { application } from "../dist/application.js";
import { prisma } from "../dist/configuration/base-donnees.js";
import { hasherJetonAccesBillets } from "../dist/services/securite/jeton-acces-billets.js";

let serveur;
let origine;

before(async () => {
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

test("le checkout invité crée un jeton privé stable et reprend la même commande sans doublon", async () => {
  const suffix = randomUUID();
  const organizer = await prisma.user.create({
    data: {
      email: `guest-checkout-${suffix}@example.test`,
      fullName: "Organisateur checkout E2E",
      role: "ORGANIZER",
    },
    select: { id: true },
  });
  let eventId;
  let ticketTypeId;
  let orderId;
  let customerId;
  const requestId = randomUUID();
  const phoneE164 = `+22177${String(Date.now()).slice(-7)}`;
  const body = {
    requestId,
    eventId: "",
    method: "WAVE",
    customer: { phoneE164, fullName: "Acheteur E2E", email: "" },
    items: [],
  };

  try {
    const event = await prisma.event.create({
      data: {
        organizerId: organizer.id,
        title: "Concert checkout E2E",
        slug: `checkout-e2e-${suffix}`,
        description: "Fixture d'intégration checkout invité.",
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
    body.eventId = eventId;

    const ticketType = await prisma.ticketType.create({
      data: { eventId, name: "Entrée standard", price: 5000, quantity: 20 },
      select: { id: true },
    });
    ticketTypeId = ticketType.id;
    body.items = [{ ticketTypeId, quantity: 2 }];

    const create = () => fetch(`${origine}/api/v1/commandes`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });

    const first = await create();
    assert.equal(first.status, 201, await first.clone().text());
    const firstData = (await first.json()).donnees;
    assert.ok(firstData.accessToken);
    assert.equal(firstData.status, "PENDING");
    assert.equal(firstData.total, 10000);

    const order = await prisma.order.findUnique({
      where: { reference: firstData.reference },
      include: { payment: true },
    });
    assert.ok(order);
    orderId = order.id;
    customerId = order.customerId ?? undefined;
    assert.equal(order.ticketAccessTokenHash, hasherJetonAccesBillets(firstData.accessToken));
    assert.equal(order.payment?.provider, "WAVE");
    assert.equal(await prisma.ticket.count({ where: { orderId } }), 0);

    const retry = await create();
    assert.equal(retry.status, 200, await retry.clone().text());
    const retryData = (await retry.json()).donnees;
    assert.equal(retryData.reprise, true);
    assert.equal(retryData.reference, firstData.reference);
    assert.equal(retryData.accessToken, firstData.accessToken);
    assert.equal(await prisma.order.count({ where: { reference: firstData.reference } }), 1);

    const privateUrl = `${origine}/api/v1/commandes/${encodeURIComponent(firstData.reference)}/billets`;
    const pendingAccess = await fetch(`${privateUrl}?token=${encodeURIComponent(firstData.accessToken)}`);
    assert.equal(pendingAccess.status, 200);
    const pendingData = (await pendingAccess.json()).donnees;
    assert.equal(pendingData.status, "PENDING");
    assert.equal(pendingData.paymentStatus, "PENDING");
    assert.deepEqual(pendingData.tickets, []);

    const invalidToken = await fetch(`${privateUrl}?token=invalid-token`);
    assert.equal(invalidToken.status, 404);
    const unknownOrder = await fetch(`${origine}/api/v1/commandes/RT-${randomUUID()}/billets?token=${encodeURIComponent(firstData.accessToken)}`);
    assert.equal(unknownOrder.status, 404);

    const ticketSecret = process.env.TICKET_SIGNING_SECRET || "integration-ticket-signing-secret-32-bytes-min";
    process.env.TICKET_SIGNING_SECRET = ticketSecret;
    const ticketId = randomUUID();
    const ticketCode = createHmac("sha256", ticketSecret).update("ro-tickets:" + ticketId).digest("base64url");
    await prisma.ticket.create({
      data: {
        id: ticketId,
        orderId,
        ticketTypeId,
        codeHash: createHash("sha256").update(ticketCode, "utf8").digest("hex"),
      },
    });
    await prisma.payment.update({ where: { orderId }, data: { status: "SUCCEEDED", verifiedAt: new Date() } });
    await prisma.order.update({ where: { id: orderId }, data: { status: "PAID" } });

    const paidAccess = await fetch(`${privateUrl}?token=${encodeURIComponent(firstData.accessToken)}`);
    assert.equal(paidAccess.status, 200, await paidAccess.clone().text());
    const paidData = (await paidAccess.json()).donnees;
    assert.equal(paidData.status, "PAID");
    assert.equal(paidData.paymentStatus, "SUCCEEDED");
    assert.equal(paidData.tickets.length, 1);
    assert.equal(paidData.tickets[0].id, ticketId);
    assert.equal(paidData.tickets[0].code, ticketCode);
  } finally {
    if (orderId) {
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
