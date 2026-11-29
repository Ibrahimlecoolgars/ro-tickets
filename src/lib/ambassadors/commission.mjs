export function calculateAmbassadorCommission({ subtotal, rateBps }) {
  if (!Number.isSafeInteger(subtotal) || subtotal < 0) {
    throw new RangeError("Invalid commission subtotal");
  }
  if (!Number.isSafeInteger(rateBps) || rateBps < 0 || rateBps > 10000) {
    throw new RangeError("Invalid commission rate");
  }
  return Math.floor((subtotal * rateBps) / 10000);
}

/**
 * Accrues one commission for a paid, attributed order.
 * The unique orderId and idempotencyKey make repeated webhook delivery safe.
 */
export async function recordAmbassadorCommissionForPaidOrder(tx, orderId) {
  const order = await tx.order.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      status: true,
      subtotal: true,
      currency: true,
      ambassador: {
        select: { id: true, eventId: true, commissionRateBps: true },
      },
    },
  });
  if (!order || order.status !== "PAID" || !order.ambassador) return null;

  const amount = calculateAmbassadorCommission({
    subtotal: order.subtotal,
    rateBps: order.ambassador.commissionRateBps,
  });
  if (amount <= 0) return null;

  await tx.ambassadorCommission.createMany({
    data: [{
      eventId: order.ambassador.eventId,
      ambassadorId: order.ambassador.id,
      orderId: order.id,
      amount,
      currency: order.currency,
      rateBps: order.ambassador.commissionRateBps,
      idempotencyKey: `ambassador-commission:${order.id}`,
    }],
    skipDuplicates: true,
  });

  return tx.ambassadorCommission.findUnique({ where: { orderId: order.id } });
}
