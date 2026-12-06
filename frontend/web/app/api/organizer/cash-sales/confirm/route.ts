import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { authorizeApiRole } from "@/lib/auth-guard";
import { prisma } from "@/lib/prisma";
import { createTicketCode, hashTicketCode } from "@/lib/ticket-code";
import { recordPlatformFeeForPaidOrder } from "@/src/lib/finance/platform-fees";
import { recordAmbassadorCommissionForPaidOrder } from "@/src/lib/ambassadors/commission.mjs";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const access = await authorizeApiRole(["ORGANIZER", "ADMIN"], request);
  if ("response" in access) return access.response;
  const secret = process.env.TICKET_SIGNING_SECRET;
  if (!secret || secret.length < 32) return NextResponse.json({ error: "Configuration de billets indisponible." }, { status: 503 });

  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Requête invalide." }, { status: 400 }); }
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  const input = body as Record<string, unknown>;
  if (typeof input.orderId !== "string" || !input.orderId || input.cashReceived !== true) {
    return NextResponse.json({ error: "Confirme l’encaissement et sélectionne une commande." }, { status: 400 });
  }

  try {
    const outcome = await prisma.$transaction(async (tx) => {
      // Acquire the row lock before reading mutable order/payment state. This
      // prevents concurrent confirmations/cancellations from acting on a stale
      // snapshot fetched before the lock was granted.
      const lockedOrder = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "Order" WHERE "id" = ${input.orderId as string} FOR UPDATE
      `;
      if (!lockedOrder.length) return { kind: "not-found" as const };

      const order = await tx.order.findUnique({
        where: { id: input.orderId as string },
        include: { payment: true, items: { include: { ticketType: { include: { event: { select: { id: true, title: true, organizerId: true } } } } } } },
      });
      if (!order || !order.payment || order.payment.provider !== "CASH" || order.items.length === 0) return { kind: "not-found" as const };
      if (access.user.role !== "ADMIN" && order.items.some((item) => item.ticketType.event.organizerId !== access.user.id)) {
        return { kind: "not-found" as const };
      }
      if (order.status === "PAID" && order.payment.status === "SUCCEEDED") return { kind: "already-paid" as const, reference: order.reference };
      if (order.status !== "PENDING" || order.payment.status !== "PENDING") return { kind: "not-pending" as const };

      const now = new Date();
      if (!order.expiresAt || order.expiresAt <= now) {
        await tx.order.update({ where: { id: order.id }, data: { status: "FAILED" } });
        await tx.payment.update({ where: { id: order.payment.id }, data: { status: "EXPIRED" } });
        return { kind: "expired" as const };
      }

      for (const item of [...order.items].sort((a, b) => a.ticketTypeId.localeCompare(b.ticketTypeId))) {
        const rows = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id" FROM "TicketType" WHERE "id" = ${item.ticketTypeId} FOR UPDATE
        `;
        if (!rows.length) throw new Error("Tarif supprimé pendant la réservation.");
        const tickets = Array.from({ length: item.quantity }, () => {
          const id = randomUUID();
          return { id, orderId: order.id, ticketTypeId: item.ticketTypeId, codeHash: hashTicketCode(createTicketCode(id, secret)) };
        });
        await tx.ticketType.update({ where: { id: item.ticketTypeId }, data: { sold: { increment: item.quantity } } });
        await tx.ticket.createMany({ data: tickets });
      }
      await tx.payment.update({ where: { id: order.payment.id }, data: { status: "SUCCEEDED", verifiedAt: now } });
      await tx.order.update({ where: { id: order.id }, data: { status: "PAID" } });
      await recordPlatformFeeForPaidOrder(tx, order.id);
      await recordAmbassadorCommissionForPaidOrder(tx, order.id);
      await tx.auditLog.create({
        data: { actorId: access.user.id, action: "CASH_PAYMENT_CONFIRMED", entityType: "Order", entityId: order.id, metadata: { reference: order.reference, total: order.total, currency: order.currency } },
      });
      return { kind: "paid" as const, reference: order.reference };
    }, { isolationLevel: "Serializable" });

    if (outcome.kind === "not-found") return NextResponse.json({ error: "Commande introuvable." }, { status: 404 });
    if (outcome.kind === "not-pending") return NextResponse.json({ error: "Cette commande n’est plus en attente." }, { status: 409 });
    if (outcome.kind === "expired") return NextResponse.json({ error: "La réservation a expiré; aucun billet n’a été émis." }, { status: 410 });
    return NextResponse.json({ ok: true, alreadyPaid: outcome.kind === "already-paid", reference: outcome.reference });
  } catch (error) {
    console.error("Erreur de confirmation espèces :", error);
    return NextResponse.json({ error: "Confirmation impossible. Aucun billet n’a été émis." }, { status: 500 });
  }
}
