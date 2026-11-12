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

  await prisma.$transaction([
    prisma.offlineDevice.update({ where: { id: device.id }, data: { revokedAt: new Date() } }),
    prisma.auditLog.create({
      data: { actorId: access.user.id, action: "OFFLINE_DEVICE_REVOKED", entityType: "OfflineDevice", entityId: device.id, metadata: { eventId: device.eventId } },
    }),
  ]);
  return NextResponse.json({ ok: true });
}
