import type { Request, Response } from "express";
import { z } from "zod";
import { prisma } from "../configuration/base-donnees.js";
import { repondreErreur, repondreSucces } from "../vues/reponse-json.js";

const fraisSchema = z.object({
  currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/),
  amountPerTicket: z.number().int().min(0).max(1_000_000),
  active: z.boolean(),
}).strict();

export async function listerFraisPlateforme(_requete: Request, reponse: Response) {
  const settings = await prisma.platformFeeSetting.findMany({
    orderBy: { currency: "asc" },
  });
  reponse.setHeader("Cache-Control", "no-store, private");
  return repondreSucces(reponse, { settings });
}

export async function modifierFraisPlateforme(requete: Request, reponse: Response) {
  const validation = fraisSchema.safeParse(requete.body);
  if (!validation.success) {
    return repondreErreur(
      reponse,
      "CONFIGURATION_FRAIS_INVALIDE",
      "Devise ISO à 3 lettres, commission entière entre 0 et 1 000 000 et statut actif requis.",
      400,
    );
  }

  const administrateurId = reponse.locals.administrateurId as string | undefined;
  if (!administrateurId) {
    return repondreErreur(reponse, "ADMIN_INTROUVABLE", "Compte administrateur introuvable.", 403);
  }

  const { currency, amountPerTicket, active } = validation.data;
  const setting = await prisma.$transaction(async (tx) => {
    const saved = await tx.platformFeeSetting.upsert({
      where: { currency },
      create: { currency, amountPerTicket, active },
      update: { amountPerTicket, active },
    });
    await tx.auditLog.create({
      data: {
        actorId: administrateurId,
        action: "PLATFORM_FEE_SETTING_UPDATED",
        entityType: "PlatformFeeSetting",
        entityId: saved.id,
        metadata: { currency, amountPerTicket, active },
      },
    });
    return saved;
  });

  return repondreSucces(reponse, { setting });
}
