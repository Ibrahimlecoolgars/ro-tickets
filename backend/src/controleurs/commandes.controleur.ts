import { createHmac } from "node:crypto";
import type { Request, Response } from "express";
import { z } from "zod";
import { prisma } from "../configuration/base-donnees.js";
import { environnement } from "../configuration/environnement.js";
import { repondreErreur, repondreSucces } from "../vues/reponse-json.js";
import { creerJetonAccesBillets, hasherJetonAccesBillets } from "../services/securite/jeton-acces-billets.js";

const ligneSchema = z.object({
  ticketTypeId: z.string().trim().min(1).max(128),
  quantity: z.number().int().min(1).max(10),
}).strict();

const creationCommandeSchema = z.object({
  requestId: z.string().uuid(),
  eventId: z.string().trim().min(1).max(128),
  method: z.enum(["WAVE", "CASH"]),
  ambassadorCode: z.string().trim().toUpperCase().regex(/^RO[A-F0-9]{10}$/).optional(),
  customer: z.object({
    phoneE164: z.string().regex(/^\+[1-9]\d{7,14}$/),
    fullName: z.string().trim().max(120).optional().default(""),
    email: z.string().trim().email().max(254).optional().or(z.literal("")).default(""),
  }).strict(),
  items: z.array(ligneSchema).min(1).max(20),
}).strict();

type LigneVerrouillee = {
  id: string;
  name: string;
  price: number;
  quantity: number;
  sold: number;
  salesStart: Date | null;
  salesEnd: Date | null;
};

function empreinteCommande(donnees: z.infer<typeof creationCommandeSchema>): string {
  return createHmac("sha256", environnement.BETTER_AUTH_SECRET)
    .update(JSON.stringify({
      eventId: donnees.eventId,
      method: donnees.method,
      phoneE164: donnees.customer.phoneE164,
      fullName: donnees.customer.fullName,
      email: donnees.customer.email,
      ambassadorCode: donnees.ambassadorCode ?? null,
      items: [...donnees.items].sort((a, b) => a.ticketTypeId.localeCompare(b.ticketTypeId)),
    }))
    .digest("hex");
}

function dateVenteOuverte(debut: Date | null, fin: Date | null, maintenant: Date): boolean {
  return (!debut || debut <= maintenant) && (!fin || fin > maintenant);
}

export async function creerCommandePublique(requete: Request, reponse: Response) {
  const validation = creationCommandeSchema.safeParse(requete.body);
  if (!validation.success) {
    return repondreErreur(reponse, "COMMANDE_INVALIDE", "Vérifie les coordonnées, les tarifs et les quantités.", 400);
  }

  const donnees = validation.data;
  const identifiants = donnees.items.map((ligne) => ligne.ticketTypeId);
  if (new Set(identifiants).size !== identifiants.length) {
    return repondreErreur(reponse, "LIGNES_DUPLIQUEES", "Chaque tarif doit apparaître une seule fois dans le panier.", 400);
  }

  const fingerprint = empreinteCommande(donnees);
  const reference = "RT-" + donnees.requestId;

  const ambassadrice = donnees.ambassadorCode
    ? await prisma.eventAmbassador.findFirst({
        where: { eventId: donnees.eventId, referralCode: donnees.ambassadorCode },
        select: { id: true, status: true },
      })
    : null;

  const existante = await prisma.order.findUnique({
    where: { reference },
    include: {
      payment: { select: { provider: true, status: true } },
      customer: { select: { phoneE164: true } },
      items: { select: { ticketTypeId: true, quantity: true } },
    },
  });

  if (donnees.ambassadorCode && (!ambassadrice || (ambassadrice.status !== "ACTIVE" && existante?.ambassadorId !== ambassadrice.id))) {
    return repondreErreur(reponse, "CODE_AMBASSADEUR_INACTIF", "Ce code ambassadeur n’est pas actif pour cet événement.", 409);
  }

  if (existante) {
    const lignesExistantes = [...existante.items]
      .map(({ ticketTypeId, quantity }) => ({ ticketTypeId, quantity }))
      .sort((a, b) => a.ticketTypeId.localeCompare(b.ticketTypeId));
    const lignesDemandees = [...donnees.items]
      .map(({ ticketTypeId, quantity }) => ({ ticketTypeId, quantity }))
      .sort((a, b) => a.ticketTypeId.localeCompare(b.ticketTypeId));
    const identique = existante.requestFingerprint === fingerprint &&
      existante.payment?.provider === donnees.method &&
      existante.customer?.phoneE164 === donnees.customer.phoneE164 &&
      existante.ambassadorId === (ambassadrice?.id ?? null) &&
      lignesExistantes.length === lignesDemandees.length &&
      lignesExistantes.every((ligne, index) =>
        ligne.ticketTypeId === lignesDemandees[index].ticketTypeId &&
        ligne.quantity === lignesDemandees[index].quantity
      );

    if (!identique) {
      return repondreErreur(reponse, "IDEMPOTENCY_CONFLICT", "Cette référence de commande est déjà utilisée avec un autre panier ou d'autres coordonnées.", 409);
    }

    // Backfill les commandes créées avant l'ajout du jeton, sans changer le jeton
    // déterministe déjà remis lors d'une précédente reprise idempotente.
    const accessToken = creerJetonAccesBillets(existante.reference, environnement.BETTER_AUTH_SECRET);
    if (!existante.ticketAccessTokenHash) {
      await prisma.order.updateMany({
        where: { id: existante.id, ticketAccessTokenHash: null },
        data: { ticketAccessTokenHash: hasherJetonAccesBillets(accessToken) },
      });
    } else if (existante.ticketAccessTokenHash !== hasherJetonAccesBillets(accessToken)) {
      return repondreErreur(reponse, "JETON_ACCES_INDISPONIBLE", "Le lien privé de cette commande doit être régénéré par le support.", 409);
    }

    return repondreSucces(reponse, {
      reference: existante.reference,
      accessToken,
      status: existante.status,
      paymentStatus: existante.payment?.status ?? null,
      expiresAt: existante.expiresAt,
      reprise: true,
    });
  }

  const maintenant = new Date();
  const expiration = new Date(maintenant.getTime() + 30 * 60 * 1000);

  try {
    const commande = await prisma.$transaction(async (transaction) => {
      const evenement = await transaction.event.findFirst({
        where: { id: donnees.eventId, status: "PUBLISHED" },
        select: { id: true, currency: true, countryCode: true },
      });
      if (!evenement) throw new Error("EVENEMENT_INDISPONIBLE");
      if (ambassadrice) {
        const active = await transaction.eventAmbassador.findFirst({
          where: { id: ambassadrice.id, eventId: evenement.id, status: "ACTIVE" },
          select: { id: true },
        });
        if (!active) throw new Error("AMBASSADEUR_INACTIF");
      }

      const lignes: Array<{ ticketTypeId: string; quantity: number; unitPrice: number }> = [];
      let sousTotal = 0;

      for (const ligne of [...donnees.items].sort((a, b) => a.ticketTypeId.localeCompare(b.ticketTypeId))) {
        const tarifs = await transaction.$queryRawUnsafe<LigneVerrouillee[]>(
          'SELECT "id", "name", "price", "quantity", "sold", "salesStart", "salesEnd" FROM "TicketType" WHERE "id" = $1 AND "eventId" = $2 FOR UPDATE',
          ligne.ticketTypeId,
          evenement.id,
        );
        const tarif = tarifs[0];
        if (!tarif) throw new Error("TARIF_INDISPONIBLE");

        const reservations = await transaction.orderItem.aggregate({
          where: {
            ticketTypeId: tarif.id,
            order: { status: "PENDING", expiresAt: { gt: maintenant } },
          },
          _sum: { quantity: true },
        });
        const disponible = tarif.quantity - tarif.sold - (reservations._sum.quantity ?? 0);

        if (!dateVenteOuverte(tarif.salesStart, tarif.salesEnd, maintenant) || disponible < ligne.quantity) {
          throw new Error("STOCK_INSUFFISANT");
        }

        const montant = tarif.price * ligne.quantity;
        if (!Number.isSafeInteger(montant) || montant < 0) throw new Error("MONTANT_INVALIDE");
        sousTotal += montant;
        if (!Number.isSafeInteger(sousTotal)) throw new Error("MONTANT_INVALIDE");

        lignes.push({ ticketTypeId: tarif.id, quantity: ligne.quantity, unitPrice: tarif.price });
      }

      if (sousTotal <= 0) throw new Error("MONTANT_INVALIDE");

      const client = await transaction.customer.upsert({
        where: { phoneE164: donnees.customer.phoneE164 },
        create: {
          phoneE164: donnees.customer.phoneE164,
          fullName: donnees.customer.fullName || null,
          email: donnees.customer.email || null,
          countryCode: evenement.countryCode,
          source: "CHECKOUT",
        },
        update: {
          ...(donnees.customer.fullName ? { fullName: donnees.customer.fullName } : {}),
          ...(donnees.customer.email ? { email: donnees.customer.email } : {}),
        },
        select: { id: true },
      });

      return transaction.order.create({
        data: {
          customerId: client.id,
          reference,
          ticketAccessTokenHash: hasherJetonAccesBillets(creerJetonAccesBillets(reference, environnement.BETTER_AUTH_SECRET)),
          requestFingerprint: fingerprint,
          ambassadorId: ambassadrice?.id ?? null,
          status: "PENDING",
          currency: evenement.currency,
          subtotal: sousTotal,
          serviceFee: 0,
          total: sousTotal,
          expiresAt: expiration,
          payment: {
            create: {
              provider: donnees.method,
              amount: sousTotal,
              currency: evenement.currency,
              status: "PENDING",
            },
          },
          items: { create: lignes },
        },
        select: { id: true, reference: true, status: true, total: true, currency: true, expiresAt: true },
      });
    }, { isolationLevel: "Serializable" });

    return repondreSucces(reponse, {
      reference: commande.reference,
      accessToken: creerJetonAccesBillets(commande.reference, environnement.BETTER_AUTH_SECRET),
      status: commande.status,
      total: commande.total,
      currency: commande.currency,
      expiresAt: commande.expiresAt,
      payment: { provider: donnees.method, status: "PENDING" },
      nextStep: donnees.method === "CASH" ? "CASH_CONFIRMATION" : "PAYMENT_INITIALIZATION",
    }, 201);
  } catch (erreur) {
    const code = erreur instanceof Error ? erreur.message : "";
    if (code === "AMBASSADEUR_INACTIF") {
      return repondreErreur(reponse, "CODE_AMBASSADEUR_INACTIF", "Ce code ambassadeur vient d’être désactivé. Actualise la page avant de réessayer.", 409);
    }
    if (["EVENEMENT_INDISPONIBLE", "TARIF_INDISPONIBLE", "STOCK_INSUFFISANT"].includes(code)) {
      return repondreErreur(reponse, "BILLETS_INDISPONIBLES", "L'événement ou les quantités demandées ne sont plus disponibles.", 409);
    }
    if (code === "MONTANT_INVALIDE") {
      return repondreErreur(reponse, "MONTANT_INVALIDE", "Le montant de la commande est invalide.", 400);
    }
    if (erreur && typeof erreur === "object" && "code" in erreur && erreur.code === "P2002") {
      return repondreErreur(reponse, "IDEMPOTENCY_CONFLICT", "Une commande utilisant cette référence vient d'être créée. Réessaie avec la même référence.", 409);
    }
    console.error("Erreur de création de commande :", erreur);
    return repondreErreur(reponse, "COMMANDE_NON_CREEE", "La commande n'a pas pu être créée. Réessaie avec la même référence.", 503);
  }
}
