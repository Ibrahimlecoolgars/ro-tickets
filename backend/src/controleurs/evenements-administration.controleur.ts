import type { Request, Response } from "express";
import { z } from "zod";
import { prisma } from "../configuration/base-donnees.js";
import { repondreErreur, repondreSucces } from "../vues/reponse-json.js";

const decisionSchema = z.object({
  action: z.enum(["APPROVE", "REJECT"]),
  reason: z.string().trim().max(1000).optional(),
}).strict();

export async function listerEvenementsAExaminer(_requete: Request, reponse: Response) {
  const [events, pending, approved, rejected] = await Promise.all([
    prisma.event.findMany({
      where: { status: "PENDING_REVIEW" },
      include: {
        ticketTypes: true,
        organizer: { select: { fullName: true, email: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.event.count({ where: { status: "PENDING_REVIEW" } }),
    prisma.event.count({ where: { status: "PUBLISHED" } }),
    prisma.event.count({ where: { status: "REJECTED" } }),
  ]);

  reponse.setHeader("Cache-Control", "no-store, private");
  return repondreSucces(reponse, { events, stats: { pending, approved, rejected } });
}

export async function examinerEvenement(requete: Request, reponse: Response) {
  const id = z.string().trim().min(1).max(128).safeParse(requete.params.id);
  const validation = decisionSchema.safeParse(requete.body);
  if (!id.success || !validation.success) {
    return repondreErreur(reponse, "REQUETE_INVALIDE", "Identifiant ou décision invalide.", 400);
  }

  const { action } = validation.data;
  const reason = validation.data.reason ?? "";
  if (action === "REJECT" && !reason) {
    return repondreErreur(reponse, "MOTIF_REFUS_REQUIS", "Le motif du refus est obligatoire.", 400);
  }

  const administrateurId = reponse.locals.administrateurId as string | undefined;
  if (!administrateurId) {
    return repondreErreur(reponse, "ADMIN_INTROUVABLE", "Compte administrateur introuvable.", 403);
  }

  const event = await prisma.$transaction(async (tx) => {
    const updated = await tx.event.updateMany({
      where: { id: id.data, status: "PENDING_REVIEW" },
      data: {
        status: action === "APPROVE" ? "PUBLISHED" : "REJECTED",
        rejectionReason: action === "REJECT" ? reason : null,
        reviewedAt: new Date(),
        reviewedBy: administrateurId,
      },
    });

    if (updated.count !== 1) return null;

    await tx.auditLog.create({
      data: {
        actorId: administrateurId,
        action: action === "APPROVE" ? "EVENT_APPROVED" : "EVENT_REJECTED",
        entityType: "Event",
        entityId: id.data,
        ...(action === "REJECT" ? { metadata: { reason } } : {}),
      },
    });

    return tx.event.findUnique({ where: { id: id.data } });
  });

  if (!event) {
    return repondreErreur(reponse, "EVENEMENT_DEJA_EXAMINE", "Événement introuvable ou déjà examiné.", 409);
  }

  return repondreSucces(reponse, {
    message: action === "APPROVE" ? "Événement approuvé." : "Événement refusé.",
    event,
  });
}
