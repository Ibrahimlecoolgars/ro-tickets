function json(body, status = 200) {
  return Response.json(body, { status });
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/**
 * Build the HTTP handler for recording a cash refund.
 * All persistence and authorization dependencies are injected so the exact
 * request handler can be exercised with native Request objects in Node tests.
 */
export function createCashRefundHandler({
  authorize,
  prisma,
  recordPlatformFeeReversal,
  now = () => new Date(),
  logger = console,
}) {
  return async function POST(request) {
    const access = await authorize(request);
    if ("response" in access) return access.response;

    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "Requête invalide." }, 400);
    }
    if (!isRecord(body)) return json({ error: "Requête invalide." }, 400);

    const orderId = typeof body.orderId === "string" ? body.orderId.trim() : "";
    const reason = typeof body.reason === "string" ? body.reason.trim() : "";
    if (!orderId || body.cashReturned !== true || reason.length < 5 || reason.length > 300) {
      return json({ error: "Confirme le retour du cash et indique un motif (5 à 300 caractères)." }, 400);
    }

    try {
      const refundedAt = now();
      const outcome = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id" = ${orderId} FOR UPDATE`;
        const order = await tx.order.findUnique({
          where: { id: orderId },
          include: {
            payment: true,
            tickets: { include: { ticketType: { include: { event: { select: { startsAt: true } } } } } },
          },
        });

        if (!order || !order.payment) return "not-found";
        if (order.payment.provider !== "CASH") return "provider-not-supported";
        if (order.status !== "PAID" || order.payment.status !== "SUCCEEDED") return "not-paid";
        if (
          !Array.isArray(order.tickets) ||
          order.tickets.length === 0 ||
          order.tickets.some((ticket) => ticket.status !== "VALID" || ticket.checkedInAt)
        ) return "ticket-used";
        if (order.tickets.some((ticket) => new Date(ticket.ticketType.event.startsAt).getTime() <= refundedAt.getTime())) {
          return "event-started";
        }

        const quantities = new Map();
        for (const ticket of order.tickets) {
          quantities.set(ticket.ticketTypeId, (quantities.get(ticket.ticketTypeId) ?? 0) + 1);
        }
        for (const [ticketTypeId, quantity] of quantities) {
          const stock = await tx.ticketType.updateMany({
            where: { id: ticketTypeId, sold: { gte: quantity } },
            data: { sold: { decrement: quantity } },
          });
          if (stock.count !== 1) throw new Error("STOCK_INCONSISTENT");
        }

        const ticketUpdate = await tx.ticket.updateMany({
          where: { orderId: order.id, status: "VALID" },
          data: { status: "REFUNDED" },
        });
        if (ticketUpdate.count !== order.tickets.length) throw new Error("TICKET_STATE_INCONSISTENT");

        await tx.payment.update({
          where: { id: order.payment.id },
          data: { status: "REFUNDED", verifiedAt: refundedAt },
        });
        await tx.order.update({ where: { id: order.id }, data: { status: "REFUNDED" } });
        await recordPlatformFeeReversal(tx, order.id);
        await tx.auditLog.create({
          data: {
            actorId: access.user.id,
            action: "CASH_REFUND_RECORDED",
            entityType: "Order",
            entityId: order.id,
            metadata: { reference: order.reference, amount: order.total, currency: order.currency, reason },
          },
        });
        return "refunded";
      }, { isolationLevel: "Serializable" });

      if (outcome === "not-found") return json({ error: "Commande introuvable." }, 404);
      if (outcome === "provider-not-supported") {
        return json({ error: "Cette action est réservée aux remboursements espèces." }, 409);
      }
      if (outcome === "not-paid") return json({ error: "La commande n’est pas payée." }, 409);
      if (outcome === "ticket-used") {
        return json({ error: "Remboursement refusé : un billet a déjà été contrôlé ou l’événement a commencé." }, 409);
      }
      if (outcome === "event-started") {
        return json({ error: "Remboursement espèces via RO TICKETS désactivé après le début de l’événement." }, 409);
      }
      return json({ ok: true, message: "Retour espèces enregistré; billets invalidés et stock remis à jour." });
    } catch (error) {
      logger?.error?.("Erreur de remboursement espèces :", error);
      return json({ error: "Remboursement non enregistré. Vérifie le retour du cash et l’état de la commande." }, 500);
    }
  };
}
