import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { authorizeApiRole } from "@/lib/auth-guard";
import { prisma } from "@/lib/prisma";
import { canAccessPublishedEvent } from "@/lib/event-access";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const access = await authorizeApiRole(["ORGANIZER", "SCANNER", "ADMIN"], request);
  if ("response" in access) return access.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }

  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }

  const { eventId, token } = body as Record<string, unknown>;
  if (
    typeof eventId !== "string" ||
    !eventId.trim() ||
    typeof token !== "string" ||
    !token.trim() ||
    token.length > 512
  ) {
    return NextResponse.json(
      { error: "Événement ou code billet invalide." },
      { status: 400 }
    );
  }

  const hasAccess = await canAccessPublishedEvent(access.user, eventId);
  if (!hasAccess) {
    return NextResponse.json({ error: "Événement introuvable." }, { status: 404 });
  }

  const codeHash = createHash("sha256").update(token.trim(), "utf8").digest("hex");
  const result = await prisma.$transaction(async (tx) => {
    const ticket = await tx.ticket.findFirst({
      where: { codeHash, ticketType: { eventId } },
      select: { id: true, orderId: true, status: true, checkedInAt: true },
    });
    if (!ticket) return { kind: "invalid" as const };
    await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id" = ${ticket.orderId} FOR UPDATE`;
    const validOrder = await tx.order.findFirst({
      where: { id: ticket.orderId, status: "PAID", payment: { is: { status: "SUCCEEDED" } } },
      select: { id: true },
    });
    if (!validOrder) return { kind: "invalid" as const };
    const updated = await tx.ticket.updateMany({
      where: { id: ticket.id, status: "VALID", checkedInAt: null },
      data: { status: "USED", checkedInAt: new Date(), checkedInBy: access.user.id },
    });
    if (updated.count === 1) return { kind: "valid" as const };
    const existing = await tx.ticket.findUnique({ where: { id: ticket.id }, select: { status: true, checkedInAt: true } });
    return existing?.status === "USED"
      ? { kind: "used" as const, checkedInAt: existing.checkedInAt }
      : { kind: "invalid" as const };
  }, { isolationLevel: "Serializable" });

  if (result.kind === "valid") {
    return NextResponse.json({ ok: true, message: "Billet validé." });
  }
  if (result.kind === "used") {
    return NextResponse.json(
      {
        ok: false,
        code: "ALREADY_USED",
        message: "Ce billet a déjà été contrôlé.",
        checkedInAt: result.checkedInAt,
      },
      { status: 409 }
    );
  }

  return NextResponse.json(
    { ok: false, code: "INVALID", message: "Billet inconnu, annulé, remboursé ou non valide." },
    { status: 404 }
  );
}
