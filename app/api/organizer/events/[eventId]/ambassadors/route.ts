import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { authorizeApiRole } from "@/lib/auth-guard";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
type RouteContext = { params: Promise<{ eventId: string }> };

async function ownedEvent(eventId: string, userId: string, isAdmin: boolean) {
  return prisma.event.findFirst({
    where: { id: eventId, ...(isAdmin ? {} : { organizerId: userId }) },
    select: { id: true, title: true, slug: true, currency: true },
  });
}

export async function GET(request: Request, context: RouteContext) {
  const access = await authorizeApiRole(["ORGANIZER", "ADMIN"], request);
  if ("response" in access) return access.response;
  const { eventId } = await context.params;
  const event = await ownedEvent(eventId, access.user.id, access.user.role === "ADMIN");
  if (!event) return NextResponse.json({ error: "Événement introuvable." }, { status: 404 });

  const [ambassadors, commissionTotals, paidOrders] = await Promise.all([
    prisma.eventAmbassador.findMany({
      where: { eventId },
      select: { id: true, name: true, email: true, phoneE164: true, referralCode: true, commissionRateBps: true, status: true, createdAt: true, revokedAt: true },
      orderBy: { createdAt: "desc" },
    }),
    prisma.ambassadorCommission.groupBy({
      by: ["ambassadorId", "status"],
      where: { eventId },
      _sum: { amount: true },
      _count: { _all: true },
    }),
    prisma.order.groupBy({
      by: ["ambassadorId"],
      where: { ambassadorId: { not: null }, status: "PAID", items: { some: { ticketType: { eventId } } } },
      _count: { _all: true },
    }),
  ]);

  const totals = new Map<string, { accrued: number; paid: number; orders: number }>();
  for (const row of commissionTotals) {
    const current = totals.get(row.ambassadorId) ?? { accrued: 0, paid: 0, orders: 0 };
    const amount = row._sum.amount ?? 0;
    current.accrued += row.status === "VOID" ? 0 : amount;
    if (row.status === "PAID") current.paid += amount;
    totals.set(row.ambassadorId, current);
  }
  for (const row of paidOrders) {
    if (row.ambassadorId) {
      const current = totals.get(row.ambassadorId) ?? { accrued: 0, paid: 0, orders: 0 };
      current.orders = row._count._all;
      totals.set(row.ambassadorId, current);
    }
  }

  return NextResponse.json({
    event,
    ambassadors: ambassadors.map((ambassador) => ({
      ...ambassador,
      createdAt: ambassador.createdAt.toISOString(),
      revokedAt: ambassador.revokedAt?.toISOString() ?? null,
      metrics: totals.get(ambassador.id) ?? { accrued: 0, paid: 0, orders: 0 },
      referralPath: `/events/${event.slug}?ref=${encodeURIComponent(ambassador.referralCode)}`,
    })),
  }, { headers: { "Cache-Control": "no-store, private" } });
}

export async function POST(request: Request, context: RouteContext) {
  const access = await authorizeApiRole(["ORGANIZER", "ADMIN"], request);
  if ("response" in access) return access.response;
  const { eventId } = await context.params;
  const event = await ownedEvent(eventId, access.user.id, access.user.role === "ADMIN");
  if (!event) return NextResponse.json({ error: "Événement introuvable." }, { status: 404 });

  let body: unknown;
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  const input = body as Record<string, unknown>;
  const name = typeof input.name === "string" ? input.name.trim() : "";
  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  const phoneE164 = typeof input.phoneE164 === "string" ? input.phoneE164.trim() : "";
  const commissionRateBps = input.commissionRateBps;
  if (name.length < 2 || name.length > 80 ||
    (email && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) ||
    (phoneE164 && !/^\+[1-9]\d{7,14}$/.test(phoneE164)) ||
    !Number.isSafeInteger(commissionRateBps) || Number(commissionRateBps) < 0 || Number(commissionRateBps) > 10000) {
    return NextResponse.json({ error: "Vérifie le nom, les coordonnées et le taux de commission (0 à 100 %)." }, { status: 400 });
  }

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const referralCode = `RO${randomBytes(5).toString("hex").toUpperCase()}`;
    try {
      const ambassador = await prisma.$transaction(async (tx) => {
        const created = await tx.eventAmbassador.create({
          data: { eventId, createdById: access.user.id, name, email: email || null, phoneE164: phoneE164 || null, referralCode, commissionRateBps: Number(commissionRateBps) },
          select: { id: true, name: true, email: true, phoneE164: true, referralCode: true, commissionRateBps: true, status: true, createdAt: true },
        });
        await tx.auditLog.create({
          data: { actorId: access.user.id, action: "EVENT_AMBASSADOR_CREATED", entityType: "EventAmbassador", entityId: created.id, metadata: { eventId, commissionRateBps: Number(commissionRateBps) } },
        });
        return created;
      });
      return NextResponse.json({ ambassador: { ...ambassador, createdAt: ambassador.createdAt.toISOString(), referralPath: `/events/${event.slug}?ref=${encodeURIComponent(ambassador.referralCode)}` } }, { status: 201 });
    } catch (error) {
      const code = error && typeof error === "object" && "code" in error ? (error as { code?: unknown }).code : undefined;
      if (code !== "P2002" || attempt === 2) {
        console.error("Erreur de création ambassadeur :", error);
        return NextResponse.json({ error: "Création de l’ambassadeur impossible." }, { status: 500 });
      }
    }
  }
  return NextResponse.json({ error: "Code de parrainage indisponible. Réessaie." }, { status: 503 });
}

export async function DELETE(request: Request, context: RouteContext) {
  const access = await authorizeApiRole(["ORGANIZER", "ADMIN"], request);
  if ("response" in access) return access.response;
  const { eventId } = await context.params;
  const event = await ownedEvent(eventId, access.user.id, access.user.role === "ADMIN");
  if (!event) return NextResponse.json({ error: "Événement introuvable." }, { status: 404 });

  let body: unknown;
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }
  const ambassadorId = body && typeof body === "object" && typeof (body as Record<string, unknown>).ambassadorId === "string"
    ? ((body as Record<string, string>).ambassadorId).trim() : "";
  if (!ambassadorId) return NextResponse.json({ error: "Ambassadeur invalide." }, { status: 400 });

  const updated = await prisma.$transaction(async (tx) => {
    const result = await tx.eventAmbassador.updateMany({
      where: { id: ambassadorId, eventId, status: "ACTIVE" },
      data: { status: "REVOKED", revokedAt: new Date() },
    });
    if (result.count) {
      await tx.auditLog.create({
        data: { actorId: access.user.id, action: "EVENT_AMBASSADOR_REVOKED", entityType: "EventAmbassador", entityId: ambassadorId, metadata: { eventId } },
      });
    }
    return result.count;
  });
  if (!updated) return NextResponse.json({ error: "Ambassadeur actif introuvable." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
