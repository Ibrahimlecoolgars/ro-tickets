import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createTicketCode, hashTicketCode } from "@/lib/ticket-code";
import { waveAdapter } from "@/src/lib/payments/wave";
import { recordPlatformFeeForPaidOrder } from "@/src/lib/finance/platform-fees";
import { recordAmbassadorCommissionForPaidOrder } from "@/src/lib/ambassadors/commission.mjs";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const rawBody = await request.text();
  let event: Awaited<ReturnType<typeof waveAdapter.verifyWebhook>>;
  try {
    event = await waveAdapter.verifyWebhook(rawBody, request.headers.get("wave-signature"));
  } catch {
    return NextResponse.json({ error: "Signature ou événement Wave invalide." }, { status: 401 });
  }

  const secret = process.env.TICKET_SIGNING_SECRET;
  if (!secret || secret.length < 32) {
    console.error("TICKET_SIGNING_SECRET manquant pour l’émission des billets.");
    return NextResponse.json({ error: "Service temporairement indisponible." }, { status: 503 });
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findUnique({
        where: { providerReference: event.providerReference },
        include: { order: { include: { items: true } } },
      });
      const targetOrder = payment?.order;
      if (!payment || !targetOrder || payment.provider !== "WAVE") return "unknown" as const;
      if (event.clientReference && targetOrder.reference !== event.clientReference) return "mismatch" as const;
      if (payment.providerReference !== event.providerReference) return "mismatch" as const;
      if (payment.status !== "PENDING") return "duplicate" as const;

      if (event.status === "FAILED") {
        await tx.payment.update({
          where: { id: payment.id },
          data: { status: "FAILED", rawEvent: JSON.parse(rawBody) },
        });
        if (targetOrder.status === "PENDING") {
          await tx.order.update({ where: { id: targetOrder.id }, data: { status: "FAILED" } });
        }
        return "failed" as const;
      }
      if (event.amount !== targetOrder.total || event.currency !== targetOrder.currency) return "mismatch" as const;

      const now = new Date();
      const reservationExpired = !targetOrder.expiresAt || targetOrder.expiresAt <= now;
      if (reservationExpired || targetOrder.status !== "PENDING") {
        const reason = reservationExpired ? "ORDER_RESERVATION_EXPIRED" : "ORDER_NOT_PENDING";
        await tx.payment.update({
          where: { id: payment.id },
          data: { status: "SUCCEEDED", verifiedAt: now, rawEvent: JSON.parse(rawBody) },
        });
        if (targetOrder.status === "PENDING") {
          await tx.order.update({ where: { id: targetOrder.id }, data: { status: "FAILED" } });
        }
        await tx.paymentReconciliationCase.create({
          data: {
            paymentId: payment.id,
            orderId: targetOrder.id,
            providerReference: event.providerReference,
            reason,
            amount: event.amount,
            currency: event.currency,
            details: {
              orderReference: targetOrder.reference,
              reservationExpiresAt: targetOrder.expiresAt?.toISOString() ?? null,
              orderStatusAtCapture: targetOrder.status,
            },
          },
        });
        await tx.auditLog.create({
          data: {
            action: "WAVE_LATE_PAYMENT_CAPTURED",
            entityType: "Payment",
            entityId: payment.id,
            metadata: {
              orderId: targetOrder.id,
              orderReference: targetOrder.reference,
              providerReference: event.providerReference,
              reason,
              amount: event.amount,
              currency: event.currency,
              ticketIssuance: "BLOCKED_PENDING_RECONCILIATION",
            },
          },
        });
        return "reconciliation_required" as const;
      }

      const orderedItems = [...targetOrder.items].sort((a, b) => a.ticketTypeId.localeCompare(b.ticketTypeId));
      const lockedTypes = new Map<string, { id: string; sold: number; quantity: number }>();
      const requiredQuantities = new Map<string, number>();
      for (const item of orderedItems) {
        requiredQuantities.set(item.ticketTypeId, (requiredQuantities.get(item.ticketTypeId) ?? 0) + item.quantity);
      }
      for (const [ticketTypeId, requestedQuantity] of requiredQuantities) {
        const rows = await tx.$queryRaw<Array<{ id: string; sold: number; quantity: number }>>`
          SELECT "id", "sold", "quantity" FROM "TicketType" WHERE "id" = ${ticketTypeId} FOR UPDATE
        `;
        const ticketType = rows[0];
        if (!ticketType || ticketType.sold + requestedQuantity > ticketType.quantity) {
          await tx.payment.update({
            where: { id: payment.id },
            data: { status: "SUCCEEDED", verifiedAt: now, rawEvent: JSON.parse(rawBody) },
          });
          await tx.order.update({ where: { id: targetOrder.id }, data: { status: "FAILED" } });
          await tx.paymentReconciliationCase.create({
            data: {
              paymentId: payment.id,
              orderId: targetOrder.id,
              providerReference: event.providerReference,
              reason: "INVENTORY_UNAVAILABLE",
              amount: event.amount,
              currency: event.currency,
              details: {
                ticketTypeId,
                requestedQuantity,
                sold: ticketType?.sold ?? null,
                capacity: ticketType?.quantity ?? null,
              },
            },
          });
          await tx.auditLog.create({
            data: {
              action: "WAVE_PAYMENT_CAPTURED_INVENTORY_CONFLICT",
              entityType: "Payment",
              entityId: payment.id,
              metadata: { orderId: targetOrder.id, ticketTypeId },
            },
          });
          return "reconciliation_required" as const;
        }
        lockedTypes.set(ticketTypeId, ticketType);
      }

      // All inventory rows are locked and validated before changing stock or issuing
      // any ticket, so a conflict cannot leave a partially fulfilled order.
      for (const item of orderedItems) {
        const ticketType = lockedTypes.get(item.ticketTypeId)!;
        await tx.ticketType.update({ where: { id: ticketType.id }, data: { sold: { increment: item.quantity } } });
        const tickets = Array.from({ length: item.quantity }, () => {
          const id = randomUUID();
          return { id, orderId: targetOrder.id, ticketTypeId: item.ticketTypeId, codeHash: hashTicketCode(createTicketCode(id, secret)) };
        });
        await tx.ticket.createMany({ data: tickets });
      }
      await tx.payment.update({
        where: { id: payment.id },
        data: { status: "SUCCEEDED", providerReference: event.providerReference, verifiedAt: now, rawEvent: JSON.parse(rawBody) },
      });
      await tx.order.update({ where: { id: targetOrder.id }, data: { status: "PAID" } });
      const platformFee = await recordPlatformFeeForPaidOrder(tx, targetOrder.id);
      await recordAmbassadorCommissionForPaidOrder(tx, targetOrder.id);
      await tx.auditLog.create({
        data: {
          action: "WAVE_PAYMENT_CONFIRMED",
          entityType: "Order",
          entityId: targetOrder.id,
          metadata: {
            reference: targetOrder.reference,
            providerReference: event.providerReference,
            organizerFeeAmount: platformFee.amount,
            organizerFeeCurrency: platformFee.currency,
            organizerFeePerTicket: platformFee.feePerTicket,
            organizerFeeTicketCount: platformFee.ticketCount,
          },
        },
      });
      return "paid" as const;
    }, { isolationLevel: "Serializable" });

    if (result === "unknown" || result === "mismatch") {
      console.error("Webhook Wave non associé ou montant/devise non conforme.");
      return NextResponse.json({ error: "Paiement non associé." }, { status: 400 });
    }
    return NextResponse.json({ received: true, result });
  } catch (error) {
    console.error("Erreur de traitement du webhook Wave :", error);
    return NextResponse.json({ error: "Traitement temporairement indisponible." }, { status: 500 });
  }
}
