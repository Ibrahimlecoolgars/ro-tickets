import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import type { Request, Response } from "express";
import type { Prisma } from "@prisma/client";
import { prisma } from "../configuration/base-donnees.js";
import { repondreErreur, repondreSucces } from "../vues/reponse-json.js";

type EvenementWave =
  | { providerReference: string; clientReference?: string; status: "FAILED" }
  | { providerReference: string; clientReference: string; status: "PAID"; amount: number; currency: string };

function verifierEvenementWave(rawBody: string, signature: string | undefined): EvenementWave {
  const secret = process.env.WAVE_WEBHOOK_SECRET;
  if (!secret || !signature) throw new Error("SIGNATURE_ABSENTE");

  const parties = signature.split(",").map((partie) => partie.trim());
  const timestamp = parties.find((partie) => partie.startsWith("t="))?.slice(2);
  const signatures = parties.filter((partie) => partie.startsWith("v1=")).map((partie) => partie.slice(3));
  if (!timestamp || !/^\d+$/.test(timestamp) || signatures.length === 0) throw new Error("SIGNATURE_INVALIDE");
  if (Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp)) > 300) throw new Error("SIGNATURE_EXPIREE");

  const attendue = createHmac("sha256", secret).update(timestamp + rawBody).digest();
  const valide = signatures.some((candidate) => {
    if (!/^[a-f0-9]{64}$/i.test(candidate)) return false;
    const recue = Buffer.from(candidate, "hex");
    return recue.length === attendue.length && timingSafeEqual(recue, attendue);
  });
  if (!valide) throw new Error("SIGNATURE_INVALIDE");

  const evenement = JSON.parse(rawBody) as {
    type?: string;
    data?: {
      id?: unknown;
      client_reference?: unknown;
      amount?: unknown;
      currency?: unknown;
      payment_status?: unknown;
    };
  };
  const data = evenement?.data;
  if (!data || typeof data.id !== "string") throw new Error("EVENEMENT_INVALIDE");

  if (evenement.type === "checkout.session.payment_failed") {
    return {
      providerReference: data.id,
      ...(typeof data.client_reference === "string" ? { clientReference: data.client_reference } : {}),
      status: "FAILED",
    };
  }

  if (
    evenement.type !== "checkout.session.completed" ||
    typeof data.client_reference !== "string" ||
    typeof data.amount !== "string" ||
    typeof data.currency !== "string" ||
    data.payment_status !== "succeeded"
  ) throw new Error("EVENEMENT_INVALIDE");

  const amount = Number(data.amount);
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error("MONTANT_INVALIDE");

  return {
    providerReference: data.id,
    clientReference: data.client_reference,
    status: "PAID",
    amount,
    currency: data.currency,
  };
}

function creerCodeBillet(ticketId: string, secret: string): string {
  return createHmac("sha256", secret).update("ro-tickets:" + ticketId).digest("base64url");
}

function hasherCodeBillet(code: string): string {
  return createHash("sha256").update(code, "utf8").digest("hex");
}

async function comptabiliserCommissionOrganisateur(tx: Prisma.TransactionClient, orderId: string) {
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

async function comptabiliserCommissionAmbassadeur(tx: typeof prisma, orderId: string) {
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

export async function recevoirWebhookWave(requete: Request, reponse: Response) {
  const rawBody = (requete as Request & { rawBody?: Buffer }).rawBody?.toString("utf8");
  if (!rawBody) return repondreErreur(reponse, "CORPS_INVALIDE", "Corps de notification manquant.", 400);

  let evenement: EvenementWave;
  try {
    evenement = verifierEvenementWave(rawBody, requete.header("wave-signature"));
  } catch {
    return repondreErreur(reponse, "SIGNATURE_OU_EVENEMENT_INVALIDE", "Signature ou événement Wave invalide.", 401);
  }

  const ticketSecret = process.env.TICKET_SIGNING_SECRET;
  if (!ticketSecret || ticketSecret.length < 32) {
    return repondreErreur(reponse, "SIGNING_SECRET_ABSENT", "Service temporairement indisponible.", 503);
  }

  try {
    const resultat = await prisma.$transaction(async (tx) => {
      const verrou = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "Payment" WHERE "providerReference" = ${evenement.providerReference} FOR UPDATE
      `;
      if (!verrou.length) return "unknown" as const;

      const paiement = await tx.payment.findUnique({
        where: { providerReference: evenement.providerReference },
        include: { order: { include: { items: true } } },
      });
      if (!paiement || paiement.provider !== "WAVE") return "unknown" as const;
      const commande = paiement.order;

      if (evenement.clientReference && evenement.clientReference !== commande.reference) return "mismatch" as const;
      if (paiement.status !== "PENDING") return "duplicate" as const;

      if (evenement.status === "FAILED") {
        await tx.payment.update({ where: { id: paiement.id }, data: { status: "FAILED", rawEvent: JSON.parse(rawBody) } });
        if (commande.status === "PENDING") {
          await tx.order.update({ where: { id: commande.id }, data: { status: "FAILED" } });
        }
        return "failed" as const;
      }

      if (evenement.amount !== commande.total || evenement.currency !== commande.currency) return "mismatch" as const;

      const maintenant = new Date();
      const reservationExpiree = !commande.expiresAt || commande.expiresAt <= maintenant;
      if (reservationExpiree || commande.status !== "PENDING") {
        const reason = reservationExpiree ? "ORDER_RESERVATION_EXPIRED" : "ORDER_NOT_PENDING";
        await tx.payment.update({
          where: { id: paiement.id },
          data: { status: "SUCCEEDED", verifiedAt: maintenant, rawEvent: JSON.parse(rawBody) },
        });
        if (commande.status === "PENDING") {
          await tx.order.update({ where: { id: commande.id }, data: { status: "FAILED" } });
        }
        await tx.paymentReconciliationCase.create({
          data: {
            paymentId: paiement.id,
            orderId: commande.id,
            providerReference: evenement.providerReference,
            reason,
            amount: evenement.amount,
            currency: evenement.currency,
            details: {
              orderReference: commande.reference,
              reservationExpiresAt: commande.expiresAt?.toISOString() ?? null,
              orderStatusAtCapture: commande.status,
            },
          },
        });
        await tx.auditLog.create({
          data: {
            action: "WAVE_LATE_PAYMENT_CAPTURED",
            entityType: "Payment",
            entityId: paiement.id,
            metadata: { orderId: commande.id, orderReference: commande.reference, reason, ticketIssuance: "BLOCKED_PENDING_RECONCILIATION" },
          },
        });
        return "reconciliation_required" as const;
      }

      const lignes = [...commande.items].sort((a, b) => a.ticketTypeId.localeCompare(b.ticketTypeId));
      const quantites = new Map<string, number>();
      for (const ligne of lignes) quantites.set(ligne.ticketTypeId, (quantites.get(ligne.ticketTypeId) ?? 0) + ligne.quantity);

      const typesVerrouilles = new Map<string, { id: string; sold: number; quantity: number }>();
      for (const [ticketTypeId, quantite] of quantites) {
        const types = await tx.$queryRaw<Array<{ id: string; sold: number; quantity: number }>>`
          SELECT "id", "sold", "quantity" FROM "TicketType" WHERE "id" = ${ticketTypeId} FOR UPDATE
        `;
        const type = types[0];
        if (!type || type.sold + quantite > type.quantity) {
          await tx.payment.update({ where: { id: paiement.id }, data: { status: "SUCCEEDED", verifiedAt: maintenant, rawEvent: JSON.parse(rawBody) } });
          await tx.order.update({ where: { id: commande.id }, data: { status: "FAILED" } });
          await tx.paymentReconciliationCase.create({
            data: {
              paymentId: paiement.id,
              orderId: commande.id,
              providerReference: evenement.providerReference,
              reason: "INVENTORY_UNAVAILABLE",
              amount: evenement.amount,
              currency: evenement.currency,
              details: { ticketTypeId, requestedQuantity: quantite, sold: type?.sold ?? null, capacity: type?.quantity ?? null },
            },
          });
          await tx.auditLog.create({
            data: { action: "WAVE_PAYMENT_CAPTURED_INVENTORY_CONFLICT", entityType: "Payment", entityId: paiement.id, metadata: { orderId: commande.id, ticketTypeId } },
          });
          return "reconciliation_required" as const;
        }
        typesVerrouilles.set(ticketTypeId, type);
      }

      for (const ligne of lignes) {
        const type = typesVerrouilles.get(ligne.ticketTypeId)!;
        await tx.ticketType.update({ where: { id: type.id }, data: { sold: { increment: ligne.quantity } } });
        const billets = Array.from({ length: ligne.quantity }, () => {
          const id = randomUUID();
          return { id, orderId: commande.id, ticketTypeId: ligne.ticketTypeId, codeHash: hasherCodeBillet(creerCodeBillet(id, ticketSecret)) };
        });
        await tx.ticket.createMany({ data: billets });
      }

      await tx.payment.update({
        where: { id: paiement.id },
        data: { status: "SUCCEEDED", verifiedAt: maintenant, rawEvent: JSON.parse(rawBody) },
      });
      await tx.order.update({ where: { id: commande.id }, data: { status: "PAID" } });

      const commission = await comptabiliserCommissionOrganisateur(tx, commande.id);
      await comptabiliserCommissionAmbassadeur(tx, commande.id);
      await tx.auditLog.create({
        data: {
          action: "WAVE_PAYMENT_CONFIRMED",
          entityType: "Order",
          entityId: commande.id,
          metadata: {
            reference: commande.reference,
            providerReference: evenement.providerReference,
            organizerFeeAmount: commission.amount,
            organizerFeeCurrency: commission.currency,
            organizerFeePerTicket: commission.feePerTicket,
            organizerFeeTicketCount: commission.ticketCount,
          },
        },
      });
      return "paid" as const;
    }, { isolationLevel: "Serializable" });

    if (resultat === "unknown" || resultat === "mismatch") {
      return repondreErreur(reponse, "PAIEMENT_NON_ASSOCIE", "Paiement non associé à une commande valide.", 400);
    }
    return repondreSucces(reponse, { received: true, result: resultat });
  } catch (erreur) {
    console.error("Erreur de traitement du webhook Wave :", erreur);
    return repondreErreur(reponse, "WEBHOOK_NON_TRAITE", "Traitement temporairement indisponible.", 500);
  }
}
