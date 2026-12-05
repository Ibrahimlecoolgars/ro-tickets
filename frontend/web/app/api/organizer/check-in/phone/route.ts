import { NextResponse } from "next/server";
import { authorizeApiRole } from "@/lib/auth-guard";
import { prisma } from "@/lib/prisma";
import { canAccessPublishedEvent } from "@/lib/event-access";

export const runtime = "nodejs";

function phoneVariants(value: string) {
  const trimmed = value.trim();
  let digits = trimmed.replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (!digits) return [];
  const variants = new Set<string>([`+${digits}`, digits, `00${digits}`]);
  // Most RO TICKETS check-ins currently operate in Senegal. Accept a local
  // nine-digit number and its E.164 +221 representation without fuzzy matching.
  if (digits.length === 9) {
    variants.add(`+221${digits}`);
    variants.add(`221${digits}`);
  }
  if (digits.startsWith("221") && digits.length === 12) variants.add(digits.slice(3));
  return Array.from(variants);
}

function phoneFilter(variants: string[]) {
  return {
    OR: [
      { customer: { is: { phoneE164: { in: variants } } } },
      { user: { is: { phoneE164: { in: variants } } } },
    ],
  };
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
  const phone = typeof input.phone === "string" ? input.phone : "";
  const action = input.action === "CHECK_IN" ? "CHECK_IN" : "LOOKUP";
  const ticketId = typeof input.ticketId === "string" ? input.ticketId : "";
  const variants = phoneVariants(phone);

  if (!eventId || variants.length === 0 || phone.length > 32) {
    return NextResponse.json({ error: "Sélectionne un événement et saisis un numéro de téléphone valide." }, { status: 400 });
  }
  if (action === "CHECK_IN" && !ticketId) {
    return NextResponse.json({ error: "Billet introuvable." }, { status: 400 });
  }

  if (!(await canAccessPublishedEvent(access.user, eventId))) {
    return NextResponse.json({ error: "Événement introuvable." }, { status: 404 });
  }

  const contactFilter = phoneFilter(variants);
  if (action === "LOOKUP") {
    const tickets = await prisma.ticket.findMany({
      where: {
        ticketType: { eventId },
        order: {
          status: "PAID",
          payment: { is: { status: "SUCCEEDED" } },
          ...contactFilter,
        },
      },
      select: {
        id: true,
        status: true,
        checkedInAt: true,
        createdAt: true,
        ticketType: { select: { name: true } },
        order: {
          select: {
            reference: true,
            customer: { select: { fullName: true } },
            user: { select: { fullName: true } },
          },
        },
      },
      orderBy: { createdAt: "asc" },
      take: 50,
    });
    return NextResponse.json({
      tickets: tickets.map((ticket) => ({
        id: ticket.id,
        status: ticket.status,
        checkedInAt: ticket.checkedInAt,
        ticketType: ticket.ticketType.name,
        reference: ticket.order.reference,
        customerName: ticket.order.customer?.fullName || ticket.order.user?.fullName || "Acheteur",
      })),
      total: tickets.length,
    }, { headers: { "Cache-Control": "no-store" } });
  }

  const result = await prisma.$transaction(async (tx) => {
    const ticket = await tx.ticket.findFirst({
      where: {
        id: ticketId,
        ticketType: { eventId },
        order: {
          status: "PAID",
          payment: { is: { status: "SUCCEEDED" } },
          ...contactFilter,
        },
      },
      select: { id: true, orderId: true, status: true, checkedInAt: true },
    });
    if (!ticket) return { kind: "invalid" as const };

    await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id" = ${ticket.orderId} FOR UPDATE`;
    const updated = await tx.ticket.updateMany({
      where: { id: ticket.id, status: "VALID", checkedInAt: null },
      data: { status: "USED", checkedInAt: new Date(), checkedInBy: access.user.id },
    });
    if (updated.count === 1) return { kind: "valid" as const };
    const current = await tx.ticket.findUnique({ where: { id: ticket.id }, select: { status: true, checkedInAt: true } });
    return current?.status === "USED"
      ? { kind: "used" as const, checkedInAt: current.checkedInAt }
      : { kind: "invalid" as const };
  }, { isolationLevel: "Serializable" });

  if (result.kind === "valid") return NextResponse.json({ ok: true, message: "Billet contrôlé avec succès." });
  if (result.kind === "used") return NextResponse.json({ ok: false, code: "ALREADY_USED", message: "Ce billet a déjà été contrôlé.", checkedInAt: result.checkedInAt }, { status: 409 });
  return NextResponse.json({ ok: false, code: "INVALID", message: "Aucun billet valide correspondant à ce numéro pour cet événement." }, { status: 404 });
}
