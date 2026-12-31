import { createHash, createHmac } from "node:crypto";
import type { Request, Response } from "express";
import { prisma } from "../configuration/base-donnees.js";
import { repondreErreur, repondreSucces } from "../vues/reponse-json.js";
import { verifierJetonAccesBillets } from "../services/securite/jeton-acces-billets.js";

function creerCodeBillet(ticketId: string, secret: string): string {
  return createHmac("sha256", secret).update("ro-tickets:" + ticketId).digest("base64url");
}

export async function consulterBilletsCommandePrivee(requete: Request, reponse: Response) {
  const reference = typeof requete.params.reference === "string" ? requete.params.reference : "";
  const jeton = typeof requete.query.token === "string" ? requete.query.token : "";
  if (!/^RT-[0-9a-f-]{36}$/i.test(reference) || !jeton || jeton.length > 256) {
    return repondreErreur(reponse, "COMMANDE_INTROUVABLE", "Commande introuvable.", 404);
  }

  const commande = await prisma.order.findUnique({
    where: { reference },
    select: {
      reference: true,
      ticketAccessTokenHash: true,
      status: true,
      total: true,
      currency: true,
      expiresAt: true,
      payment: { select: { provider: true, status: true } },
      tickets: {
        select: {
          id: true,
          status: true,
          ticketType: { select: { name: true } },
        },
        orderBy: { createdAt: "asc" },
      },
      items: {
        select: { ticketType: { select: { event: { select: { slug: true } } } } },
      },
    },
  });

  // Même réponse pour une référence inconnue et un jeton incorrect.
  if (!commande?.ticketAccessTokenHash || !verifierJetonAccesBillets(jeton, commande.ticketAccessTokenHash)) {
    return repondreErreur(reponse, "COMMANDE_INTROUVABLE", "Commande introuvable.", 404);
  }

  const paiementConfirme = commande.status === "PAID" && commande.payment?.status === "SUCCEEDED";
  const secret = process.env.TICKET_SIGNING_SECRET;
  if (paiementConfirme && (!secret || secret.length < 32)) {
    return repondreErreur(reponse, "SIGNING_SECRET_ABSENT", "Service de billets temporairement indisponible.", 503);
  }

  reponse.setHeader("Cache-Control", "no-store, private");
  reponse.setHeader("Pragma", "no-cache");
  return repondreSucces(reponse, {
    reference: commande.reference,
    status: commande.status,
    total: commande.total,
    currency: commande.currency,
    expiresAt: commande.expiresAt,
    paymentProvider: commande.payment?.provider ?? null,
    paymentStatus: commande.payment?.status ?? null,
    eventSlug: commande.items[0]?.ticketType.event.slug ?? null,
    tickets: paiementConfirme
      ? commande.tickets.map((ticket) => ({
          id: ticket.id,
          name: ticket.ticketType.name,
          status: ticket.status,
          code: creerCodeBillet(ticket.id, secret!),
        }))
      : [],
  });
}
