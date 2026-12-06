import { NextResponse } from "next/server";
import { authorizeApiRole } from "@/lib/auth-guard";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
type RouteContext = { params: Promise<{ eventId: string }> };

async function getOwnedEvent(eventId: string, userId: string, isAdmin: boolean) {
  return prisma.event.findFirst({
    where: { id: eventId, ...(isAdmin ? {} : { organizerId: userId }) },
    select: { id: true, title: true },
  });
}

export async function GET(request: Request, context: RouteContext) {
  const access = await authorizeApiRole(["ORGANIZER", "ADMIN"], request);
  if ("response" in access) return access.response;
  const { eventId } = await context.params;
  const event = await getOwnedEvent(eventId, access.user.id, access.user.role === "ADMIN");
  if (!event) return NextResponse.json({ error: "Événement introuvable." }, { status: 404 });

  const agents = await prisma.eventAgent.findMany({
    where: { eventId, revokedAt: null },
    select: {
      id: true,
      createdAt: true,
      user: { select: { id: true, email: true, fullName: true, role: true } },
    },
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json({
    event,
    agents: agents.map((agent) => ({ ...agent, createdAt: agent.createdAt.toISOString() })),
  }, { headers: { "Cache-Control": "no-store, private" } });
}

export async function POST(request: Request, context: RouteContext) {
  const access = await authorizeApiRole(["ORGANIZER", "ADMIN"], request);
  if ("response" in access) return access.response;
  const { eventId } = await context.params;
  const event = await getOwnedEvent(eventId, access.user.id, access.user.role === "ADMIN");
  if (!event) return NextResponse.json({ error: "Événement introuvable." }, { status: 404 });

  let body: unknown;
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }
  const email = body && typeof body === "object" && typeof (body as Record<string, unknown>).email === "string"
    ? ((body as Record<string, string>).email).trim().toLowerCase() : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return NextResponse.json({ error: "Adresse e-mail invalide." }, { status: 400 });
  }
  const user = await prisma.user.findUnique({ where: { email }, select: { id: true, email: true, fullName: true, role: true } });
  if (!user || user.role !== "SCANNER") {
    return NextResponse.json({ error: "Compte contrôleur introuvable. Un administrateur doit d’abord attribuer le rôle SCANNER." }, { status: 404 });
  }
  if (user.id === access.user.id) return NextResponse.json({ error: "Tu ne peux pas t’assigner comme agent de ton propre événement." }, { status: 400 });

  const assignment = await prisma.$transaction(async (tx) => {
    const record = await tx.eventAgent.upsert({
      where: { eventId_userId: { eventId, userId: user.id } },
      create: { eventId, userId: user.id, assignedBy: access.user.id },
      update: { assignedBy: access.user.id, revokedAt: null },
      select: { id: true, createdAt: true },
    });
    await tx.auditLog.create({
      data: { actorId: access.user.id, action: "EVENT_SCANNER_ASSIGNED", entityType: "EventAgent", entityId: record.id, metadata: { eventId, scannerUserId: user.id } },
    });
    return record;
  });
  return NextResponse.json({ agent: { id: assignment.id, createdAt: assignment.createdAt.toISOString(), user } }, { status: 201 });
}

export async function DELETE(request: Request, context: RouteContext) {
  const access = await authorizeApiRole(["ORGANIZER", "ADMIN"], request);
  if ("response" in access) return access.response;
  const { eventId } = await context.params;
  const event = await getOwnedEvent(eventId, access.user.id, access.user.role === "ADMIN");
  if (!event) return NextResponse.json({ error: "Événement introuvable." }, { status: 404 });

  let body: unknown;
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }
  const userId = body && typeof body === "object" && typeof (body as Record<string, unknown>).userId === "string"
    ? ((body as Record<string, string>).userId).trim() : "";
  if (!userId) return NextResponse.json({ error: "Agent invalide." }, { status: 400 });
  const assignment = await prisma.eventAgent.findFirst({ where: { eventId, userId, revokedAt: null }, select: { id: true } });
  if (!assignment) return NextResponse.json({ error: "Agent introuvable." }, { status: 404 });

  await prisma.$transaction(async (tx) => {
    await tx.eventAgent.update({ where: { id: assignment.id }, data: { revokedAt: new Date() } });
    await tx.offlineDevice.updateMany({ where: { userId, eventId, revokedAt: null }, data: { revokedAt: new Date() } });
    await tx.auditLog.create({
      data: { actorId: access.user.id, action: "EVENT_SCANNER_REVOKED", entityType: "EventAgent", entityId: assignment.id, metadata: { eventId, scannerUserId: userId } },
    });
  });
  return NextResponse.json({ ok: true });
}
