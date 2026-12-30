import { createHash, randomBytes } from "node:crypto";
import type { Request, Response } from "express";
import { z } from "zod";
import { prisma } from "../configuration/base-donnees.js";
import { repondreErreur, repondreSucces } from "../vues/reponse-json.js";

type Utilisateur = { id: string; role?: string };
type Session = { user: Utilisateur };
const schemaCreationAppareil = z.object({
  eventId: z.string().trim().min(1).max(128),
  label: z.string().trim().min(1).max(80),
}).strict();
const TAILLE_PAGE_MANIFESTE = 1000;
const DUREE_MANIFESTE_MS = 24 * 60 * 60 * 1000;

async function peutAccederEvenementPublie(user: Utilisateur, eventId: string) {
  if (user.role === "ADMIN") {
    return Boolean(await prisma.event.findFirst({ where: { id: eventId, status: "PUBLISHED" }, select: { id: true } }));
  }
  if (user.role === "ORGANIZER") {
    return Boolean(await prisma.event.findFirst({ where: { id: eventId, organizerId: user.id, status: "PUBLISHED" }, select: { id: true } }));
  }
  if (user.role === "SCANNER") {
    return Boolean(await prisma.eventAgent.findFirst({
      where: { eventId, userId: user.id, revokedAt: null, event: { status: "PUBLISHED" } },
      select: { id: true },
    }));
  }
  return false;
}

function sessionCourante(reponse: Response): Session | null {
  return (reponse.locals.session as Session | null | undefined) ?? null;
}

/** Liste les appareils actifs appartenant à l'utilisateur connecté. */
export async function listerAppareilsHorsLigne(_requete: Request, reponse: Response) {
  const session = sessionCourante(reponse);
  if (!session) return repondreErreur(reponse, "AUTHENTIFICATION_REQUISE", "Authentification requise.", 401);
  const appareils = await prisma.offlineDevice.findMany({
    where: { userId: session.user.id, revokedAt: null },
    select: { id: true, eventId: true, label: true, lastSyncAt: true, createdAt: true },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  reponse.setHeader("Cache-Control", "no-store, private");
  return repondreSucces(reponse, { devices: appareils.map((appareil) => ({
    ...appareil,
    lastSyncAt: appareil.lastSyncAt?.toISOString() ?? null,
    createdAt: appareil.createdAt.toISOString(),
  })) });
}

/** Crée un appareil et ne révèle sa clé secrète qu'une seule fois. */
export async function creerAppareilHorsLigne(requete: Request, reponse: Response) {
  const session = sessionCourante(reponse);
  if (!session) return repondreErreur(reponse, "AUTHENTIFICATION_REQUISE", "Authentification requise.", 401);
  const validation = schemaCreationAppareil.safeParse(requete.body);
  if (!validation.success) return repondreErreur(reponse, "APPAREIL_INVALIDE", "Événement ou nom d’appareil invalide.", 400);
  const { eventId, label } = validation.data;
  if (!(await peutAccederEvenementPublie(session.user, eventId))) {
    return repondreErreur(reponse, "EVENEMENT_INTROUVABLE", "Événement introuvable ou inaccessible.", 404);
  }

  const deviceKey = randomBytes(32).toString("base64url");
  const deviceKeyHash = createHash("sha256").update(deviceKey, "utf8").digest("hex");
  let appareil: { id: string; eventId: string | null; label: string; createdAt: Date } | null = null;

  // Le comptage et la création sont sérialisés : deux demandes simultanées ne
  // peuvent pas dépasser la limite de dix appareils actifs.
  for (let tentative = 0; tentative < 3; tentative += 1) {
    try {
      appareil = await prisma.$transaction(async (tx) => {
        const appareilsActifs = await tx.offlineDevice.count({
          where: { userId: session.user.id, revokedAt: null },
        });
        if (appareilsActifs >= 10) return null;

        const cree = await tx.offlineDevice.create({
          data: { deviceKeyHash, userId: session.user.id, eventId, label },
          select: { id: true, eventId: true, label: true, createdAt: true },
        });
        await tx.auditLog.create({
          data: { actorId: session.user.id, action: "OFFLINE_DEVICE_CREATED", entityType: "OfflineDevice", entityId: cree.id, metadata: { eventId, label } },
        });
        return cree;
      }, { isolationLevel: "Serializable" });
      break;
    } catch (erreur) {
      const code = erreur && typeof erreur === "object" && "code" in erreur
        ? (erreur as { code?: unknown }).code : undefined;
      if (code !== "P2034" || tentative === 2) throw erreur;
    }
  }

  if (!appareil) {
    return repondreErreur(reponse, "LIMITE_APPAREILS_ATTEINTE", "Limite de 10 appareils actifs atteinte. Révoque un appareil inutilisé.", 409);
  }
  reponse.setHeader("Cache-Control", "no-store");
  return repondreSucces(reponse, {
    device: { ...appareil, createdAt: appareil.createdAt.toISOString() },
    deviceKey,
    warning: "La clé secrète ne sera affichée qu’une fois et sera conservée dans le stockage local de cet appareil.",
  }, 201);
}

/** Révoque uniquement un appareil actif appartenant à l'utilisateur connecté. */
export async function revoquerAppareilHorsLigne(requete: Request, reponse: Response) {
  const session = sessionCourante(reponse);
  if (!session) return repondreErreur(reponse, "AUTHENTIFICATION_REQUISE", "Authentification requise.", 401);
  const deviceId = typeof requete.params.deviceId === "string" ? requete.params.deviceId : "";
  if (!deviceId || deviceId.length > 128) return repondreErreur(reponse, "APPAREIL_INTROUVABLE", "Appareil introuvable.", 404);
  const appareil = await prisma.offlineDevice.findFirst({
    where: { id: deviceId, userId: session.user.id, revokedAt: null },
  });
  if (!appareil) return repondreErreur(reponse, "APPAREIL_INTROUVABLE", "Appareil introuvable.", 404);
  const revoked = await prisma.$transaction(async (tx) => {
    const changed = await tx.offlineDevice.updateMany({
      where: { id: appareil.id, userId: session.user.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (!changed.count) return false;
    await tx.auditLog.create({
      data: { actorId: session.user.id, action: "OFFLINE_DEVICE_REVOKED", entityType: "OfflineDevice", entityId: appareil.id, metadata: { eventId: appareil.eventId } },
    });
    return true;
  });
  if (!revoked) return repondreErreur(reponse, "APPAREIL_DEJA_REVOQUE", "Appareil déjà révoqué.", 409);
  return repondreSucces(reponse, { ok: true });
}

/** Télécharge un manifeste paginé de hashes, jamais les codes QR bruts. */
export async function telechargerManifesteHorsLigne(requete: Request, reponse: Response) {
  const session = sessionCourante(reponse);
  if (!session) return repondreErreur(reponse, "AUTHENTIFICATION_REQUISE", "Authentification requise.", 401);
  const eventId = typeof requete.query.eventId === "string" ? requete.query.eventId.trim() : "";
  const cursor = typeof requete.query.cursor === "string" ? requete.query.cursor.trim() : "";
  const rawKey = requete.header("x-ro-device-key") ?? "";
  if (!eventId || cursor.length > 64 || !/^[A-Za-z0-9_-]{40,60}$/.test(rawKey)) {
    return repondreErreur(reponse, "MANIFESTE_INVALIDE", "Appareil, événement ou curseur invalide.", 400);
  }
  const deviceKeyHash = createHash("sha256").update(rawKey, "utf8").digest("hex");
  const appareil = await prisma.offlineDevice.findUnique({ where: { deviceKeyHash } });
  if (!appareil || appareil.userId !== session.user.id || appareil.eventId !== eventId || appareil.revokedAt) {
    return repondreErreur(reponse, "APPAREIL_NON_AUTORISE", "Appareil révoqué ou non autorisé pour cet événement.", 403);
  }
  if (!(await peutAccederEvenementPublie(session.user, eventId))) {
    return repondreErreur(reponse, "EVENEMENT_INTROUVABLE", "Événement introuvable ou inaccessible.", 404);
  }
  const evenement = await prisma.event.findUnique({ where: { id: eventId }, select: { id: true, title: true } });
  if (!evenement) return repondreErreur(reponse, "EVENEMENT_INTROUVABLE", "Événement introuvable.", 404);

  const maintenant = new Date();
  const manifeste = await prisma.$transaction(async (tx) => {
    // Hold the device row while generating the manifest so revocation cannot
    // race with delivery of a fresh offline credential set.
    const verrou = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "OfflineDevice"
      WHERE "id" = ${appareil.id}
        AND "userId" = ${session.user.id}
        AND "eventId" = ${eventId}
        AND "revokedAt" IS NULL
      FOR UPDATE
    `;
    if (!verrou.length) return null;

    const lignes = await tx.ticket.findMany({
      where: {
        status: "VALID",
        ...(cursor ? { id: { gt: cursor } } : {}),
        ticketType: { eventId },
        order: { status: "PAID", payment: { is: { status: "SUCCEEDED" } } },
      },
      select: { id: true, codeHash: true },
      orderBy: { id: "asc" },
      take: TAILLE_PAGE_MANIFESTE + 1,
    });
    const page = lignes.slice(0, TAILLE_PAGE_MANIFESTE);
    await tx.offlineDevice.update({ where: { id: appareil.id }, data: { lastSyncAt: maintenant } });
    return {
      deviceId: appareil.id,
      eventId,
      eventTitle: evenement.title,
      generatedAt: maintenant.toISOString(),
      expiresAt: new Date(maintenant.getTime() + DUREE_MANIFESTE_MS).toISOString(),
      tickets: page.map((billet) => billet.codeHash),
      nextCursor: lignes.length > TAILLE_PAGE_MANIFESTE ? page[page.length - 1]?.id ?? null : null,
    };
  }, { isolationLevel: "ReadCommitted" });
  if (!manifeste) return repondreErreur(reponse, "APPAREIL_NON_AUTORISE", "Appareil révoqué pendant la préparation du manifeste.", 403);
  reponse.setHeader("Cache-Control", "no-store, private");
  return repondreSucces(reponse, manifeste);
}
