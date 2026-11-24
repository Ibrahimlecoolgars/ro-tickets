/**
 * Transactional platform-fee ledger operations.
 * The caller supplies the active Prisma transaction so the ledger write rolls
 * back together with the paid/refunded order transition.
 */
export async function recordPlatformFeeForPaidOrder(tx, orderId) {
  const order = await tx.order.findUnique({
    where: { id: orderId },
    include: {
      items: {
        include: {
          ticketType: {
            include: {
              event: { select: { id: true, organizerId: true, currency: true } },
            },
          },
        },
      },
    },
  });

  if (!order || order.items.length === 0) {
    throw new Error("Commande payée introuvable pour le calcul de commission.");
  }

  const event = order.items[0].ticketType.event;
  if (order.items.some((item) =>
    item.ticketType.event.id !== event.id ||
    item.ticketType.event.organizerId !== event.organizerId
  )) {
    throw new Error("Une commande ne peut pas couvrir plusieurs événements.");
  }

  const ticketCount = order.items.reduce((sum, item) => sum + item.quantity, 0);
  const setting = await tx.platformFeeSetting.findUnique({ where: { currency: order.currency } });
  const feePerTicket = setting?.active && setting.amountPerTicket >= 0 ? setting.amountPerTicket : 0;
  const amount = ticketCount * feePerTicket;

  if (!Number.isSafeInteger(ticketCount) || !Number.isSafeInteger(amount) || amount < 0) {
    throw new Error("Montant de commission invalide.");
  }

  await tx.platformLedgerEntry.createMany({
    data: [{
      type: "CHARGE",
      orderId: order.id,
      eventId: event.id,
      organizerId: event.organizerId,
      ticketCount,
      feePerTicket,
      amount,
      currency: order.currency,
      idempotencyKey: `platform-fee:charge:${order.id}`,
    }],
    skipDuplicates: true,
  });

  return { ticketCount, feePerTicket, amount, currency: order.currency };
}

export async function recordPlatformFeeReversalForRefundedOrder(tx, orderId) {
  const charge = await tx.platformLedgerEntry.findUnique({
    where: { idempotencyKey: `platform-fee:charge:${orderId}` },
  });
  if (!charge) return { reversed: false };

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
      idempotencyKey: `platform-fee:reversal:${orderId}`,
    }],
    skipDuplicates: true,
  });

  return { reversed: true, amount: charge.amount, currency: charge.currency };
}
