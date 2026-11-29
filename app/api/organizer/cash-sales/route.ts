import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { authorizeApiRole } from "@/lib/auth-guard";
import { prisma } from "@/lib/prisma";
import { createTicketCode, hashTicketCode } from "@/lib/ticket-code";
import { recordPlatformFeeForPaidOrder } from "@/src/lib/finance/platform-fees";
import { recordAmbassadorCommissionForPaidOrder } from "@/src/lib/ambassadors/commission.mjs";
import { parseCashSaleInput } from "@/src/lib/cash-sale-input.mjs";
import { calculateTicketInventory } from "@/src/lib/tickets/inventory.mjs";

export const runtime = "nodejs";

type LockedTicketType = {
  id: string;
  name: string;
  price: number;
  quantity: number;
  sold: number;
  salesStart: Date | null;
  salesEnd: Date | null;
};

export async function POST(request: Request) {
  const access = await authorizeApiRole(["ORGANIZER", "ADMIN"], request);
  if ("response" in access) return access.response;

  const secret = process.env.TICKET_SIGNING_SECRET;
  if (!secret || secret.length < 32) {
    return NextResponse.json(
      { error: "Configuration de signature des billets indisponible." },
      { status: 503 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }

  const parsed = parseCashSaleInput(body);
  if (!parsed.ok) {
    const message = parsed.error === "CUSTOMER_INVALID"
      ? "Vérifie le nom, le téléphone E.164 et l’adresse e-mail."
      : parsed.error === "ITEM_INVALID"
        ? "Vérifie les tarifs et les quantités."
        : parsed.error === "AMBASSADOR_INVALID"
          ? "Le code ambassadeur est invalide."
          : "Informations de vente incomplètes.";
    return NextResponse.json({ error: message }, { status: 400 });
  }

  const { eventId, customer, items: lines, reference, ambassadorCode } = parsed.value;
  const { phoneE164, fullName, email } = customer;

  const existingOrder = await prisma.order.findUnique({
    where: { reference },
    select: { userId: true, total: true, currency: true },
  });
  if (existingOrder) {
    if (existingOrder.userId !== access.user.id && access.user.role !== "ADMIN") {
      return NextResponse.json({ error: "Accès refusé." }, { status: 403 });
    }
    return NextResponse.json({
      ok: true,
      reference,
      total: existingOrder.total,
      currency: existingOrder.currency,
      statusUrl: `/checkout/status?reference=${encodeURIComponent(reference)}`,
      alreadyRecorded: true,
    });
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      const event = await tx.event.findFirst({
        where: {
          id: eventId,
          status: "PUBLISHED",
          ...(access.user.role === "ADMIN" ? {} : { organizerId: access.user.id }),
        },
        select: { id: true, currency: true, countryCode: true },
      });
      if (!event) throw new Error("EVENT_UNAVAILABLE");
      const ambassador = ambassadorCode
        ? await tx.eventAmbassador.findFirst({
            where: { eventId, referralCode: ambassadorCode, status: "ACTIVE" },
            select: { id: true },
          })
        : null;
      if (ambassadorCode && !ambassador) throw new Error("AMBASSADOR_INVALID");

      const locked: LockedTicketType[] = [];
      const now = new Date();
      for (const line of [...lines].sort((a, b) => a.ticketTypeId.localeCompare(b.ticketTypeId))) {
        const rows = await tx.$queryRaw<LockedTicketType[]>`
          SELECT "id", "name", "price", "quantity", "sold", "salesStart", "salesEnd"
          FROM "TicketType"
          WHERE "id" = ${line.ticketTypeId} AND "eventId" = ${event.id}
          FOR UPDATE
        `;
        const ticketType = rows[0];
        if (!ticketType) throw new Error("TICKET_TYPE_UNAVAILABLE");
        const reserved = await tx.orderItem.aggregate({
          where: { ticketTypeId: ticketType.id, order: { status: "PENDING", expiresAt: { gt: new Date() } } },
          _sum: { quantity: true },
        });
        const inventory = calculateTicketInventory({
          quantity: ticketType.quantity,
          sold: ticketType.sold,
          reserved: reserved._sum.quantity ?? 0,
          salesStart: ticketType.salesStart,
          salesEnd: ticketType.salesEnd,
          now,
        });
        if (inventory.remaining < line.quantity || !inventory.withinSalesWindow) {
          throw new Error("TICKETS_UNAVAILABLE");
        }
        locked.push(ticketType);
      }

      const lineWithPrice = lines.map((line) => {
        const type = locked.find((item) => item.id === line.ticketTypeId)!;
        return { ...line, name: type.name, price: type.price };
      });
      const subtotal = lineWithPrice.reduce((sum, line) => sum + line.price * line.quantity, 0);
      if (!Number.isSafeInteger(subtotal)) throw new Error("TOTAL_INVALID");

      const customerRecord = await tx.customer.upsert({
        where: { phoneE164 },
        create: { phoneE164, fullName: fullName || null, email: email || null, countryCode: event.countryCode, source: "CASH_SALE" },
        update: {
          ...(fullName ? { fullName } : {}),
          ...(email ? { email } : {}),
        },
        select: { id: true },
      });
      const orderId = randomUUID();
      const order = await tx.order.create({
        data: {
          id: orderId,
          userId: access.user.id,
          customerId: customerRecord.id,
          reference,
          ambassadorId: ambassador?.id ?? null,
          status: "PAID",
          currency: event.currency,
          subtotal,
          serviceFee: 0,
          total: subtotal,
          payment: {
            create: {
              provider: "CASH",
              amount: subtotal,
              currency: event.currency,
              status: "SUCCEEDED",
              verifiedAt: now,
            },
          },
          items: {
            create: lineWithPrice.map((line) => ({
              ticketTypeId: line.ticketTypeId,
              quantity: line.quantity,
              unitPrice: line.price,
            })),
          },
        },
        select: { id: true },
      });

      const tickets: Array<{ id: string; orderId: string; ticketTypeId: string; codeHash: string }> = [];
      for (const line of lines) {
        const type = locked.find((item) => item.id === line.ticketTypeId)!;
        await tx.ticketType.update({ where: { id: type.id }, data: { sold: { increment: line.quantity } } });
        for (let index = 0; index < line.quantity; index += 1) {
          const id = randomUUID();
          tickets.push({ id, orderId: order.id, ticketTypeId: type.id, codeHash: hashTicketCode(createTicketCode(id, secret)) });
        }
      }
      await tx.ticket.createMany({ data: tickets });
      await recordPlatformFeeForPaidOrder(tx, order.id);
      await recordAmbassadorCommissionForPaidOrder(tx, order.id);
      await tx.auditLog.create({
        data: {
          actorId: access.user.id,
          action: "CASH_SALE_RECORDED",
          entityType: "Order",
          entityId: order.id,
          metadata: { reference, eventId: event.id, total: subtotal, currency: event.currency, ticketCount: tickets.length, ambassadorId: ambassador?.id ?? null },
        },
      });

      return {
        reference,
        total: subtotal,
        currency: event.currency,
        ticketCount: tickets.length,
        statusUrl: `/checkout/status?reference=${encodeURIComponent(reference)}`,
      };
    }, { isolationLevel: "Serializable" });

    return NextResponse.json({ ok: true, ...result }, { status: 201 });
  } catch (error) {
    // A concurrent retry can win the unique Order.reference constraint after
    // both requests pass the initial lookup. Recover the committed order rather
    // than returning a false failure for a sale that was already recorded.
    const prismaCode =
      error && typeof error === "object" && "code" in error
        ? (error as { code?: unknown }).code
        : undefined;
    if (prismaCode === "P2002") {
      const concurrentOrder = await prisma.order.findUnique({
        where: { reference },
        select: { userId: true, total: true, currency: true },
      });
      if (concurrentOrder) {
        if (concurrentOrder.userId !== access.user.id && access.user.role !== "ADMIN") {
          return NextResponse.json({ error: "Accès refusé." }, { status: 403 });
        }
        return NextResponse.json({
          ok: true,
          reference,
          total: concurrentOrder.total,
          currency: concurrentOrder.currency,
          statusUrl: `/checkout/status?reference=${encodeURIComponent(reference)}`,
          alreadyRecorded: true,
        });
      }
    }

    const code = error instanceof Error ? error.message : "";
    if (code === "AMBASSADOR_INVALID") {
      return NextResponse.json({ error: "Ce code ambassadeur n’est pas actif pour cet événement." }, { status: 409 });
    }
    if (["EVENT_UNAVAILABLE", "TICKET_TYPE_UNAVAILABLE", "TICKETS_UNAVAILABLE"].includes(code)) {
      return NextResponse.json({ error: "Événement ou billets indisponibles aux quantités demandées." }, { status: 409 });
    }
    console.error("Erreur vente espèces :", error);
    return NextResponse.json({ error: "Vente non enregistrée. Réessaie avec la même référence de requête." }, { status: 500 });
  }
}
