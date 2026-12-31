import { createHash, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { authorizeApiRole } from "@/lib/auth-guard";
import { prisma } from "@/lib/prisma";
import { canAccessPublishedEvent } from "@/lib/event-access";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const access = await authorizeApiRole(["ORGANIZER", "SCANNER", "ADMIN"], request);
  if ("response" in access) return access.response;
  const devices = await prisma.offlineDevice.findMany({
    where: { userId: access.user.id, revokedAt: null },
    select: { id: true, eventId: true, label: true, lastSyncAt: true, createdAt: true },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  return NextResponse.json({ devices: devices.map((device) => ({
    ...device,
    lastSyncAt: device.lastSyncAt?.toISOString() ?? null,
    createdAt: device.createdAt.toISOString(),
  })) }, { headers: { "Cache-Control": "no-store, private" } });
}

export async function POST(request: Request) {
  const access = await authorizeApiRole(["ORGANIZER", "SCANNER", "ADMIN"], request);
  if ("response" in access) return access.response;

  let body: unknown;
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  const input = body as Record<string, unknown>;
  const eventId = typeof input.eventId === "string" ? input.eventId.trim() : "";
  const label = typeof input.label === "string" ? input.label.trim() : "";
  if (!eventId || !label || label.length > 80) {
    return NextResponse.json({ error: "Événement ou nom d’appareil invalide." }, { status: 400 });
  }

  const hasAccess = await canAccessPublishedEvent(access.user, eventId);
  if (!hasAccess) return NextResponse.json({ error: "Événement introuvable ou inaccessible." }, { status: 404 });

  const deviceKey = randomBytes(32).toString("base64url");
  const deviceKeyHash = createHash("sha256").update(deviceKey, "utf8").digest("hex");
  let device: { id: string; eventId: string | null; label: string; createdAt: Date } | null = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      device = await prisma.$transaction(async (tx) => {
        const activeDevices = await tx.offlineDevice.count({ where: { userId: access.user.id, revokedAt: null } });
        if (activeDevices >= 10) return null;
        const created = await tx.offlineDevice.create({
          data: { deviceKeyHash, userId: access.user.id, eventId, label },
          select: { id: true, eventId: true, label: true, createdAt: true },
        });
        await tx.auditLog.create({
          data: { actorId: access.user.id, action: "OFFLINE_DEVICE_CREATED", entityType: "OfflineDevice", entityId: created.id, metadata: { eventId, label } },
        });
        return created;
      }, { isolationLevel: "Serializable" });
      break;
    } catch (error) {
      const code = error && typeof error === "object" && "code" in error ? (error as { code?: unknown }).code : undefined;
      if (code !== "P2034" || attempt === 2) throw error;
    }
  }
  if (!device) return NextResponse.json({ error: "Limite de 10 appareils actifs atteinte. Révoque un appareil inutilisé." }, { status: 409 });

  return NextResponse.json({
    device: { ...device, createdAt: device.createdAt.toISOString() },
    deviceKey,
    warning: "La clé secrète ne sera affichée qu’une fois et sera conservée dans le stockage local de cet appareil.",
  }, { status: 201, headers: { "Cache-Control": "no-store" } });
}
