import { NextResponse } from "next/server";
import { authorizeAdminPermission } from "@/lib/admin-permissions";
import { prisma } from "@/lib/prisma";
import { recordPlatformFeeReversalForRefundedOrder } from "@/src/lib/finance/platform-fees";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const access = await authorizeAdminPermission("REFUNDS_MANAGE", request);
  if ("response" in access) return access.response;
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Requête invalide." }, { status: 400 }); }
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  const input = body as Record<string, unknown>;
  const orderId = input.orderId;
  const reason = typeof input.reason === "string" ? input.reason.trim() : "";
  if (typeof orderId !== "string" || !orderId || input.cashReturned !== true || reason.length < 5 || reason.length > 300) {
    return NextResponse.json({ error: "Confirme le retour du cash et indique un motif (5 à 300 caractères)." }, { status: 400 });
  }

  try {
    const outcome = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id" = ${orderId} FOR UPDATE`;
      const order = await tx.order.findUnique({
        where: { id: orderId },
        include: { payment: true, tickets: { include: { ticketType: { include: { event: { select: { startsAt: true } } } } } } },
      });
      if (!order || !order.payment) return "not-found" as const;
      if (order.payment.provider !== "CASH") return "provider-not-supported" as const;
      if (order.status !== "PAID" || order.payment.status !== "SUCCEEDED") return "not-paid" as const;
      if (!order.tickets.length || order.tickets.some((ticket) => ticket.status !== "VALID" || ticket.checkedInAt)) return "ticket-used" as const;
      if (order.tickets.some((ticket) => ticket.ticketType.event.startsAt <= new Date())) return "event-started" as const;

      const quantities = new Map<string, number>();
      for (const ticket of order.tickets) quantities.set(ticket.ticketTypeId, (quantities.get(ticket.ticketTypeId) ?? 0) + 1);
      for (const [ticketTypeId, quantity] of quantities) {
        const stock = await tx.ticketType.updateMany({ where: { id: ticketTypeId, sold: { gte: quantity } }, data: { sold: { decrement: quantity } } });
        if (stock.count !== 1) throw new Error("STOCK_INCONSISTENT");
      }
      await tx.ticket.updateMany({ where: { orderId: order.id, status: "VALID" }, data: { status: "REFUNDED" } });
      await tx.payment.update({ where: { id: order.payment.id }, data: { status: "REFUNDED", verifiedAt: new Date() } });
      await tx.order.update({ where: { id: order.id }, data: { status: "REFUNDED" } });
      await recordPlatformFeeReversalForRefundedOrder(tx, order.id);
      await tx.auditLog.create({
        data: { actorId: access.user.id, action: "CASH_REFUND_RECORDED", entityType: "Order", entityId: order.id, metadata: { reference: order.reference, amount: order.total, currency: order.currency, reason } },
      });
      return "refunded" as const;
    }, { isolationLevel: "Serializable" });

    if (outcome === "not-found") return NextResponse.json({ error: "Commande introuvable." }, { status: 404 });
    if (outcome === "provider-not-supported") return NextResponse.json({ error: "Cette action est réservée aux remboursements espèces." }, { status: 409 });
    if (outcome === "not-paid") return NextResponse.json({ error: "La commande n’est pas payée." }, { status: 409 });
    if (outcome === "ticket-used") return NextResponse.json({ error: "Remboursement refusé : un billet a déjà été contrôlé ou l’événement a commencé." }, { status: 409 });
    if (outcome === "event-started") return NextResponse.json({ error: "Remboursement espèces via RO TICKETS désactivé après le début de l’événement." }, { status: 409 });
    return NextResponse.json({ ok: true, message: "Retour espèces enregistré; billets invalidés et stock remis à jour." });
  } catch (error) {
    console.error("Erreur de remboursement espèces :", error);
    return NextResponse.json({ error: "Remboursement non enregistré. Vérifie le retour du cash et l’état de la commande." }, { status: 500 });
  }
}
