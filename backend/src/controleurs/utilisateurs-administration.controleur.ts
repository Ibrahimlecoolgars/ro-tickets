import type { Request, Response } from "express";
import { z } from "zod";
import { prisma } from "../configuration/base-donnees.js";
import { repondreErreur, repondreSucces } from "../vues/reponse-json.js";

const rechercheSchema = z.string().trim().max(100).optional();
const roleSchema = z.object({
  role: z.enum(["CUSTOMER", "ORGANIZER", "SCANNER"]),
}).strict();

export async function rechercherUtilisateurs(_requete: Request, reponse: Response) {
  const recherche = rechercheSchema.safeParse(_requete.query.q);
  if (!recherche.success) {
    return repondreErreur(reponse, "RECHERCHE_INVALIDE", "Le terme de recherche ne peut dépasser 100 caractères.", 400);
  }
  const terme = recherche.data ?? "";
  const users = await prisma.user.findMany({
    where: terme ? {
      OR: [
        { email: { contains: terme, mode: "insensitive" } },
        { fullName: { contains: terme, mode: "insensitive" } },
      ],
    } : {},
    select: { id: true, email: true, fullName: true, role: true, createdAt: true },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  reponse.setHeader("Cache-Control", "no-store, private");
  return repondreSucces(reponse, {
    users: users.map((user) => ({ ...user, createdAt: user.createdAt.toISOString() })),
  });
}

export async function modifierRoleUtilisateur(requete: Request, reponse: Response) {
  const userId = z.string().trim().min(1).max(128).safeParse(requete.params.userId);
  const validation = roleSchema.safeParse(requete.body);
  const administrateurId = reponse.locals.administrateurId as string | undefined;
  if (!userId.success || !validation.success) {
    return repondreErreur(reponse, "REQUETE_INVALIDE", "Utilisateur ou rôle invalide.", 400);
  }
  if (!administrateurId) {
    return repondreErreur(reponse, "ADMIN_INTROUVABLE", "Compte administrateur introuvable.", 403);
  }
  if (userId.data === administrateurId) {
    return repondreErreur(reponse, "MODIFICATION_PROPRE_ROLE_INTERDITE", "Impossible de modifier ton propre rôle.", 400);
  }

  const current = await prisma.user.findUnique({
    where: { id: userId.data },
    select: { id: true, email: true, role: true },
  });
  if (!current) return repondreErreur(reponse, "UTILISATEUR_INTROUVABLE", "Utilisateur introuvable.", 404);
  if (current.role === "ADMIN") {
    return repondreErreur(reponse, "ROLE_ADMIN_PROTEGE", "Les comptes ADMIN sont protégés contre les changements de rôle depuis l’application.", 403);
  }
  if (current.role === validation.data.role) {
    return repondreSucces(reponse, { user: current, unchanged: true });
  }

  const updated = await prisma.$transaction(async (tx) => {
    const user = await tx.user.update({
      where: { id: userId.data },
      data: { role: validation.data.role },
      select: { id: true, email: true, role: true },
    });
    const maintenant = new Date();
    await tx.eventAgent.updateMany({
      where: { userId: userId.data, revokedAt: null },
      data: { revokedAt: maintenant },
    });
    await tx.offlineDevice.updateMany({
      where: { userId: userId.data, revokedAt: null },
      data: { revokedAt: maintenant },
    });
    await tx.session.deleteMany({ where: { userId: userId.data } });
    await tx.auditLog.create({
      data: {
        actorId: administrateurId,
        action: "USER_ROLE_CHANGED",
        entityType: "User",
        entityId: userId.data,
        metadata: { previousRole: current.role, newRole: validation.data.role },
      },
    });
    return user;
  });

  return repondreSucces(reponse, { user: updated, requiresSignIn: true });
}
