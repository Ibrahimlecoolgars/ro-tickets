import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { application } from "../dist/application.js";
import { authentification } from "../dist/configuration/authentification.js";
import { prisma } from "../dist/configuration/base-donnees.js";

let serveur;
let origine;

before(async () => {
  process.env.TICKET_SIGNING_SECRET = "ro-tickets-cash-e2e-signing-secret-long-enough";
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

test("confirme une commande espèces, émet les billets une seule fois et débite la réserve de façon idempotente", async () => {
  const suffix = randomUUID();
  const inscription = await authentification.handler(new Request("http://localhost:3000/api/auth/sign-up/email", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      name: "Organisateur cash E2E",
      email: `ro-cash-e2e-${suffix}@example.test`,
      password: "MotDePasseTest-2026-Securise",
    }),
  }));
  assert.equal(inscription.status, 200, await inscription.clone().text());
  const utilisateurId = (await inscription.json()).user?.id;
  assert.ok(utilisateurId);
  const cookie = (inscription.headers.getSetCookie?.() ?? [inscription.headers.get("set-cookie") ?? ""])
    .map((value) => value.split(";")[0]).filter(Boolean).join("; ");
  assert.ok(cookie);

  let evenementId;
  let ticketTypeId;
  let commandeId;
  let walletId;
  try {
    const evenement = await prisma.event.create({
      data: {
        organizerId: utilisateurId,
        title: "Concert cash E2E",
        slug: `cash-e2e-${suffix}`,
        description: "Fixture d'intégration.",
        venue: "Dakar",
        city: "Dakar",
        countryCode: "SN",
        currency: "XOF",
        startsAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        status: "PUBLISHED",
      },
      select: { id: true },
    });
    evenementId = evenement.id;

    const ticketType = await prisma.ticketType.create({
      data: { eventId: evenementId, name: "Entrée concert", price: 5000, quantity: 20 },
      select: { id: true },
    });
    ticketTypeId = ticketType.id;

    const wallet = await prisma.organizerWallet.create({
      data: { organizerId: utilisateurId, currency: "XOF", balance: 1000000 },
      select: { id: true },
    });
    walletId = wallet.id;

    const commande = await prisma.order.create({
      data: {
        reference: `RT-CASH-${suffix}`,
        status: "PENDING",
        currency: "XOF",
        subtotal: 10000,
        serviceFee: 0,
        total: 10000,
        expiresAt: new Date(Date.now() + 30 * 60 * 1000),
        payment: { create: { provider: "CASH", amount: 10000, currency: "XOF", status: "PENDING" } },
        items: { create: [{ ticketTypeId, quantity: 2, unitPrice: 5000 }] },
      },
      select: { id: true },
    });
    commandeId = commande.id;

    const confirmer = () => fetch(`${origine}/api/v1/organisateur/commandes-especes/${commandeId}/confirmer`, {
      method: "POST",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ cashReceived: true }),
    });

    const premiere = await confirmer();
    assert.equal(premiere.status, 200, await premiere.clone().text());
    const resultat = await premiere.json();
    assert.equal(resultat.donnees.ticketCount, 2);

    const [commandePayee, paiement, billets, typeMisAJour, walletMisAJour] = await Promise.all([
      prisma.order.findUnique({ where: { id: commandeId } }),
      prisma.payment.findUnique({ where: { orderId: commandeId } }),
      prisma.ticket.findMany({ where: { orderId: commandeId } }),
      prisma.ticketType.findUnique({ where: { id: ticketTypeId } }),
      prisma.organizerWallet.findUnique({ where: { id: walletId } }),
    ]);
    assert.equal(commandePayee?.status, "PAID");
    assert.equal(paiement?.status, "SUCCEEDED");
    assert.equal(billets.length, 2);
    assert.equal(typeMisAJour?.sold, 2);
    assert.ok(walletMisAJour);

    // L'encaissement doit produire exactement une écriture de commission plateforme.
    const ecrituresCommission = await prisma.platformLedgerEntry.findMany({
      where: { orderId: commandeId, type: "CHARGE" },
      select: { idempotencyKey: true },
    });
    assert.equal(ecrituresCommission.length, 1);
    assert.equal(ecrituresCommission[0].idempotencyKey, "platform-fee:charge:" + commandeId);

    const replay = await confirmer();
    assert.equal(replay.status, 200, await replay.clone().text());
    assert.equal((await replay.json()).donnees.alreadyPaid, true);
    assert.equal(await prisma.ticket.count({ where: { orderId: commandeId } }), 2);
    assert.equal((await prisma.ticketType.findUnique({ where: { id: ticketTypeId } }))?.sold, 2);
    assert.equal(
      await prisma.platformLedgerEntry.count({ where: { orderId: commandeId, type: "CHARGE" } }),
      1,
      "Le rejeu de l'encaissement ne doit pas dupliquer la commission plateforme",
    );
  } finally {
    if (commandeId) {
      await prisma.auditLog.deleteMany({ where: { entityId: commandeId } });
      await prisma.platformLedgerEntry.deleteMany({ where: { orderId: commandeId } });
      await prisma.organizerWalletEntry.deleteMany({ where: { orderId: commandeId } });
      await prisma.ticket.deleteMany({ where: { orderId: commandeId } });
      await prisma.payment.deleteMany({ where: { orderId: commandeId } });
      await prisma.order.deleteMany({ where: { id: commandeId } });
    }
    if (ticketTypeId) await prisma.ticketType.deleteMany({ where: { id: ticketTypeId } });
    if (evenementId) await prisma.event.deleteMany({ where: { id: evenementId } });
    if (walletId) await prisma.organizerWallet.deleteMany({ where: { id: walletId } });
    await prisma.auditLog.deleteMany({ where: { actorId: utilisateurId } });
    await prisma.user.deleteMany({ where: { id: utilisateurId } });
  }
});
