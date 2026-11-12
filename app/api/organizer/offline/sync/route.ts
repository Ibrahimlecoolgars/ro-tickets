import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { authorizeApiRole } from "@/lib/auth-guard";
import { prisma } from "@/lib/prisma";
import { isOfflineDeviceKey, validateCheckInOperations } from "@/src/lib/offline/protocol.mjs";
import { canAccessPublishedEvent } from "@/lib/event-access";

export const runtime = "nodejs";

type InputOperation = { localOperationId: string; eventId: string; ticketCodeHash: string };

function rejectionMessage(code: string | null) {
  if (code === "ALREADY_USED") return "Ce billet a déjà été contrôlé, possiblement sur un autre appareil.";
  if (code === "NOT_PAID") return "La commande n’est pas confirmée comme payée.";
  if (code === "NOT_VALID") return "Billet inconnu, annulé ou non valide pour cet événement.";
  return "Le contrôle n’a pas pu être confirmé.";
}

export async function POST(request: Request) {
  const access = await authorizeApiRole(["ORGANIZER", "SCANNER", "ADMIN"], request);
  if ("response" in access) return access.response;

  const rawKey = request.headers.get("x-ro-device-key") ?? "";
  if (!isOfflineDeviceKey(rawKey)) return NextResponse.json({ error: "Clé d’appareil invalide." }, { status: 401 });
  const deviceKeyHash = createHash("sha256").update(rawKey, "utf8").digest("hex");
  const device = await prisma.offlineDevice.findUnique({ where: { deviceKeyHash } });
  if (!device || device.userId !== access.user.id || device.revokedAt || !device.eventId) {
    return NextResponse.json({ error: "Appareil révoqué ou non autorisé." }, { status: 403 });
  }
  const hasAccess = await canAccessPublishedEvent(access.user, device.eventId);
  if (!hasAccess) return NextResponse.json({ error: "Événement non publié ou accès retiré; aucune opération synchronisée." }, { status: 409 });

  let body: unknown;
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Liste d’opérations invalide." }, { status: 400 });
  }
  const validation = validateCheckInOperations((body as Record<string, unknown>).operations, device.eventId);
  if (!validation.ok) return NextResponse.json({ error: validation.error }, { status: 400 });
  const operations = validation.operations as InputOperation[];

  const results = [];
  for (const operation of operations) {
    try {
      const outcome = await prisma.$transaction(async (tx) => {
        const existing = await tx.offlineOperation.findUnique({
          where: { deviceKeyHash_localOperationId: { deviceKeyHash, localOperationId: operation.localOperationId } },
        });
        if (existing) {
          const priorPayload = existing.payload && typeof existing.payload === "object" && !Array.isArray(existing.payload)
            ? existing.payload as Record<string, unknown> : {};
          if (existing.operationType !== "CHECK_IN" || existing.eventId !== operation.eventId || priorPayload.ticketCodeHash !== operation.ticketCodeHash) {
            return { status: "REJECTED" as const, code: "IDEMPOTENCY_CONFLICT" };
          }
          return { status: existing.status, code: existing.rejectionCode };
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
          where: { codeHash: operation.ticketCodeHash, ticketType: { eventId: operation.eventId } },
          select: { id: true, orderId: true, status: true },
        });
        const reject = async (code: string) => {
          await tx.offlineOperation.update({
            where: { id: record.id },
            data: { status: "REJECTED", rejectionCode: code, processedAt: new Date() },
          });
          return { status: "REJECTED" as const, code };
        };
        if (!ticket) return reject("NOT_VALID");

        await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id" = ${ticket.orderId} FOR UPDATE`;
        const order = await tx.order.findFirst({
          where: { id: ticket.orderId, status: "PAID", payment: { is: { status: "SUCCEEDED" } } },
          select: { id: true },
        });
        if (!order) return reject("NOT_PAID");
        const updated = await tx.ticket.updateMany({
          where: { id: ticket.id, status: "VALID", checkedInAt: null },
          data: { status: "USED", checkedInAt: new Date(), checkedInBy: access.user.id },
        });
        if (updated.count !== 1) {
          const current = await tx.ticket.findUnique({ where: { id: ticket.id }, select: { status: true } });
          return reject(current?.status === "USED" ? "ALREADY_USED" : "NOT_VALID");
        }

        await tx.offlineOperation.update({ where: { id: record.id }, data: { status: "SYNCED", processedAt: new Date() } });
        await tx.auditLog.create({
          data: { actorId: access.user.id, action: "OFFLINE_TICKET_CHECKED_IN", entityType: "Ticket", entityId: ticket.id, metadata: { eventId: operation.eventId, deviceId: device.id, localOperationId: operation.localOperationId } },
        });
        return { status: "SYNCED" as const, code: null };
      }, { isolationLevel: "Serializable" });
      results.push({
        localOperationId: operation.localOperationId,
        status: outcome.status,
        code: outcome.code,
        message: outcome.status === "SYNCED" ? "Contrôle synchronisé." : rejectionMessage(outcome.code),
      });
    } catch (error) {
      console.error("Erreur de synchronisation d’un contrôle hors ligne :", error);
      results.push({ localOperationId: operation.localOperationId, status: "RETRY" as const, code: "TEMPORARY_ERROR", message: "Erreur temporaire. Cette opération peut être rejouée sans doublon." });
    }
  }

  return NextResponse.json({ results }, { headers: { "Cache-Control": "no-store" } });
}
