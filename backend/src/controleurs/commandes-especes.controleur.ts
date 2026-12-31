import { randomUUID, createHmac, createHash } from "node:crypto";
import type { Request, Response } from "express";
import type { Prisma } from "@prisma/client";
import { prisma } from "../configuration/base-donnees.js";
import { repondreErreur, repondreSucces } from "../vues/reponse-json.js";
import { mettreEnFileConfirmationCommande } from "../services/outbox-notifications.js";

type SessionUtilisateur = { user: { id: string; role?: string } };
type Transaction = Prisma.TransactionClient;

function utilisateurCourant(reponse: Response): SessionUtilisateur | null {
  return (reponse.locals.session as SessionUtilisateur | null | undefined) ?? null;
}

function creerCodeBillet(ticketId: string, secret: string) {
  return createHmac("sha256", secret).update("ro-tickets:" + ticketId).digest("base64url");
}

function hasherCodeBillet(code: string) {
  return createHash("sha256").update(code, "utf8").digest("hex");
}

async function enregistrerCommissionOrganisateur(tx: Transaction, orderId: string) {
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
  if (!commande || !commande.items.length) throw new Error("COMMANDE_FINANCE_INTROUVABLE");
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
}


async function debiterReserveCommission(
  tx: Transaction,
  donnees: { orderId: string; organizerId: string; currency: string; ticketCount: number },
) {
  const setting = await tx.platformFeeSetting.findUnique({ where: { currency: donnees.currency } });
  const feePerTicket = setting?.active && setting.amountPerTicket >= 0 ? setting.amountPerTicket : 0;
  const amount = donnees.ticketCount * feePerTicket;
  if (!Number.isSafeInteger(amount) || amount < 0) throw new Error("COMMISSION_INVALIDE");
  if (amount === 0) return { success: true as const, amount: 0 };

  const wallets = await tx.$queryRaw<Array<{ id: string; balance: number }>>`
    SELECT "id", "balance" FROM "OrganizerWallet"
    WHERE "organizerId" = ${donnees.organizerId} AND "currency" = ${donnees.currency}
    FOR UPDATE
  `;
  const wallet = wallets[0];
  if (!wallet || wallet.balance < amount) return { success: false as const, amount };

  const debit = await tx.organizerWallet.updateMany({
    where: { id: wallet.id, balance: { gte: amount } },
    data: { balance: { decrement: amount } },
  });
  if (debit.count !== 1) return { success: false as const, amount };

  await tx.organizerWalletEntry.create({
    data: {
      walletId: wallet.id,
      type: "DEBIT",
      amount,
      currency: donnees.currency,
      orderId: donnees.orderId,
      idempotencyKey: "cash-reserve-debit:" + donnees.orderId,
      description: "Commission plateforme — encaissement espèces",
    },
  });
  return { success: true as const, amount };
}

async function enregistrerCommissionAmbassadeur(tx: Transaction, orderId: string) {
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
  if (!Number.isSafeInteger(amount) || rateBps < 0 || rateBps > 10000 || amount < 0) {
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

export async function listerCommandesEspecesEnAttente(_requete: Request, reponse: Response) {
  const session = utilisateurCourant(reponse);
  if (!session) return repondreErreur(reponse, "AUTHENTIFICATION_REQUISE", "Authentification requise.", 401);
  const administrateur = session.user.role === "ADMIN";
  const maintenant = new Date();

  const commandes = await prisma.order.findMany({
    where: {
      status: "PENDING",
      expiresAt: { gt: maintenant },
      payment: { is: { provider: "CASH", status: "PENDING" } },
      items: { some: { ticketType: { event: administrateur ? {} : { organizerId: session.user.id } } } },
    },
    select: {
      id: true,
      reference: true,
      total: true,
      currency: true,
      createdAt: true,
      expiresAt: true,
      customer: { select: { fullName: true, phoneE164: true } },
      items: {
        select: {
          quantity: true,
          unitPrice: true,
          ticketType: { select: { name: true, event: { select: { id: true, title: true, organizerId: true } } } },
        },
      },
    },
    orderBy: { createdAt: "asc" },
    take: 100,
  });

  const accessibles = commandes.filter((commande) =>
    administrateur || commande.items.every((ligne) => ligne.ticketType.event.organizerId === session.user.id)
  );
  return repondreSucces(reponse, { commandes: accessibles });
}

export async function confirmerEncaissementEspeces(requete: Request, reponse: Response) {
  const session = utilisateurCourant(reponse);
  if (!session) return repondreErreur(reponse, "AUTHENTIFICATION_REQUISE", "Authentification requise.", 401);

  const secret = process.env.TICKET_SIGNING_SECRET;
  if (!secret || secret.length < 32) {
    return repondreErreur(reponse, "SIGNING_SECRET_ABSENT", "Configuration de billets indisponible.", 503);
  }

  const orderId = typeof requete.params.orderId === "string" ? requete.params.orderId : "";
  if (!orderId || orderId.length > 128) {
    return repondreErreur(reponse, "COMMANDE_INVALIDE", "Identifiant de commande invalide.", 400);
  }
  if (requete.body?.cashReceived !== true) {
    return repondreErreur(reponse, "ENCAISSEMENT_NON_CONFIRME", "Confirme explicitement la réception des espèces.", 400);
  }

  try {
    const resultat = await prisma.$transaction(async (tx) => {
      // Lock Payment before Order, matching Wave webhook and cancellation paths.
      const verrouPaiement = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "Payment" WHERE "orderId" = ${orderId} FOR UPDATE
      `;
      if (!verrouPaiement.length) return { kind: "not-found" as const };
      const verrouCommande = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "Order" WHERE "id" = ${orderId} FOR UPDATE
      `;
      if (!verrouCommande.length) return { kind: "not-found" as const };

      const commande = await tx.order.findUnique({
        where: { id: orderId },
        include: {
          payment: true,
          customer: { select: { id: true } },
          items: { include: { ticketType: { include: { event: { select: { id: true, organizerId: true } } } } } },
        },
      });
      if (!commande || !commande.payment || commande.payment.provider !== "CASH" || !commande.items.length) {
        return { kind: "not-found" as const };
      }
      if (
        session.user.role !== "ADMIN" &&
        commande.items.some((ligne) => ligne.ticketType.event.organizerId !== session.user.id)
      ) return { kind: "not-found" as const };

      if (commande.status === "PAID" && commande.payment.status === "SUCCEEDED") {
        return { kind: "already-paid" as const, reference: commande.reference };
      }
      if (commande.status !== "PENDING" || commande.payment.status !== "PENDING") {
        return { kind: "not-pending" as const };
      }

      const maintenant = new Date();
      if (!commande.expiresAt || commande.expiresAt <= maintenant) {
        await tx.order.update({ where: { id: commande.id }, data: { status: "FAILED" } });
        await tx.payment.update({ where: { id: commande.payment.id }, data: { status: "EXPIRED" } });
        return { kind: "expired" as const };
      }

      const lignes = [...commande.items].sort((a, b) => a.ticketTypeId.localeCompare(b.ticketTypeId));
      const typesVerrouilles = new Map<string, { id: string; quantity: number; sold: number }>();
      for (const ligne of lignes) {
        if (typesVerrouilles.has(ligne.ticketTypeId)) continue;
        const rows = await tx.$queryRaw<Array<{ id: string; quantity: number; sold: number }>>`
          SELECT "id", "quantity", "sold" FROM "TicketType" WHERE "id" = ${ligne.ticketTypeId} FOR UPDATE
        `;
        const type = rows[0];
        if (!type) return { kind: "inventory-conflict" as const };
        const reservations = await tx.orderItem.aggregate({
          where: {
            ticketTypeId: type.id,
            order: { status: "PENDING", expiresAt: { gt: maintenant } },
          },
          _sum: { quantity: true },
        });
        if (type.sold + (reservations._sum.quantity ?? 0) > type.quantity) {
          return { kind: "inventory-conflict" as const };
        }
        typesVerrouilles.set(type.id, type);
      }

      const premierEvenement = lignes[0].ticketType.event;
      if (lignes.some((ligne) => ligne.ticketType.event.id !== premierEvenement.id)) {
        return { kind: "multi-event" as const };
      }
      const nombreBillets = lignes.reduce((total, ligne) => total + ligne.quantity, 0);
      const reserve = await debiterReserveCommission(tx, {
        orderId: commande.id,
        organizerId: premierEvenement.organizerId,
        currency: commande.currency,
        ticketCount: nombreBillets,
      });
      if (!reserve.success) return { kind: "insufficient-reserve" as const, required: reserve.amount, currency: commande.currency };

      const billets: Array<{ id: string; orderId: string; ticketTypeId: string; codeHash: string }> = [];
      for (const ligne of lignes) {
        const type = typesVerrouilles.get(ligne.ticketTypeId)!;
        await tx.ticketType.update({
          where: { id: type.id },
          data: { sold: { increment: ligne.quantity } },
        });
        for (let index = 0; index < ligne.quantity; index += 1) {
          const id = randomUUID();
          billets.push({
            id,
            orderId: commande.id,
            ticketTypeId: ligne.ticketTypeId,
            codeHash: hasherCodeBillet(creerCodeBillet(id, secret)),
          });
        }
      }
      await tx.ticket.createMany({ data: billets });
      await tx.payment.update({
        where: { id: commande.payment.id },
        data: { status: "SUCCEEDED", verifiedAt: maintenant },
      });
      await tx.order.update({ where: { id: commande.id }, data: { status: "PAID" } });
      await enregistrerCommissionOrganisateur(tx, commande.id);
      await enregistrerCommissionAmbassadeur(tx, commande.id);
      await mettreEnFileConfirmationCommande(tx, {
        customerId: commande.customer?.id ?? null,
        orderId: commande.id,
        reference: commande.reference,
        ticketCount: billets.length,
        total: commande.total,
        currency: commande.currency,
      });
      await tx.auditLog.create({
        data: {
          actorId: session.user.id,
          action: "CASH_PAYMENT_CONFIRMED",
          entityType: "Order",
          entityId: commande.id,
          metadata: {
            reference: commande.reference,
            total: commande.total,
            currency: commande.currency,
            ticketCount: billets.length,
          },
        },
      });
      return { kind: "paid" as const, reference: commande.reference, ticketCount: billets.length };
    }, { isolationLevel: "Serializable" });

    if (resultat.kind === "not-found") return repondreErreur(reponse, "COMMANDE_INTROUVABLE", "Commande introuvable.", 404);
    if (resultat.kind === "not-pending") return repondreErreur(reponse, "COMMANDE_NON_EN_ATTENTE", "Cette commande n'est plus en attente.", 409);
    if (resultat.kind === "expired") return repondreErreur(reponse, "RESERVATION_EXPIREE", "La réservation a expiré; aucun billet n'a été émis.", 410);
    if (resultat.kind === "inventory-conflict") return repondreErreur(reponse, "CONFLIT_STOCK", "Le stock a changé; encaissement non confirmé. Vérifie la commande.", 409);
    if (resultat.kind === "multi-event") return repondreErreur(reponse, "COMMANDE_MULTI_EVENEMENTS", "Une commande espèces doit concerner un seul événement.", 409);
    if (resultat.kind === "insufficient-reserve") return repondreErreur(reponse, "RESERVE_COMMISSION_INSUFFISANTE", `Réserve insuffisante : ${resultat.required} ${resultat.currency}. Recharge la réserve avant de confirmer cet encaissement.`, 409);
    return repondreSucces(reponse, {
      reference: resultat.reference,
      ticketCount: resultat.kind === "paid" ? resultat.ticketCount : undefined,
      alreadyPaid: resultat.kind === "already-paid",
    });
  } catch (erreur) {
    console.error("Erreur de confirmation espèces :", erreur);
    return repondreErreur(reponse, "ENCAISSEMENT_NON_ENREGISTRE", "Confirmation impossible. Aucun billet n'a été émis.", 500);
  }
}
