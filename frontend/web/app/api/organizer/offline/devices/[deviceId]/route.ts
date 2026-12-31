import { NextResponse } from "next/server";
import { authorizeApiRole } from "@/lib/auth-guard";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

export async function DELETE(request: Request, context: { params: Promise<{ deviceId: string }> }) {
  const access = await authorizeApiRole(["ORGANIZER", "SCANNER", "ADMIN"], request);
  if ("response" in access) return access.response;
  const { deviceId } = await context.params;
  const device = await prisma.offlineDevice.findFirst({ where: { id: deviceId, userId: access.user.id, revokedAt: null } });
  if (!device) return NextResponse.json({ error: "Appareil introuvable." }, { status: 404 });

  const revoked = await prisma.$transaction(async (tx) => {
    const changed = await tx.offlineDevice.updateMany({
      where: { id: device.id, userId: access.user.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (!changed.count) return false;
    await tx.auditLog.create({
      data: { actorId: access.user.id, action: "OFFLINE_DEVICE_REVOKED", entityType: "OfflineDevice", entityId: device.id, metadata: { eventId: device.eventId } },
    });
    return true;
  });
  if (!revoked) return NextResponse.json({ error: "Appareil déjà révoqué." }, { status: 409 });
  return NextResponse.json({ ok: true });
}
