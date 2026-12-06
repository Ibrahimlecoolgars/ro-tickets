import { randomBytes } from "node:crypto";
import type { Request, Response } from "express";
import { z } from "zod";
import { prisma } from "../configuration/base-donnees.js";
import { repondreErreur, repondreSucces } from "../vues/reponse-json.js";

type SessionUtilisateur = { user: { id: string; role?: string } };

function sessionCourante(reponse: Response): SessionUtilisateur | null {
  return (reponse.locals.session as SessionUtilisateur | null | undefined) ?? null;
}

async function evenementAccessible(eventId: string, session: SessionUtilisateur) {
  return prisma.event.findFirst({
    where: {
      id: eventId,
      ...(session.user.role === "ADMIN" ? {} : { organizerId: session.user.id }),
    },
    select: { id: true, title: true, slug: true, currency: true },
  });
}

const creationSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()).optional().or(z.literal("")),
  phoneE164: z.string().trim().regex(/^\+[1-9]\d{7,14}$/).optional().or(z.literal("")),
  commissionRateBps: z.number().int().min(0).max(10000),
}).strict();

const retraitSchema = z.object({ ambassadorId: z.string().trim().min(1).max(128) }).strict();

export async function listerAmbassadeursEvenement(requete: Request, reponse: Response) {
  const session = sessionCourante(reponse);
  if (!session) return repondreErreur(reponse, "AUTHENTIFICATION_REQUISE", "Authentification requise.", 401);

  const eventId = z.string().trim().min(1).max(128).safeParse(requete.params.eventId);
  if (!eventId.success) return repondreErreur(reponse, "EVENEMENT_INTROUVABLE", "Événement introuvable.", 404);
  const evenement = await evenementAccessible(eventId.data, session);
  if (!evenement) return repondreErreur(reponse, "EVENEMENT_INTROUVABLE", "Événement introuvable.", 404);

  const [ambassadeurs, commissions, commandesPayees] = await Promise.all([
    prisma.eventAmbassador.findMany({
      where: { eventId: evenement.id },
      select: {
        id: true, name: true, email: true, phoneE164: true, referralCode: true,
        commissionRateBps: true, status: true, createdAt: true, revokedAt: true,
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.ambassadorCommission.groupBy({
      by: ["ambassadorId", "status"],
      where: { eventId: evenement.id },
      _sum: { amount: true },
      _count: { _all: true },
    }),
    prisma.order.groupBy({
      by: ["ambassadorId"],
      where: {
        ambassadorId: { not: null },
        status: "PAID",
        items: { some: { ticketType: { eventId: evenement.id } } },
      },
      _count: { _all: true },
    }),
  ]);

  const indicateurs = new Map<string, { accrued: number; paid: number; orders: number }>();
  for (const ligne of commissions) {
    const total = indicateurs.get(ligne.ambassadorId) ?? { accrued: 0, paid: 0, orders: 0 };
    const montant = ligne._sum.amount ?? 0;
    if (ligne.status !== "VOID") total.accrued += montant;
    if (ligne.status === "PAID") total.paid += montant;
    indicateurs.set(ligne.ambassadorId, total);
  }
  for (const ligne of commandesPayees) {
    if (!ligne.ambassadorId) continue;
    const total = indicateurs.get(ligne.ambassadorId) ?? { accrued: 0, paid: 0, orders: 0 };
    total.orders = ligne._count._all;
    indicateurs.set(ligne.ambassadorId, total);
  }

  reponse.setHeader("Cache-Control", "no-store, private");
  return repondreSucces(reponse, {
    evenement,
    ambassadeurs: ambassadeurs.map((ambassadeur) => ({
      ...ambassadeur,
      createdAt: ambassadeur.createdAt.toISOString(),
      revokedAt: ambassadeur.revokedAt?.toISOString() ?? null,
      indicateurs: indicateurs.get(ambassadeur.id) ?? { accrued: 0, paid: 0, orders: 0 },
      referralPath: `/events/${evenement.slug}?ref=${encodeURIComponent(ambassadeur.referralCode)}`,
    })),
  });
}

export async function ajouterAmbassadeurEvenement(requete: Request, reponse: Response) {
  const session = sessionCourante(reponse);
  if (!session) return repondreErreur(reponse, "AUTHENTIFICATION_REQUISE", "Authentification requise.", 401);

  const eventId = z.string().trim().min(1).max(128).safeParse(requete.params.eventId);
  if (!eventId.success) return repondreErreur(reponse, "EVENEMENT_INTROUVABLE", "Événement introuvable.", 404);
  const evenement = await evenementAccessible(eventId.data, session);
  if (!evenement) return repondreErreur(reponse, "EVENEMENT_INTROUVABLE", "Événement introuvable.", 404);

  const validation = creationSchema.safeParse(requete.body);
  if (!validation.success) {
    return repondreErreur(reponse, "AMBASSADEUR_INVALIDE", "Vérifie le nom, les coordonnées et le taux de commission (0 à 100 %).", 400);
  }
  const donnees = validation.data;

  for (let tentative = 0; tentative < 3; tentative += 1) {
    const referralCode = `RO${randomBytes(5).toString("hex").toUpperCase()}`;
    try {
      const ambassadeur = await prisma.$transaction(async (transaction) => {
        const cree = await transaction.eventAmbassador.create({
          data: {
            eventId: evenement.id,
            createdById: session.user.id,
            name: donnees.name,
            email: donnees.email || null,
            phoneE164: donnees.phoneE164 || null,
            referralCode,
            commissionRateBps: donnees.commissionRateBps,
          },
          select: {
            id: true, name: true, email: true, phoneE164: true, referralCode: true,
            commissionRateBps: true, status: true, createdAt: true,
          },
        });
        await transaction.auditLog.create({
          data: {
            actorId: session.user.id,
            action: "EVENT_AMBASSADOR_CREATED",
            entityType: "EventAmbassador",
            entityId: cree.id,
            metadata: { eventId: evenement.id, commissionRateBps: donnees.commissionRateBps },
          },
        });
        return cree;
      });
      return repondreSucces(reponse, {
        ambassadeur: {
          ...ambassadeur,
          createdAt: ambassadeur.createdAt.toISOString(),
          referralPath: `/events/${evenement.slug}?ref=${encodeURIComponent(ambassadeur.referralCode)}`,
        },
      }, 201);
    } catch (erreur) {
      const code = erreur && typeof erreur === "object" && "code" in erreur
        ? (erreur as { code?: unknown }).code
        : undefined;
      if (code !== "P2002" || tentative === 2) {
        throw erreur;
      }
    }
  }
  return repondreErreur(reponse, "CODE_PARRAINAGE_INDISPONIBLE", "Impossible de générer un code de parrainage. Réessaie.", 503);
}

export async function retirerAmbassadeurEvenement(requete: Request, reponse: Response) {
  const session = sessionCourante(reponse);
  if (!session) return repondreErreur(reponse, "AUTHENTIFICATION_REQUISE", "Authentification requise.", 401);

  const eventId = z.string().trim().min(1).max(128).safeParse(requete.params.eventId);
  if (!eventId.success) return repondreErreur(reponse, "EVENEMENT_INTROUVABLE", "Événement introuvable.", 404);
  const evenement = await evenementAccessible(eventId.data, session);
  if (!evenement) return repondreErreur(reponse, "EVENEMENT_INTROUVABLE", "Événement introuvable.", 404);

  const validation = retraitSchema.safeParse(requete.body);
  if (!validation.success) return repondreErreur(reponse, "AMBASSADEUR_INVALIDE", "Ambassadeur invalide.", 400);

  const resultat = await prisma.$transaction(async (transaction) => {
    const miseAJour = await transaction.eventAmbassador.updateMany({
      where: { id: validation.data.ambassadorId, eventId: evenement.id, status: "ACTIVE" },
      data: { status: "REVOKED", revokedAt: new Date() },
    });
    if (miseAJour.count > 0) {
      await transaction.auditLog.create({
        data: {
          actorId: session.user.id,
          action: "EVENT_AMBASSADOR_REVOKED",
          entityType: "EventAmbassador",
          entityId: validation.data.ambassadorId,
          metadata: { eventId: evenement.id },
        },
      });
    }
    return miseAJour.count;
  });

  if (!resultat) return repondreErreur(reponse, "AMBASSADEUR_INTROUVABLE", "Ambassadeur actif introuvable.", 404);
  return repondreSucces(reponse, { ok: true });
}
