import type { Request, Response } from "express";
import { z } from "zod";
import { prisma } from "../configuration/base-donnees.js";
import { repondreErreur, repondreSucces } from "../vues/reponse-json.js";

type SessionUtilisateur = { user: { id: string; role?: string } };

function sessionCourante(reponse: Response): SessionUtilisateur | null {
  return (reponse.locals.session as SessionUtilisateur | null | undefined) ?? null;
}

const emailSchema = z.string().trim().email().max(254).transform((value) => value.toLowerCase());
const ajoutAgentSchema = z.object({ email: emailSchema }).strict();
const retraitAgentSchema = z.object({ userId: z.string().trim().min(1).max(128) }).strict();

async function evenementAccessible(eventId: string, session: SessionUtilisateur) {
  return prisma.event.findFirst({
    where: {
      id: eventId,
      ...(session.user.role === "ADMIN" ? {} : { organizerId: session.user.id }),
    },
    select: { id: true, title: true },
  });
}

export async function listerAgentsEvenement(requete: Request, reponse: Response) {
  const session = sessionCourante(reponse);
  if (!session) return repondreErreur(reponse, "AUTHENTIFICATION_REQUISE", "Authentification requise.", 401);

  const eventId = z.string().trim().min(1).max(128).safeParse(requete.params.eventId);
  if (!eventId.success) return repondreErreur(reponse, "EVENEMENT_INTROUVABLE", "Événement introuvable.", 404);
  const evenement = await evenementAccessible(eventId.data, session);
  if (!evenement) return repondreErreur(reponse, "EVENEMENT_INTROUVABLE", "Événement introuvable.", 404);

  const agents = await prisma.eventAgent.findMany({
    where: { eventId: evenement.id, revokedAt: null },
    select: {
      id: true,
      createdAt: true,
      user: { select: { id: true, email: true, fullName: true, role: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  reponse.setHeader("Cache-Control", "no-store, private");
  return repondreSucces(reponse, {
    evenement,
    agents: agents.map((agent) => ({ ...agent, createdAt: agent.createdAt.toISOString() })),
  });
}

export async function ajouterAgentEvenement(requete: Request, reponse: Response) {
  const session = sessionCourante(reponse);
  if (!session) return repondreErreur(reponse, "AUTHENTIFICATION_REQUISE", "Authentification requise.", 401);

  const eventId = z.string().trim().min(1).max(128).safeParse(requete.params.eventId);
  if (!eventId.success) return repondreErreur(reponse, "EVENEMENT_INTROUVABLE", "Événement introuvable.", 404);
  const evenement = await evenementAccessible(eventId.data, session);
  if (!evenement) return repondreErreur(reponse, "EVENEMENT_INTROUVABLE", "Événement introuvable.", 404);

  const validation = ajoutAgentSchema.safeParse(requete.body);
  if (!validation.success) return repondreErreur(reponse, "EMAIL_INVALIDE", "Adresse e-mail invalide.", 400);

  const utilisateur = await prisma.user.findUnique({
    where: { email: validation.data.email },
    select: { id: true, email: true, fullName: true, role: true },
  });
  if (!utilisateur || utilisateur.role !== "SCANNER") {
    return repondreErreur(reponse, "CONTROLEUR_INTROUVABLE", "Compte contrôleur introuvable. Un administrateur doit d’abord attribuer le rôle SCANNER.", 404);
  }
  if (utilisateur.id === session.user.id) {
    return repondreErreur(reponse, "AUTO_AFFECTATION_INTERDITE", "Tu ne peux pas t’affecter comme agent de ton propre événement.", 400);
  }

  const affectation = await prisma.$transaction(async (transaction) => {
    const agent = await transaction.eventAgent.upsert({
      where: { eventId_userId: { eventId: evenement.id, userId: utilisateur.id } },
      create: { eventId: evenement.id, userId: utilisateur.id, assignedBy: session.user.id },
      update: { assignedBy: session.user.id, revokedAt: null },
      select: { id: true, createdAt: true },
    });
    await transaction.auditLog.create({
      data: {
        actorId: session.user.id,
        action: "EVENT_SCANNER_ASSIGNED",
        entityType: "EventAgent",
        entityId: agent.id,
        metadata: { eventId: evenement.id, scannerUserId: utilisateur.id },
      },
    });
    return agent;
  });

  return repondreSucces(reponse, {
    agent: { ...affectation, createdAt: affectation.createdAt.toISOString(), user: utilisateur },
  }, 201);
}

export async function retirerAgentEvenement(requete: Request, reponse: Response) {
  const session = sessionCourante(reponse);
  if (!session) return repondreErreur(reponse, "AUTHENTIFICATION_REQUISE", "Authentification requise.", 401);

  const eventId = z.string().trim().min(1).max(128).safeParse(requete.params.eventId);
  if (!eventId.success) return repondreErreur(reponse, "EVENEMENT_INTROUVABLE", "Événement introuvable.", 404);
  const evenement = await evenementAccessible(eventId.data, session);
  if (!evenement) return repondreErreur(reponse, "EVENEMENT_INTROUVABLE", "Événement introuvable.", 404);

  const validation = retraitAgentSchema.safeParse(requete.body);
  if (!validation.success) return repondreErreur(reponse, "AGENT_INVALIDE", "Agent invalide.", 400);

  const affectation = await prisma.eventAgent.findFirst({
    where: { eventId: evenement.id, userId: validation.data.userId, revokedAt: null },
    select: { id: true, userId: true },
  });
  if (!affectation) return repondreErreur(reponse, "AGENT_INTROUVABLE", "Agent actif introuvable.", 404);

  await prisma.$transaction(async (transaction) => {
    const maintenant = new Date();
    await transaction.eventAgent.update({
      where: { id: affectation.id },
      data: { revokedAt: maintenant },
    });
    await transaction.offlineDevice.updateMany({
      where: { userId: affectation.userId, eventId: evenement.id, revokedAt: null },
      data: { revokedAt: maintenant },
    });
    await transaction.auditLog.create({
      data: {
        actorId: session.user.id,
        action: "EVENT_SCANNER_REVOKED",
        entityType: "EventAgent",
        entityId: affectation.id,
        metadata: { eventId: evenement.id, scannerUserId: affectation.userId },
      },
    });
  });

  return repondreSucces(reponse, { ok: true });
}
