import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createTicketCode, hashTicketCode } from "@/lib/ticket-code";
import { waveAdapter } from "@/src/lib/payments/wave";
import { recordPlatformFeeForPaidOrder } from "@/src/lib/finance/platform-fees";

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
      if (payment.providerReference && payment.providerReference !== event.providerReference) return "mismatch" as const;
      if (payment.status !== "PENDING" || targetOrder.status !== "PENDING") return "duplicate" as const;

      if (event.status === "FAILED") {
        await tx.payment.update({ where: { id: payment.id }, data: { status: "FAILED", providerReference: event.providerReference } });
        await tx.order.update({ where: { id: targetOrder.id }, data: { status: "FAILED" } });
        return "failed" as const;
      }
      if (event.amount !== targetOrder.total || event.currency !== targetOrder.currency) return "mismatch" as const;
      if (!targetOrder.expiresAt || targetOrder.expiresAt <= new Date()) {
        await tx.payment.update({ where: { id: payment.id }, data: { status: "EXPIRED", providerReference: event.providerReference } });
        await tx.order.update({ where: { id: targetOrder.id }, data: { status: "FAILED" } });
        return "expired" as const;
      }

      const now = new Date();
      for (const item of [...targetOrder.items].sort((a, b) => a.ticketTypeId.localeCompare(b.ticketTypeId))) {
        const rows = await tx.$queryRaw<Array<{ id: string; sold: number }>>`
          SELECT "id", "sold" FROM "TicketType" WHERE "id" = ${item.ticketTypeId} FOR UPDATE
        `;
        const ticketType = rows[0];
        if (!ticketType) throw new Error("Réservation de tarif introuvable.");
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
