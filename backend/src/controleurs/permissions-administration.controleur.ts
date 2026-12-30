import { AdminPermissionCode } from "@prisma/client";
import type { Request, Response } from "express";
import { z } from "zod";
import { prisma } from "../configuration/base-donnees.js";
import { repondreErreur, repondreSucces } from "../vues/reponse-json.js";

const permissionsValides = new Set<string>(Object.values(AdminPermissionCode));
const permissionsDelegables = new Set<string>(Object.values(AdminPermissionCode).filter((permission) => permission !== AdminPermissionCode.REFUNDS_MANAGE));
const attributionSchema = z.object({
  userId: z.string().trim().min(1).max(128),
  permission: z.string().refine((value) => permissionsDelegables.has(value)),
}).strict();
const revocationSchema = z.object({
  userId: z.string().trim().min(1).max(128),
  permission: z.string().refine((value) => permissionsValides.has(value)),
}).strict();

export async function listerPermissionsAdministrateurs(_requete: Request, reponse: Response) {
  const admins = await prisma.user.findMany({
    where: { role: "ADMIN" },
    select: {
      id: true,
      fullName: true,
      email: true,
      isSuperAdmin: true,
      adminPermissions: {
        where: { revokedAt: null },
        select: { permission: true, createdAt: true },
      },
    },
    orderBy: { createdAt: "asc" },
  });
  reponse.setHeader("Cache-Control", "no-store, private");
  return repondreSucces(reponse, { admins });
}

export async function attribuerPermissionAdministrateur(requete: Request, reponse: Response) {
  const validation = attributionSchema.safeParse(requete.body);
  const administrateurId = reponse.locals.administrateurId as string | undefined;
  if (!validation.success) {
    return repondreErreur(reponse, "ATTRIBUTION_INVALIDE", "Utilisateur ou permission invalide.", 400);
  }
  if (!administrateurId) {
    return repondreErreur(reponse, "SUPER_ADMIN_REQUIS", "Cette opération est réservée au SUPER ADMIN.", 403);
  }

  const { userId, permission } = validation.data;
  const cible = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true, isSuperAdmin: true },
  });
  if (!cible || cible.role !== "ADMIN" || cible.isSuperAdmin) {
    return repondreErreur(reponse, "ADMIN_DELEGUE_REQUIS", "La permission ne peut être attribuée qu'à un administrateur délégué.", 400);
  }

  const resultat = await prisma.$transaction(async (tx) => {
    const grant = await tx.adminPermission.upsert({
      where: {
        userId_permission: {
          userId,
          permission: permission as keyof typeof AdminPermissionCode,
        },
      },
      create: {
        userId,
        permission: permission as keyof typeof AdminPermissionCode,
        grantedById: administrateurId,
      },
      update: { revokedAt: null, grantedById: administrateurId },
    });
    await tx.auditLog.create({
      data: {
        actorId: administrateurId,
        action: "ADMIN_PERMISSION_GRANTED",
        entityType: "User",
        entityId: userId,
        metadata: { permission },
      },
    });
    return grant;
  });
  return repondreSucces(reponse, { permission: resultat.permission }, 201);
}

export async function revoquerPermissionAdministrateur(requete: Request, reponse: Response) {
  const validation = revocationSchema.safeParse(requete.body);
  const administrateurId = reponse.locals.administrateurId as string | undefined;
  if (!validation.success) {
    return repondreErreur(reponse, "ATTRIBUTION_INVALIDE", "Utilisateur ou permission invalide.", 400);
  }
  if (!administrateurId) {
    return repondreErreur(reponse, "SUPER_ADMIN_REQUIS", "Cette opération est réservée au SUPER ADMIN.", 403);
  }

  const { userId, permission } = validation.data;
  const revoked = await prisma.$transaction(async (tx) => {
    const resultat = await tx.adminPermission.updateMany({
      where: {
        userId,
        permission: permission as keyof typeof AdminPermissionCode,
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });
    if (resultat.count) {
      await tx.auditLog.create({
        data: {
          actorId: administrateurId,
          action: "ADMIN_PERMISSION_REVOKED",
          entityType: "User",
          entityId: userId,
          metadata: { permission },
        },
      });
    }
    return resultat.count;
  });
  return repondreSucces(reponse, { revoked });
}
