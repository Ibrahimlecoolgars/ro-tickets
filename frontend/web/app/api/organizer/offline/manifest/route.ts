import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { authorizeApiRole } from "@/lib/auth-guard";
import { prisma } from "@/lib/prisma";
import { isOfflineDeviceKey } from "@/src/lib/offline/protocol.mjs";
import { canAccessPublishedEvent } from "@/lib/event-access";

export const runtime = "nodejs";
const PAGE_SIZE = 1000;
const MANIFEST_LIFETIME_MS = 24 * 60 * 60 * 1000;

export async function GET(request: Request) {
  const access = await authorizeApiRole(["ORGANIZER", "SCANNER", "ADMIN"], request);
  if ("response" in access) return access.response;
  const url = new URL(request.url);
  const eventId = url.searchParams.get("eventId")?.trim() ?? "";
  const cursor = url.searchParams.get("cursor")?.trim() ?? "";
  const rawKey = request.headers.get("x-ro-device-key") ?? "";
  if (!eventId || cursor.length > 64 || !isOfflineDeviceKey(rawKey)) {
    return NextResponse.json({ error: "Appareil, événement ou curseur invalide." }, { status: 400 });
  }

  const keyHash = createHash("sha256").update(rawKey, "utf8").digest("hex");
  const device = await prisma.offlineDevice.findUnique({ where: { deviceKeyHash: keyHash } });
  if (!device || device.userId !== access.user.id || device.eventId !== eventId || device.revokedAt) {
    return NextResponse.json({ error: "Appareil révoqué ou non autorisé pour cet événement." }, { status: 403 });
  }

  const hasAccess = await canAccessPublishedEvent(access.user, eventId);
  if (!hasAccess) return NextResponse.json({ error: "Événement introuvable ou inaccessible." }, { status: 404 });
  const event = await prisma.event.findUnique({ where: { id: eventId }, select: { id: true, title: true } });
  if (!event) return NextResponse.json({ error: "Événement introuvable." }, { status: 404 });

  const now = new Date();
  const manifest = await prisma.$transaction(async (tx) => {
    // Serialize manifest delivery against device revocation.
    const deviceLock = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "OfflineDevice"
      WHERE "id" = ${device.id}
        AND "userId" = ${access.user.id}
        AND "eventId" = ${eventId}
        AND "revokedAt" IS NULL
      FOR UPDATE
    `;
    if (!deviceLock.length) return null;

    const rows = await tx.ticket.findMany({
      where: {
        status: "VALID",
        ...(cursor ? { id: { gt: cursor } } : {}),
        ticketType: { eventId },
        order: { status: "PAID", payment: { is: { status: "SUCCEEDED" } } },
      },
      select: { id: true, codeHash: true },
      orderBy: { id: "asc" },
      take: PAGE_SIZE + 1,
    });
    const page = rows.slice(0, PAGE_SIZE);
    await tx.offlineDevice.update({ where: { id: device.id }, data: { lastSyncAt: now } });
    return {
      deviceId: device.id,
      eventId,
      eventTitle: event.title,
      generatedAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + MANIFEST_LIFETIME_MS).toISOString(),
      tickets: page.map((ticket) => ticket.codeHash),
      nextCursor: rows.length > PAGE_SIZE ? page[page.length - 1]?.id ?? null : null,
    };
  }, { isolationLevel: "ReadCommitted" });
  if (!manifest) return NextResponse.json({ error: "Appareil révoqué pendant la préparation du manifeste." }, { status: 403 });
  return NextResponse.json(manifest, { headers: { "Cache-Control": "no-store, private" } });
}
