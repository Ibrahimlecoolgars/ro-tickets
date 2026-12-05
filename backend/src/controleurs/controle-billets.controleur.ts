import { createHash } from "node:crypto";
import type { Request, Response } from "express";
import { z } from "zod";
import { prisma } from "../configuration/base-donnees.js";
import { repondreErreur, repondreSucces } from "../vues/reponse-json.js";

type SessionUtilisateur = { user: { id: string; role?: string } };

const schemaControleQr = z.object({
  eventId: z.string().trim().min(1).max(128),
  token: z.string().trim().min(1).max(512),
}).strict();

async function peutAccederEvenementPublie(
  utilisateur: SessionUtilisateur["user"],
  eventId: string,
): Promise<boolean> {
  if (utilisateur.role === "ADMIN") {
    return Boolean(await prisma.event.findFirst({
      where: { id: eventId, status: "PUBLISHED" },
      select: { id: true },
    }));
  }

  if (utilisateur.role === "ORGANIZER") {
    return Boolean(await prisma.event.findFirst({
      where: { id: eventId, organizerId: utilisateur.id, status: "PUBLISHED" },
      select: { id: true },
    }));
  }

  if (utilisateur.role === "SCANNER") {
    return Boolean(await prisma.eventAgent.findFirst({
      where: {
        eventId,
        userId: utilisateur.id,
        revokedAt: null,
        event: { status: "PUBLISHED" },
      },
      select: { id: true },
    }));
  }

  return false;
}

/**
 * Contrôle QR en ligne : le code présenté est haché avant toute recherche.
 * Le verrou sur la commande et la mise à jour conditionnelle empêchent
 * deux scanners de valider simultanément le même billet.
 */
export async function controlerBilletQr(requete: Request, reponse: Response) {
  const session = reponse.locals.session as SessionUtilisateur | null | undefined;
  if (!session?.user) {
    return repondreErreur(reponse, "AUTHENTIFICATION_REQUISE", "Authentification requise.", 401);
  }

  const validation = schemaControleQr.safeParse(requete.body);
  if (!validation.success) {
    return repondreErreur(reponse, "DONNEES_CONTROLE_INVALIDES", "Événement ou code billet invalide.", 400);
  }

  const { eventId, token } = validation.data;
  const autorise = await peutAccederEvenementPublie(session.user, eventId);
  if (!autorise) {
    return repondreErreur(reponse, "EVENEMENT_INTROUVABLE", "Événement introuvable ou inaccessible.", 404);
  }

  const codeHash = createHash("sha256").update(token, "utf8").digest("hex");
  const resultat = await prisma.$transaction(async (tx) => {
    const billet = await tx.ticket.findFirst({
      where: { codeHash, ticketType: { eventId } },
      select: {
        id: true,
        orderId: true,
        status: true,
        checkedInAt: true,
        ticketType: { select: { name: true } },
      },
    });

    if (!billet) return { type: "invalide" as const };

    await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "Order" WHERE "id" = ${billet.orderId} FOR UPDATE
    `;

    const commandePayee = await tx.order.findFirst({
      where: {
        id: billet.orderId,
        status: "PAID",
        payment: { is: { status: "SUCCEEDED" } },
      },
      select: { id: true },
    });
    if (!commandePayee) return { type: "invalide" as const };

    const maintenant = new Date();
    const miseAJour = await tx.ticket.updateMany({
      where: { id: billet.id, status: "VALID", checkedInAt: null },
      data: {
        status: "USED",
        checkedInAt: maintenant,
        checkedInBy: session.user.id,
      },
    });

    if (miseAJour.count === 1) {
      await tx.auditLog.create({
        data: {
          actorId: session.user.id,
          action: "TICKET_CHECKED_IN",
          entityType: "Ticket",
          entityId: billet.id,
          metadata: { eventId, ticketType: billet.ticketType.name },
        },
      });
      return { type: "valide" as const, ticketId: billet.id, ticketType: billet.ticketType.name, checkedInAt: maintenant };
    }

    const etatActuel = await tx.ticket.findUnique({
      where: { id: billet.id },
      select: { status: true, checkedInAt: true },
    });

    return etatActuel?.status === "USED"
      ? { type: "deja_utilise" as const, checkedInAt: etatActuel.checkedInAt }
      : { type: "invalide" as const };
  }, { isolationLevel: "Serializable" });

  if (resultat.type === "valide") {
    reponse.setHeader("Cache-Control", "no-store");
    return repondreSucces(reponse, {
      valide: true,
      message: "Billet validé.",
      ticketId: resultat.ticketId,
      typeBillet: resultat.ticketType,
      controleLe: resultat.checkedInAt,
    });
  }

  if (resultat.type === "deja_utilise") {
    reponse.setHeader("Cache-Control", "no-store");
    return repondreErreur(
      reponse,
      "BILLET_DEJA_UTILISE",
      "Ce billet a déjà été contrôlé.",
      409,
    );
  }

  reponse.setHeader("Cache-Control", "no-store");
  return repondreErreur(
    reponse,
    "BILLET_INVALIDE",
    "Billet inconnu, annulé, remboursé ou non valide.",
    404,
  );
}


const schemaControleTelephone = z.object({
  eventId: z.string().trim().min(1).max(128),
  phone: z.string().trim().min(1).max(32),
  action: z.enum(["LOOKUP", "CHECK_IN"]).default("LOOKUP"),
  ticketId: z.string().trim().min(1).max(128).optional(),
}).strict();

function variantesTelephone(valeur: string): string[] {
  let chiffres = valeur.trim().replace(/\\D/g, "");
  if (chiffres.startsWith("00")) chiffres = chiffres.slice(2);
  if (!chiffres) return [];
  const variantes = new Set<string>([`+${chiffres}`, chiffres, `00${chiffres}`]);
  if (chiffres.length === 9) {
    variantes.add(`+221${chiffres}`);
    variantes.add(`221${chiffres}`);
  }
  if (chiffres.startsWith("221") && chiffres.length === 12) variantes.add(chiffres.slice(3));
  return [...variantes];
}

function filtreContact(variantes: string[]) {
  return {
    OR: [
      { customer: { is: { phoneE164: { in: variantes } } } },
      { user: { is: { phoneE164: { in: variantes } } } },
    ],
  };
}

/** Recherche ou contrôle un billet à partir du numéro d'achat. */
export async function controlerBilletParTelephone(requete: Request, reponse: Response) {
  const session = reponse.locals.session as SessionUtilisateur | null | undefined;
  if (!session?.user) {
    return repondreErreur(reponse, "AUTHENTIFICATION_REQUISE", "Authentification requise.", 401);
  }

  const validation = schemaControleTelephone.safeParse(requete.body);
  if (!validation.success) {
    return repondreErreur(reponse, "DONNEES_CONTROLE_INVALIDES", "Événement ou numéro de téléphone invalide.", 400);
  }

  const { eventId, phone, action, ticketId } = validation.data;
  const variantes = variantesTelephone(phone);
  if (!variantes.length || (action === "CHECK_IN" && !ticketId)) {
    return repondreErreur(reponse, "DONNEES_CONTROLE_INVALIDES", "Numéro ou billet invalide.", 400);
  }

  const autorise = await peutAccederEvenementPublie(session.user, eventId);
  if (!autorise) {
    return repondreErreur(reponse, "EVENEMENT_INTROUVABLE", "Événement introuvable ou inaccessible.", 404);
  }

  const contact = filtreContact(variantes);
  if (action === "LOOKUP") {
    const billets = await prisma.ticket.findMany({
      where: {
        ticketType: { eventId },
        order: {
          status: "PAID",
          payment: { is: { status: "SUCCEEDED" } },
          ...contact,
        },
      },
      select: {
        id: true,
        status: true,
        checkedInAt: true,
        createdAt: true,
        ticketType: { select: { name: true } },
        order: {
          select: {
            reference: true,
            customer: { select: { fullName: true } },
            user: { select: { fullName: true } },
          },
        },
      },
      orderBy: { createdAt: "asc" },
      take: 50,
    });

    reponse.setHeader("Cache-Control", "no-store");
    return repondreSucces(reponse, {
      billets: billets.map((billet) => ({
        id: billet.id,
        statut: billet.status,
        controleLe: billet.checkedInAt,
        typeBillet: billet.ticketType.name,
        reference: billet.order.reference,
        nomAcheteur: billet.order.customer?.fullName || billet.order.user?.fullName || "Acheteur",
      })),
      total: billets.length,
    });
  }

  const resultat = await prisma.$transaction(async (tx) => {
    const billet = await tx.ticket.findFirst({
      where: {
        id: ticketId,
        ticketType: { eventId },
        order: {
          status: "PAID",
          payment: { is: { status: "SUCCEEDED" } },
          ...contact,
        },
      },
      select: { id: true, orderId: true, status: true, checkedInAt: true },
    });
    if (!billet) return { type: "invalide" as const };

    await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "Order" WHERE "id" = ${billet.orderId} FOR UPDATE
    `;
    const maintenant = new Date();
    const miseAJour = await tx.ticket.updateMany({
      where: { id: billet.id, status: "VALID", checkedInAt: null },
      data: { status: "USED", checkedInAt: maintenant, checkedInBy: session.user.id },
    });
    if (miseAJour.count === 1) {
      await tx.auditLog.create({
        data: {
          actorId: session.user.id,
          action: "TICKET_CHECKED_IN_BY_PHONE",
          entityType: "Ticket",
          entityId: billet.id,
          metadata: { eventId },
        },
      });
      return { type: "valide" as const, controleLe: maintenant };
    }
    const actuel = await tx.ticket.findUnique({
      where: { id: billet.id },
      select: { status: true, checkedInAt: true },
    });
    return actuel?.status === "USED"
      ? { type: "deja_utilise" as const, controleLe: actuel.checkedInAt }
      : { type: "invalide" as const };
  }, { isolationLevel: "Serializable" });

  reponse.setHeader("Cache-Control", "no-store");
  if (resultat.type === "valide") {
    return repondreSucces(reponse, { valide: true, message: "Billet contrôlé avec succès.", controleLe: resultat.controleLe });
  }
  if (resultat.type === "deja_utilise") {
    return repondreErreur(reponse, "BILLET_DEJA_UTILISE", "Ce billet a déjà été contrôlé.", 409);
  }
  return repondreErreur(reponse, "BILLET_INVALIDE", "Aucun billet valide correspondant à ce numéro pour cet événement.", 404);
}
