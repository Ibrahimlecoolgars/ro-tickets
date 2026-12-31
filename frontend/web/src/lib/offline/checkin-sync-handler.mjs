import { createHash } from "node:crypto";
import { isOfflineDeviceKey, validateCheckInOperations } from "./protocol.mjs";

function json(body, status = 200, headers = {}) {
  return Response.json(body, { status, headers });
}

function rejectionMessage(code) {
  if (code === "ALREADY_USED") return "Ce billet a déjà été contrôlé, possiblement sur un autre appareil.";
  if (code === "NOT_PAID") return "La commande n’est pas confirmée comme payée.";
  if (code === "NOT_VALID") return "Billet inconnu, annulé ou non valide pour cet événement.";
  if (code === "IDEMPOTENCY_CONFLICT") return "Cette clé d’opération a déjà été utilisée pour un autre contrôle.";
  if (code === "DEVICE_REVOKED") return "Cet appareil a été révoqué; les contrôles de ce lot ne sont pas acceptés.";
  return "Le contrôle n’a pas pu être confirmé.";
}

/**
 * Build the offline check-in synchronization HTTP handler.
 * The production route and HTTP tests share this exact implementation.
 */
export function createOfflineCheckInSyncHandler({
  authorize,
  prisma,
  canAccessPublishedEvent,
  now = () => new Date(),
  logger = console,
}) {
  return async function POST(request) {
    const access = await authorize(request);
    if ("response" in access) return access.response;

    const rawKey = request.headers.get("x-ro-device-key") ?? "";
    if (!isOfflineDeviceKey(rawKey)) return json({ error: "Clé d’appareil invalide." }, 401);

    const deviceKeyHash = createHash("sha256").update(rawKey, "utf8").digest("hex");
    const device = await prisma.offlineDevice.findUnique({ where: { deviceKeyHash } });
    if (!device || device.userId !== access.user.id || device.revokedAt || !device.eventId) {
      return json({ error: "Appareil révoqué ou non autorisé." }, 403);
    }

    const hasAccess = await canAccessPublishedEvent(access.user, device.eventId);
    if (!hasAccess) {
      return json({ error: "Événement non publié ou accès retiré; aucune opération synchronisée." }, 409);
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "Requête invalide." }, 400);
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return json({ error: "Liste d’opérations invalide." }, 400);
    }

    const validation = validateCheckInOperations(body.operations, device.eventId);
    if (!validation.ok) return json({ error: validation.error }, 400);

    const results = [];
    for (const operation of validation.operations) {
      try {
        let outcome = null;
        for (let attempt = 0; attempt < 3; attempt += 1) {
          try {
            outcome = await prisma.$transaction(async (tx) => {
          // Serialize against device revocation before processing any operation.
          const deviceLock = await tx.$queryRaw`SELECT "id" FROM "OfflineDevice" WHERE "id" = ${device.id} AND "userId" = ${access.user.id} AND "eventId" = ${device.eventId} AND "revokedAt" IS NULL FOR UPDATE`;
          if (!deviceLock.length) return { status: "REJECTED", code: "DEVICE_REVOKED" };

          const existing = await tx.offlineOperation.findUnique({
            where: {
              deviceKeyHash_localOperationId: { deviceKeyHash, localOperationId: operation.localOperationId },
            },
          });

          if (existing) {
            const priorPayload = existing.payload && typeof existing.payload === "object" && !Array.isArray(existing.payload)
              ? existing.payload
              : {};
            if (
              existing.operationType !== "CHECK_IN" ||
              existing.eventId !== operation.eventId ||
              priorPayload.ticketCodeHash !== operation.ticketCodeHash
            ) {
              return { status: "REJECTED", code: "IDEMPOTENCY_CONFLICT" };
            }
            if (existing.status === "SYNCED") return { status: "SYNCED", code: null };
            if (existing.status === "REJECTED") {
              return { status: "REJECTED", code: existing.rejectionCode ?? "NOT_VALID" };
            }
            return { status: "RETRY", code: "TEMPORARY_ERROR" };
          }

          const record = await tx.offlineOperation.create({
            data: {
              deviceKeyHash,
              localOperationId: operation.localOperationId,
              operationType: "CHECK_IN",
              eventId: operation.eventId,
              payload: { ticketCodeHash: operation.ticketCodeHash },
            },
          });

          const ticket = await tx.ticket.findFirst({
            where: {
              codeHash: operation.ticketCodeHash,
              ticketType: { eventId: operation.eventId },
            },
            select: { id: true, orderId: true, status: true },
          });

          const reject = async (code) => {
            await tx.offlineOperation.update({
              where: { id: record.id },
              data: { status: "REJECTED", rejectionCode: code, processedAt: now() },
            });
            return { status: "REJECTED", code };
          };

          if (!ticket) return reject("NOT_VALID");

          await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id" = ${ticket.orderId} FOR UPDATE`;
          const order = await tx.order.findFirst({
            where: {
              id: ticket.orderId,
              status: "PAID",
              payment: { is: { status: "SUCCEEDED" } },
            },
            select: { id: true },
          });
          if (!order) return reject("NOT_PAID");

          const checkedInAt = now();
          const updated = await tx.ticket.updateMany({
            where: { id: ticket.id, status: "VALID", checkedInAt: null },
            data: { status: "USED", checkedInAt, checkedInBy: access.user.id },
          });
          if (updated.count !== 1) {
            const current = await tx.ticket.findUnique({
              where: { id: ticket.id },
              select: { status: true },
            });
            return reject(current?.status === "USED" ? "ALREADY_USED" : "NOT_VALID");
          }

          await tx.offlineOperation.update({
            where: { id: record.id },
            data: { status: "SYNCED", processedAt: checkedInAt },
          });
          await tx.auditLog.create({
            data: {
              actorId: access.user.id,
              action: "OFFLINE_TICKET_CHECKED_IN",
              entityType: "Ticket",
              entityId: ticket.id,
              metadata: {
                eventId: operation.eventId,
                deviceId: device.id,
                localOperationId: operation.localOperationId,
              },
            },
          });
          return { status: "SYNCED", code: null };
        }, { isolationLevel: "Serializable" });
            break;
          } catch (error) {
            const code = error && typeof error === "object" && "code" in error ? error.code : undefined;
            if (code !== "P2034" || attempt === 2) throw error;
          }
        }
        if (!outcome) outcome = { status: "RETRY", code: "TEMPORARY_ERROR" };


        const message = outcome.status === "SYNCED"
          ? "Contrôle synchronisé."
          : outcome.status === "RETRY"
            ? "Erreur temporaire. Cette opération peut être rejouée sans doublon."
            : rejectionMessage(outcome.code);
        results.push({
          localOperationId: operation.localOperationId,
          status: outcome.status,
          code: outcome.code,
          message,
        });
      } catch (error) {
        logger?.error?.("Erreur de synchronisation d’un contrôle hors ligne :", error);
        results.push({
          localOperationId: operation.localOperationId,
          status: "RETRY",
          code: "TEMPORARY_ERROR",
          message: "Erreur temporaire. Cette opération peut être rejouée sans doublon.",
        });
      }
    }

    return json({ results }, 200, { "Cache-Control": "no-store" });
  };
}
