import type { Prisma } from "@prisma/client";

type Transaction = Prisma.TransactionClient;

/**
 * Ajoute les notifications transactionnelles à l'outbox dans la même transaction
 * que le paiement. Aucun appel réseau n'est effectué ici.
 *
 * Seuls les canaux explicitement autorisés pour l'usage transactionnel sont utilisés.
 */
export async function mettreEnFileConfirmationCommande(
  tx: Transaction,
  input: {
    customerId: string | null;
    orderId: string;
    reference: string;
    ticketCount: number;
    total: number;
    currency: string;
  },
) {
  if (!input.customerId) return 0;

  const client = await tx.customer.findUnique({
    where: { id: input.customerId },
    select: {
      phoneE164: true,
      consents: {
        where: {
          purpose: "TRANSACTIONAL",
          granted: true,
          revokedAt: null,
          channel: { in: ["WHATSAPP", "SMS"] },
        },
        select: { channel: true },
      },
    },
  });
  if (!client?.phoneE164 || !client.consents.length) return 0;

  let queued = 0;
  for (const consent of client.consents) {
    if (!consent.channel) continue;
    const dejaEnfilee = await tx.messageLog.findFirst({
      where: {
        customerId: input.customerId,
        relatedOrderId: input.orderId,
        channel: consent.channel,
        template: "order.payment_confirmed",
      },
      select: { id: true },
    });
    if (dejaEnfilee) continue;

    await tx.messageLog.create({
      data: {
        customerId: input.customerId,
        channel: consent.channel,
        template: "order.payment_confirmed",
        destination: client.phoneE164,
        relatedOrderId: input.orderId,
        payload: {
          reference: input.reference,
          ticketCount: input.ticketCount,
          total: input.total,
          currency: input.currency,
        },
      },
    });
    queued += 1;
  }
  return queued;
}
