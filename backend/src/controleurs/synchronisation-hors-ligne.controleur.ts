import { createHash } from "node:crypto";
import type { Request, Response } from "express";
import { validerLotSynchronisation } from "../services/validation-synchronisation-hors-ligne.js";
import { prisma } from "../configuration/base-donnees.js";
import { repondreErreur, repondreSucces } from "../vues/reponse-json.js";

type Utilisateur = { id: string; role?: string };
type Session = { user: Utilisateur };

type ResultatControleHorsLigne =
  | { status: "SYNCED"; code: null }
  | { status: "REJECTED"; code: string }
  | { status: "RETRY"; code: string };

function cleAppareilValide(value: string) {
  return /^[A-Za-z0-9_-]{40,60}$/.test(value);
}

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

function messageRejet(code: string | null) {
  if (code === "ALREADY_USED") return "Ce billet a déjà été contrôlé, possiblement sur un autre appareil.";
  if (code === "NOT_PAID") return "La commande n’est pas confirmée comme payée.";
  if (code === "NOT_VALID") return "Billet inconnu, annulé ou non valide pour cet événement.";
  if (code === "IDEMPOTENCY_CONFLICT") return "Cette clé d’opération a déjà été utilisée pour un autre contrôle.";
  if (code === "DEVICE_REVOKED") return "Cet appareil a été révoqué; les contrôles de ce lot ne sont pas acceptés.";
  return "Le contrôle n’a pas pu être confirmé.";
}

/** Synchronise les contrôles hors ligne avec idempotence par appareil et opération locale. */
export async function synchroniserControlesHorsLigne(requete: Request, reponse: Response) {
  const session = reponse.locals.session as Session | null | undefined;
  if (!session?.user) return repondreErreur(reponse, "AUTHENTIFICATION_REQUISE", "Authentification requise.", 401);

  const rawKey = requete.header("x-ro-device-key") ?? "";
  if (!cleAppareilValide(rawKey)) return repondreErreur(reponse, "CLE_APPAREIL_INVALIDE", "Clé d’appareil invalide.", 401);
  const deviceKeyHash = createHash("sha256").update(rawKey, "utf8").digest("hex");
  const device = await prisma.offlineDevice.findUnique({ where: { deviceKeyHash } });
  if (!device || device.userId !== session.user.id || device.revokedAt || !device.eventId) {
    return repondreErreur(reponse, "APPAREIL_NON_AUTORISE", "Appareil révoqué ou non autorisé.", 403);
  }
  if (!(await peutAccederEvenementPublie(session.user, device.eventId))) {
    return repondreErreur(reponse, "ACCES_EVENEMENT_RETIRE", "Événement non publié ou accès retiré; aucune opération synchronisée.", 409);
  }

  const validation = validerLotSynchronisation(requete.body, device.eventId);
  if (!validation.success) {
    return repondreErreur(reponse, "OPERATIONS_INVALIDES", "Liste d’opérations invalide ou données non autorisées.", 400);
  }

  const resultats = [];
  for (const operation of validation.operations) {
    try {
      let resultat: ResultatControleHorsLigne | null = null;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          resultat = await prisma.$transaction(async (tx) => {
        // Serialize each sync operation against device revocation. If revocation
        // wins the lock, this operation is rejected before any ticket is changed.
        const deviceLock = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id" FROM "OfflineDevice"
          WHERE "id" = ${device.id}
            AND "userId" = ${session.user.id}
            AND "eventId" = ${device.eventId}
            AND "revokedAt" IS NULL
          FOR UPDATE
        `;
        if (!deviceLock.length) return { status: "REJECTED" as const, code: "DEVICE_REVOKED" };

        const existing = await tx.offlineOperation.findUnique({
          where: { deviceKeyHash_localOperationId: { deviceKeyHash, localOperationId: operation.localOperationId } },
        });
        if (existing) {
          const priorPayload = existing.payload && typeof existing.payload === "object" && !Array.isArray(existing.payload)
            ? existing.payload as Record<string, unknown> : {};
          if (existing.operationType !== "CHECK_IN" || existing.eventId !== operation.eventId ||
              priorPayload.ticketCodeHash !== operation.payload.ticketCodeHash) {
            return { status: "REJECTED" as const, code: "IDEMPOTENCY_CONFLICT" };
          }
          if (existing.status === "SYNCED") return { status: "SYNCED" as const, code: null };
          if (existing.status === "REJECTED") return { status: "REJECTED" as const, code: existing.rejectionCode ?? "NOT_VALID" };
          return { status: "RETRY" as const, code: "TEMPORARY_ERROR" };
        }

        const record = await tx.offlineOperation.create({ data: {
          deviceKeyHash, localOperationId: operation.localOperationId, operationType: "CHECK_IN",
          eventId: operation.eventId, payload: { ticketCodeHash: operation.payload.ticketCodeHash },
        } });
        const ticket = await tx.ticket.findFirst({
          where: { codeHash: operation.payload.ticketCodeHash, ticketType: { eventId: operation.eventId } },
          select: { id: true, orderId: true, status: true },
        });
        const reject = async (code: string) => {
          await tx.offlineOperation.update({ where: { id: record.id }, data: { status: "REJECTED", rejectionCode: code, processedAt: new Date() } });
          return { status: "REJECTED" as const, code };
        };
        if (!ticket) return reject("NOT_VALID");

        await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "Order" WHERE "id" = ${ticket.orderId} FOR UPDATE`;
        const paidOrder = await tx.order.findFirst({
          where: { id: ticket.orderId, status: "PAID", payment: { is: { status: "SUCCEEDED" } } },
          select: { id: true },
        });
        if (!paidOrder) return reject("NOT_PAID");

        const checkedInAt = new Date();
        const updated = await tx.ticket.updateMany({
          where: { id: ticket.id, status: "VALID", checkedInAt: null },
          data: { status: "USED", checkedInAt, checkedInBy: session.user.id },
        });
        if (updated.count !== 1) {
          const current = await tx.ticket.findUnique({ where: { id: ticket.id }, select: { status: true } });
          return reject(current?.status === "USED" ? "ALREADY_USED" : "NOT_VALID");
        }
        await tx.offlineOperation.update({ where: { id: record.id }, data: { status: "SYNCED", processedAt: checkedInAt } });
        await tx.auditLog.create({ data: {
          actorId: session.user.id, action: "OFFLINE_TICKET_CHECKED_IN", entityType: "Ticket", entityId: ticket.id,
          metadata: { eventId: operation.eventId, deviceId: device.id, localOperationId: operation.localOperationId },
        } });
        return { status: "SYNCED" as const, code: null };
      }, { isolationLevel: "Serializable" });
          break;
        } catch (erreur) {
          const code = erreur && typeof erreur === "object" && "code" in erreur ? (erreur as { code?: unknown }).code : undefined;
          if (code !== "P2034" || attempt === 2) throw erreur;
        }
      }
      if (!resultat) resultat = { status: "RETRY", code: "TEMPORARY_ERROR" };


      resultats.push({
        localOperationId: operation.localOperationId, status: resultat.status, code: resultat.code,
        message: resultat.status === "SYNCED" ? "Contrôle synchronisé." :
          resultat.status === "RETRY" ? "Erreur temporaire. Cette opération peut être rejouée sans doublon." : messageRejet(resultat.code),
      });
    } catch (erreur) {
      console.error("Erreur de synchronisation d’un contrôle hors ligne :", erreur);
      resultats.push({
        localOperationId: operation.localOperationId, status: "RETRY", code: "TEMPORARY_ERROR",
        message: "Erreur temporaire. Cette opération peut être rejouée sans doublon.",
      });
    }
  }
  reponse.setHeader("Cache-Control", "no-store");
  return repondreSucces(reponse, { results: resultats });
}
