import assert from "node:assert/strict";
import test from "node:test";
import { PrismaClient } from "@prisma/client";

const databaseUrl = process.env.DATABASE_URL;
const integration = databaseUrl ? test : test.skip;

integration("PostgreSQL persists idempotent platform charges/reversals and admin permission revocation", async () => {
  const prisma = new PrismaClient();
  const suffix = `integration-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  let userId;
  let eventId;
  let orderId;
  let permissionId;

  try {
    const user = await prisma.user.create({
      data: {
        email: `${suffix}@example.test`,
        fullName: "RO TICKETS Integration Organizer",
        role: "ADMIN",
        isSuperAdmin: false,
      },
    });
    userId = user.id;

    const event = await prisma.event.create({
      data: {
        organizerId: user.id,
        title: "Integration event",
        slug: suffix,
        description: "Automated integration fixture",
        venue: "Test venue",
        city: "Dakar",
        countryCode: "SN",
        currency: "XOF",
        startsAt: new Date(Date.now() + 86_400_000),
      },
    });
    eventId = event.id;

    const ticketType = await prisma.ticketType.create({
      data: {
        eventId: event.id,
        name: "Standard",
        price: 5000,
        quantity: 10,
      },
    });

    const order = await prisma.order.create({
      data: {
        reference: suffix,
        status: "PAID",
        currency: "XOF",
        subtotal: 10000,
        serviceFee: 0,
        total: 10000,
        items: { create: [{ ticketTypeId: ticketType.id, quantity: 2, unitPrice: 5000 }] },
      },
    });
    orderId = order.id;

    await prisma.platformFeeSetting.create({
      data: { currency: "XOF", amountPerTicket: 150, active: true },
    }).catch(async (error) => {
      if (error?.code !== "P2002") throw error;
      await prisma.platformFeeSetting.update({
        where: { currency: "XOF" },
        data: { amountPerTicket: 150, active: true },
      });
    });

    const chargeKey = `platform-fee:charge:${order.id}`;
    await prisma.$transaction(async (tx) => {
      await tx.platformLedgerEntry.createMany({
        data: [{
          type: "CHARGE",
          orderId: order.id,
          eventId: event.id,
          organizerId: user.id,
          ticketCount: 2,
          feePerTicket: 150,
          amount: 300,
          currency: "XOF",
          idempotencyKey: chargeKey,
        }],
        skipDuplicates: true,
      });
      await tx.platformLedgerEntry.createMany({
        data: [{
          type: "CHARGE",
          orderId: order.id,
          eventId: event.id,
          organizerId: user.id,
          ticketCount: 2,
          feePerTicket: 150,
          amount: 300,
          currency: "XOF",
          idempotencyKey: chargeKey,
        }],
        skipDuplicates: true,
      });
    });

    const charges = await prisma.platformLedgerEntry.findMany({
      where: { orderId: order.id, type: "CHARGE" },
    });
    assert.equal(charges.length, 1, "a repeated charge must remain idempotent");
    assert.equal(charges[0].amount, 300);

    const reversalKey = `platform-fee:reversal:${order.id}`;
    await prisma.$transaction(async (tx) => {
      const charge = await tx.platformLedgerEntry.findUniqueOrThrow({ where: { idempotencyKey: chargeKey } });
      await tx.platformLedgerEntry.createMany({
        data: [{
          type: "REVERSAL",
          orderId: charge.orderId,
          eventId: charge.eventId,
          organizerId: charge.organizerId,
          ticketCount: charge.ticketCount,
          feePerTicket: charge.feePerTicket,
          amount: charge.amount,
          currency: charge.currency,
          idempotencyKey: reversalKey,
        }],
        skipDuplicates: true,
      });
      await tx.platformLedgerEntry.createMany({
        data: [{
          type: "REVERSAL",
          orderId: charge.orderId,
          eventId: charge.eventId,
          organizerId: charge.organizerId,
          ticketCount: charge.ticketCount,
          feePerTicket: charge.feePerTicket,
          amount: charge.amount,
          currency: charge.currency,
          idempotencyKey: reversalKey,
        }],
        skipDuplicates: true,
      });
    });

    const entries = await prisma.platformLedgerEntry.findMany({
      where: { orderId: order.id },
      orderBy: { type: "asc" },
    });
    assert.equal(entries.length, 2, "one charge and one reversal should exist");
    const reversal = entries.find((entry) => entry.type === "REVERSAL");
    assert.ok(reversal);
    assert.equal(reversal.amount, charges[0].amount);
    assert.equal(reversal.currency, charges[0].currency);
    assert.equal(reversal.ticketCount, charges[0].ticketCount);

    const grant = await prisma.adminPermission.create({
      data: { userId: user.id, permission: "REFUNDS_MANAGE" },
    });
    permissionId = grant.id;
    let persistedGrant = await prisma.adminPermission.findUniqueOrThrow({
      where: { userId_permission: { userId: user.id, permission: "REFUNDS_MANAGE" } },
    });
    assert.equal(persistedGrant.revokedAt, null, "a new grant must be active");

    await prisma.adminPermission.update({
      where: { id: grant.id },
      data: { revokedAt: new Date() },
    });
    persistedGrant = await prisma.adminPermission.findUniqueOrThrow({
      where: { userId_permission: { userId: user.id, permission: "REFUNDS_MANAGE" } },
    });
    assert.ok(persistedGrant.revokedAt, "revocation must persist and be distinguishable from an active grant");
  } finally {
    if (orderId) await prisma.platformLedgerEntry.deleteMany({ where: { orderId } });
    if (permissionId) await prisma.adminPermission.delete({ where: { id: permissionId } }).catch(() => undefined);
    if (orderId) await prisma.orderItem.deleteMany({ where: { orderId } });
    if (orderId) await prisma.order.delete({ where: { id: orderId } });
    if (eventId) await prisma.ticketType.deleteMany({ where: { eventId } });
    if (eventId) await prisma.event.delete({ where: { id: eventId } });
    if (userId) await prisma.user.delete({ where: { id: userId } });
    await prisma.$disconnect();
  }
});
