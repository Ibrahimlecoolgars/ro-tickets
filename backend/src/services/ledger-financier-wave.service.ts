import type { Prisma } from "@prisma/client";
import { prisma } from "../configuration/base-donnees.js";

export type EvenementWave =
  | { providerReference: string; clientReference?: string; status: "FAILED" }
  | { providerReference: string; clientReference: string; status: "PAID"; amount: number; currency: string };

export async function comptabiliserCommissionOrganisateur(tx: Prisma.TransactionClient, orderId: string) {
  const commande = await tx.order.findUnique({
    where: { id: orderId },
    include: {
      items: {
        include: {
          ticketType: { include: { event: { select: { id: true, organizerId: true } } } },
        },
      },
    },
  });
  if (!commande || !commande.items.length) throw new Error("COMMANDE_FINANCE_INTRouvABLE");

  const evenement = commande.items[0].ticketType.event;
  if (commande.items.some((item) => item.ticketType.event.id !== evenement.id)) {
    throw new Error("COMMANDE_MULTI_EVENEMENTS");
  }

  const ticketCount = commande.items.reduce((total, item) => total + item.quantity, 0);
  const setting = await tx.platformFeeSetting.findUnique({ where: { currency: commande.currency } });
  const feePerTicket = setting?.active && setting.amountPerTicket >= 0 ? setting.amountPerTicket : 0;
  const amount = ticketCount * feePerTicket;
  if (!Number.isSafeInteger(amount) || amount < 0) throw new Error("COMMISSION_INVALIDE");

  await tx.platformLedgerEntry.createMany({
    data: [{
      type: "CHARGE",
      orderId: commande.id,
      eventId: evenement.id,
      organizerId: evenement.organizerId,
      ticketCount,
      feePerTicket,
      amount,
      currency: commande.currency,
      idempotencyKey: "platform-fee:charge:" + commande.id,
    }],
    skipDuplicates: true,
  });
  return { ticketCount, feePerTicket, amount, currency: commande.currency };
}

export async function comptabiliserCommissionAmbassadeur(tx: Prisma.TransactionClient, orderId: string) {
  const commande = await tx.order.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      status: true,
      subtotal: true,
      currency: true,
      ambassador: { select: { id: true, eventId: true, commissionRateBps: true } },
    },
  });
  if (!commande || commande.status !== "PAID" || !commande.ambassador) return;
  const rateBps = commande.ambassador.commissionRateBps;
  const amount = Math.floor((commande.subtotal * rateBps) / 10000);
  if (!Number.isSafeInteger(amount) || amount < 0 || rateBps < 0 || rateBps > 10000) {
    throw new Error("COMMISSION_AMBASSADEUR_INVALIDE");
  }
  if (amount === 0) return;

  await tx.ambassadorCommission.createMany({
    data: [{
      eventId: commande.ambassador.eventId,
      ambassadorId: commande.ambassador.id,
      orderId: commande.id,
      amount,
      currency: commande.currency,
      rateBps,
      idempotencyKey: "ambassador-commission:" + commande.id,
    }],
    skipDuplicates: true,
  });
}

function estConflitSerialization(erreur: unknown): boolean {
  if (!erreur || typeof erreur !== "object") return false;
  const candidate = erreur as { code?: unknown; meta?: { code?: unknown } };
  return candidate.code === "P2034" ||
    (candidate.code === "P2010" && candidate.meta?.code === "40001");
}

export async function traiterWebhookRechargePortefeuille(evenement: EvenementWave) {
  // PostgreSQL peut annuler l'une de deux transactions concurrentes en SERIALIZABLE.
  // Rejouer toute la transaction permet au second webhook de relire l'état SUCCEEDED
  // et de répondre comme un doublon, sans créditer le portefeuille une seconde fois.
  for (let tentative = 1; ; tentative += 1) {
    try {
      return await prisma.$transaction(async (tx) => {
    const verrou = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "OrganizerWalletTopUp"
      WHERE "providerReference" = ${evenement.providerReference}
      FOR UPDATE
    `;
    if (!verrou.length) return null;

    const recharge = await tx.organizerWalletTopUp.findUnique({
      where: { providerReference: evenement.providerReference },
    });
    if (!recharge) return null;
    if (evenement.clientReference && evenement.clientReference !== recharge.reference) return "mismatch" as const;
    if (recharge.status !== "PENDING") return "duplicate" as const;

    if (evenement.status === "FAILED") {
      await tx.organizerWalletTopUp.update({
        where: { id: recharge.id },
        data: { status: "FAILED" },
      });
      return "wallet_topup_failed" as const;
    }

    if (
      evenement.clientReference !== recharge.reference ||
      evenement.amount !== recharge.amount ||
      evenement.currency !== recharge.currency
    ) return "mismatch" as const;

    const portefeuille = await tx.organizerWallet.upsert({
      where: { organizerId_currency: { organizerId: recharge.organizerId, currency: recharge.currency } },
      create: { organizerId: recharge.organizerId, currency: recharge.currency, balance: 0 },
      update: {},
      select: { id: true },
    });
    await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "OrganizerWallet" WHERE "id" = ${portefeuille.id} FOR UPDATE
    `;
    await tx.organizerWallet.update({
      where: { id: portefeuille.id },
      data: { balance: { increment: recharge.amount } },
    });
    await tx.organizerWalletEntry.create({
      data: {
        walletId: portefeuille.id,
        type: "CREDIT",
        amount: recharge.amount,
        currency: recharge.currency,
        idempotencyKey: "wallet-topup:" + recharge.reference,
        description: "Recharge de réserve confirmée par Wave",
      },
    });
    await tx.organizerWalletTopUp.update({
      where: { id: recharge.id },
      data: { status: "SUCCEEDED", verifiedAt: new Date() },
    });
    await tx.auditLog.create({
      data: {
        actorId: recharge.organizerId,
        action: "ORGANIZER_WALLET_TOPUP_CONFIRMED",
        entityType: "OrganizerWalletTopUp",
        entityId: recharge.id,
        metadata: {
          amount: recharge.amount,
          currency: recharge.currency,
          providerReference: evenement.providerReference,
        },
      },
    });
    return "wallet_topup_paid" as const;
      }, { isolationLevel: "Serializable" });
    } catch (erreur) {
      if (!estConflitSerialization(erreur) || tentative >= 3) throw erreur;
      await new Promise((resolve) => setTimeout(resolve, 25 * tentative));
    }
  }
}
