import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import type { Request, Response } from "express";
import type { Prisma } from "@prisma/client";
import { prisma } from "../configuration/base-donnees.js";
import { repondreErreur, repondreSucces } from "../vues/reponse-json.js";
import { mettreEnFileConfirmationCommande } from "../services/outbox-notifications.js";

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

async function comptabiliserCommissionAmbassadeur(tx: Prisma.TransactionClient, orderId: string) {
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

async function traiterWebhookRechargePortefeuille(evenement: EvenementWave) {
  return prisma.$transaction(async (tx) => {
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

  try {
    const recharge = await traiterWebhookRechargePortefeuille(evenement);
    if (recharge === "mismatch") {
      return repondreErreur(reponse, "PAIEMENT_NON_ASSOCIE", "Paiement de recharge non concordant.", 400);
    }
    if (recharge) return repondreSucces(reponse, { received: true, result: recharge });

    const ticketSecret = process.env.TICKET_SIGNING_SECRET;
    if (!ticketSecret || ticketSecret.length < 32) {
      return repondreErreur(reponse, "SIGNING_SECRET_ABSENT", "Service temporairement indisponible.", 503);
    }

    const resultat = await prisma.$transaction(async (tx) => {
      const verrou = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "Payment" WHERE "providerReference" = ${evenement.providerReference} FOR UPDATE
      `;
      if (!verrou.length) return "unknown" as const;

      const paiement = await tx.payment.findUnique({
        where: { providerReference: evenement.providerReference },
        include: { order: { include: { items: true, customer: { select: { id: true } } } } },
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

      if (
        evenement.amount !== commande.total ||
        evenement.amount !== paiement.amount ||
        evenement.currency !== commande.currency ||
        evenement.currency !== paiement.currency
      ) return "mismatch" as const;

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
      await mettreEnFileConfirmationCommande(tx, {
        customerId: commande.customer?.id ?? null,
        orderId: commande.id,
        reference: commande.reference,
        ticketCount: commission.ticketCount,
        total: commande.total,
        currency: commande.currency,
      });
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


type SessionWave = {
  id?: unknown;
  client_reference?: unknown;
  amount?: unknown;
  currency?: unknown;
  wave_launch_url?: unknown;
};

function extraireSessionWave(session: SessionWave, reference: string, montant: number, devise: string) {
  if (
    session.client_reference !== reference ||
    Number(session.amount) !== montant ||
    session.currency !== devise ||
    typeof session.id !== "string" ||
    !/^cos-[a-zA-Z0-9]+$/.test(session.id) ||
    typeof session.wave_launch_url !== "string"
  ) return null;
  try {
    const url = new URL(session.wave_launch_url);
    if (url.protocol !== "https:" || url.hostname !== "pay.wave.com") return null;
    return { providerReference: session.id, checkoutUrl: url.toString() };
  } catch {
    return null;
  }
}

async function trouverOuCreerSessionWave(input: {
  reference: string;
  montant: number;
  devise: string;
  retourUrl: string;
  apiKey: string;
}) {
  const endpoint = "https://api.wave.com/v1/checkout/sessions";
  const recherche = new URL(endpoint + "/search");
  recherche.searchParams.set("client_reference", input.reference);

  const resultatRecherche = await fetch(recherche, {
    headers: { Authorization: "Bearer " + input.apiKey },
    signal: AbortSignal.timeout(8000),
  });
  if (!resultatRecherche.ok) throw new Error("WAVE_SEARCH_FAILED");
  const corpsRecherche = await resultatRecherche.json() as { result?: SessionWave[] };
  if (!Array.isArray(corpsRecherche.result)) throw new Error("WAVE_SEARCH_INVALID");

  const correspondantes = corpsRecherche.result.filter((session) => session.client_reference === input.reference);
  if (correspondantes.length) {
    const session = correspondantes
      .map((candidate) => extraireSessionWave(candidate, input.reference, input.montant, input.devise))
      .find(Boolean);
    if (!session) throw new Error("WAVE_SESSION_MISMATCH");
    return session;
  }

  const creation = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + input.apiKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      amount: String(input.montant),
      currency: input.devise,
      client_reference: input.reference,
      success_url: input.retourUrl,
      error_url: input.retourUrl,
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!creation.ok) throw new Error("WAVE_CREATE_FAILED");
  const session = extraireSessionWave(await creation.json() as SessionWave, input.reference, input.montant, input.devise);
  if (!session) throw new Error("WAVE_CREATE_INVALID");
  return session;
}

export async function initialiserPaiementWave(requete: Request, reponse: Response) {
  const reference = typeof requete.params.reference === "string" ? requete.params.reference : "";
  if (!/^RT-[0-9a-f-]{36}$/i.test(reference)) {
    return repondreErreur(reponse, "REFERENCE_INVALIDE", "Référence de commande invalide.", 400);
  }

  const apiKey = process.env.WAVE_API_KEY;
  const appUrl = process.env.APP_URL;
  if (!apiKey || !appUrl) {
    return repondreErreur(reponse, "WAVE_NON_CONFIGURE", "Le paiement Wave n'est pas encore configuré.", 503);
  }
  let baseUrl: URL;
  try {
    baseUrl = new URL(appUrl);
  } catch {
    return repondreErreur(reponse, "URL_PAIEMENT_INVALIDE", "Configuration de paiement invalide.", 503);
  }
  if (baseUrl.protocol !== "https:") {
    return repondreErreur(reponse, "HTTPS_REQUIS", "Le paiement Wave exige une URL publique HTTPS.", 503);
  }

  try {
    const claim = await prisma.$transaction(async (tx) => {
      const commande = await tx.order.findUnique({
        where: { reference },
        select: {
          id: true,
          reference: true,
          status: true,
          total: true,
          currency: true,
          expiresAt: true,
          payment: { select: { id: true, provider: true, status: true, rawEvent: true, providerReference: true } },
        },
      });
      if (!commande || !commande.payment) return { kind: "not_found" as const };
      await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "Payment" WHERE "id" = ${commande.payment.id} FOR UPDATE
      `;
      const paiement = await tx.payment.findUnique({
        where: { id: commande.payment.id },
        select: { id: true, provider: true, status: true, rawEvent: true, providerReference: true },
      });
      const maintenant = new Date();
      if (
        !paiement ||
        paiement.provider !== "WAVE" ||
        paiement.status !== "PENDING" ||
        commande.status !== "PENDING" ||
        !commande.expiresAt ||
        commande.expiresAt <= maintenant
      ) return { kind: "not_payable" as const };

      const state = paiement.rawEvent && typeof paiement.rawEvent === "object" && !Array.isArray(paiement.rawEvent)
        ? paiement.rawEvent as Record<string, unknown>
        : {};
      if (typeof state.checkoutUrl === "string" && paiement.providerReference) {
        return { kind: "ready" as const, checkoutUrl: state.checkoutUrl, expiresAt: commande.expiresAt };
      }

      const priorAttempt = typeof state.waveInitiationAttemptAt === "string"
        ? Date.parse(state.waveInitiationAttemptAt)
        : Number.NaN;
      if (Number.isFinite(priorAttempt) && maintenant.getTime() - priorAttempt < 60000) {
        return {
          kind: "retry" as const,
          retryAfterSeconds: Math.max(1, Math.ceil((60000 - (maintenant.getTime() - priorAttempt)) / 1000)),
        };
      }

      await tx.payment.update({
        where: { id: paiement.id },
        data: { rawEvent: { waveInitiationAttemptAt: maintenant.toISOString() } },
      });
      return {
        kind: "claimed" as const,
        paymentId: paiement.id,
        reference: commande.reference,
        amount: commande.total,
        currency: commande.currency,
        expiresAt: commande.expiresAt,
      };
    }, { isolationLevel: "ReadCommitted" });

    if (claim.kind === "not_found") return repondreErreur(reponse, "COMMANDE_INTROUVABLE", "Commande introuvable.", 404);
    if (claim.kind === "not_payable") return repondreErreur(reponse, "COMMANDE_NON_PAYABLE", "Cette commande n'est plus payable.", 409);
    if (claim.kind === "ready") return repondreSucces(reponse, { reference, checkoutUrl: claim.checkoutUrl, expiresAt: claim.expiresAt });
    if (claim.kind === "retry") {
      reponse.setHeader("Retry-After", String(claim.retryAfterSeconds));
      return repondreErreur(reponse, "INITIALISATION_EN_COURS", "La création du paiement est en cours. Réessaie dans quelques instants.", 503);
    }

    const session = await trouverOuCreerSessionWave({
      reference: claim.reference,
      montant: claim.amount,
      devise: claim.currency,
      retourUrl: baseUrl.origin + "/checkout/status?reference=" + encodeURIComponent(claim.reference),
      apiKey,
    });

    const enregistrement = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "Payment" WHERE "id" = ${claim.paymentId} FOR UPDATE
      `;
      const paiement = await tx.payment.findUnique({
        where: { id: claim.paymentId },
        select: { status: true, providerReference: true },
      });
      if (!paiement) throw new Error("PAYMENT_NOT_FOUND");
      if (paiement.providerReference && paiement.providerReference !== session.providerReference) {
        throw new Error("WAVE_REFERENCE_CONFLICT");
      }
      await tx.payment.update({
        where: { id: claim.paymentId },
        data: {
          providerReference: session.providerReference,
          ...(paiement.status === "PENDING" ? { rawEvent: { checkoutUrl: session.checkoutUrl } } : {}),
        },
      });
      return paiement.status;
    });

    if (enregistrement !== "PENDING") {
      return repondreErreur(reponse, "COMMANDE_MODIFIEE", "La commande a changé d'état pendant l'initialisation du paiement.", 409);
    }
    return repondreSucces(reponse, { reference, checkoutUrl: session.checkoutUrl, expiresAt: claim.expiresAt });
  } catch (erreur) {
    const code = erreur instanceof Error ? erreur.message : "";
    if (code === "WAVE_SESSION_MISMATCH" || code === "WAVE_REFERENCE_CONFLICT") {
      return repondreErreur(reponse, "RECONCILIATION_REQUISE", "Une session Wave incohérente a été détectée. Contacte le support avant de recommencer.", 409);
    }
    console.error("Erreur d'initialisation Wave :", erreur);
    return repondreErreur(reponse, "INITIALISATION_WAVE_ECHOUEE", "Wave n'a pas pu initialiser le paiement. Réessaie avec la même référence.", 502);
  }
}


export async function initialiserRechargePortefeuilleWave(requete: Request, reponse: Response) {
  const sessionUtilisateur = (reponse.locals.session as { user?: { id?: string; role?: string } } | null | undefined);
  const organizerId = sessionUtilisateur?.user?.id;
  if (!organizerId || sessionUtilisateur?.user?.role !== "ORGANIZER") {
    return repondreErreur(reponse, "ACCES_REFUSE", "Cette opération est réservée aux organisateurs authentifiés.", 403);
  }

  const requestId = typeof requete.body?.requestId === "string" ? requete.body.requestId : "";
  const amount = requete.body?.amount;
  const currency = typeof requete.body?.currency === "string" ? requete.body.currency.toUpperCase() : "";
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId) ||
    !Number.isSafeInteger(amount) || amount < 500 || amount > 10000000 ||
    currency !== "XOF"
  ) {
    return repondreErreur(reponse, "RECHARGE_INVALIDE", "Recharge invalide. Utilise un identifiant UUID, un montant entier entre 500 et 10 000 000 et la devise XOF.", 400);
  }

  const apiKey = process.env.WAVE_API_KEY;
  const appUrl = process.env.APP_URL;
  if (!apiKey || !appUrl) {
    return repondreErreur(reponse, "WAVE_NON_CONFIGURE", "Le paiement Wave n'est pas encore configuré.", 503);
  }

  let baseUrl: URL;
  try {
    baseUrl = new URL(appUrl);
  } catch {
    return repondreErreur(reponse, "URL_PAIEMENT_INVALIDE", "Configuration de paiement invalide.", 503);
  }
  if (baseUrl.protocol !== "https:") {
    return repondreErreur(reponse, "HTTPS_REQUIS", "Le paiement Wave exige une URL publique HTTPS.", 503);
  }

  const reference = "RTW-" + requestId;
  try {
    const claim = await prisma.$transaction(async (tx) => {
      const rechargeInitiale = await tx.organizerWalletTopUp.upsert({
        where: { reference },
        create: { reference, organizerId, amount, currency, status: "PENDING" },
        update: {},
        select: { id: true },
      });

      await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "OrganizerWalletTopUp" WHERE "id" = ${rechargeInitiale.id} FOR UPDATE
      `;
      const recharge = await tx.organizerWalletTopUp.findUnique({
        where: { id: rechargeInitiale.id },
        select: {
          id: true,
          reference: true,
          organizerId: true,
          amount: true,
          currency: true,
          status: true,
          providerReference: true,
          checkoutUrl: true,
          initializationAttemptAt: true,
        },
      });
      if (!recharge) return { kind: "not_found" as const };
      if (recharge.organizerId !== organizerId || recharge.amount !== amount || recharge.currency !== currency) {
        return { kind: "idempotency_conflict" as const };
      }
      if (recharge.status !== "PENDING") return { kind: "not_pending" as const };
      if (recharge.checkoutUrl && recharge.providerReference) {
        return { kind: "ready" as const, checkoutUrl: recharge.checkoutUrl };
      }

      const maintenant = new Date();
      const derniereTentative = recharge.initializationAttemptAt?.getTime() ?? 0;
      const delaiDepuisTentative = maintenant.getTime() - derniereTentative;
      if (derniereTentative > 0 && delaiDepuisTentative < 60000) {
        return {
          kind: "retry" as const,
          retryAfterSeconds: Math.max(1, Math.ceil((60000 - delaiDepuisTentative) / 1000)),
        };
      }

      await tx.organizerWalletTopUp.update({
        where: { id: recharge.id },
        data: { initializationAttemptAt: maintenant },
      });
      return { kind: "claimed" as const, id: recharge.id };
    }, { isolationLevel: "ReadCommitted" });

    if (claim.kind === "not_found") return repondreErreur(reponse, "RECHARGE_INTROUVABLE", "Demande de recharge introuvable.", 404);
    if (claim.kind === "idempotency_conflict") {
      return repondreErreur(reponse, "IDEMPOTENCY_CONFLICT", "Cet identifiant de demande a déjà été utilisé avec d'autres paramètres.", 409);
    }
    if (claim.kind === "not_pending") {
      return repondreErreur(reponse, "RECHARGE_NON_REINITIALISABLE", "Cette recharge n'est plus en attente.", 409);
    }
    if (claim.kind === "ready") {
      return repondreSucces(reponse, { reference, amount, currency, checkoutUrl: claim.checkoutUrl });
    }
    if (claim.kind === "retry") {
      reponse.setHeader("Retry-After", String(claim.retryAfterSeconds));
      return repondreErreur(reponse, "INITIALISATION_EN_COURS", "Une initialisation Wave utilise déjà cette demande. Réessaie après le délai indiqué.", 409);
    }

    const checkout = await trouverOuCreerSessionWave({
      reference,
      montant: amount,
      devise: currency,
      retourUrl: baseUrl.origin + "/organisateur/portefeuille?currency=" + currency,
      apiKey,
    });

    const updated = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "OrganizerWalletTopUp" WHERE "id" = ${claim.id} FOR UPDATE
      `;
      const recharge = await tx.organizerWalletTopUp.findUnique({
        where: { id: claim.id },
        select: { status: true, providerReference: true },
      });
      if (!recharge || recharge.status !== "PENDING") return false;
      if (recharge.providerReference && recharge.providerReference !== checkout.providerReference) {
        throw new Error("WAVE_TOPUP_REFERENCE_CONFLICT");
      }
      await tx.organizerWalletTopUp.update({
        where: { id: claim.id },
        data: { providerReference: checkout.providerReference, checkoutUrl: checkout.checkoutUrl },
      });
      return true;
    });

    if (!updated) {
      return repondreErreur(reponse, "RECHARGE_A_RECONCILIER", "La recharge a changé d'état pendant l'initialisation. Consulte la réserve avant de recommencer.", 409);
    }
    return repondreSucces(reponse, { reference, amount, currency, checkoutUrl: checkout.checkoutUrl });
  } catch (erreur) {
    const code = erreur instanceof Error ? erreur.message : "";
    if (code === "WAVE_TOPUP_REFERENCE_CONFLICT") {
      return repondreErreur(reponse, "RECHARGE_A_RECONCILIER", "Plusieurs sessions Wave ont été détectées pour cette demande. Aucun nouveau crédit ne sera appliqué sans rapprochement.", 409);
    }
    console.error("Erreur d'initialisation de recharge du portefeuille :", erreur);
    return repondreErreur(reponse, "RECHARGE_WAVE_ECHOUEE", "Wave n'a pas pu initialiser la recharge. Réessaie avec le même identifiant de demande après le délai indiqué.", 502);
  }
}
