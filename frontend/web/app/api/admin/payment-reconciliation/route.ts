import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeAdminPermission } from "@/lib/admin-permissions";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const access = await authorizeAdminPermission("SUPPORT_MANAGE", request);
  if ("response" in access) return access.response;

  const cases = await prisma.paymentReconciliationCase.findMany({
    where: { status: { in: ["OPEN", "REFUNDING", "REFUND_FAILED"] } },
    include: {
      payment: { select: { provider: true, status: true, providerReference: true } },
      order: {
        select: {
          reference: true, status: true, total: true, currency: true, createdAt: true,
          customer: { select: { fullName: true, phoneE164: true, email: true } },
        },
      },
    },
    orderBy: { createdAt: "asc" },
    take: 100,
  });
  return NextResponse.json({ cases }, { headers: { "Cache-Control": "no-store, private" } });
}

export async function POST(request: Request) {
  const access = await authorizeAdminPermission("SUPPORT_MANAGE", request);
  if ("response" in access) return access.response;

  let body: unknown;
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }
  const input = body as Record<string, unknown>;
  const caseId = typeof input.caseId === "string" ? input.caseId.trim() : "";
  const action = typeof input.action === "string" ? input.action : "";
  const note = typeof input.note === "string" ? input.note.trim() : "";
  if (!caseId || action !== "RESOLVE_MANUALLY") {
    return NextResponse.json({ error: "Dossier ou action invalide. Seule la résolution manuelle est autorisée." }, { status: 400 });
  }
  if (note.length < 10 || note.length > 2000) {
    return NextResponse.json({ error: "Une note de résolution de 10 à 2 000 caractères est obligatoire." }, { status: 400 });
  }

  const reconciliationCase = await prisma.paymentReconciliationCase.findUnique({
    where: { id: caseId },
    include: { order: { select: { reference: true } } },
  });
  if (!reconciliationCase) {
    return NextResponse.json({ error: "Dossier de réconciliation introuvable." }, { status: 404 });
  }

  const statusesResolvable = ["OPEN", "REFUNDING", "REFUND_FAILED"];
  if (!statusesResolvable.includes(reconciliationCase.status)) {
    return NextResponse.json({ error: "Ce dossier ne peut pas être clôturé manuellement dans son état actuel." }, { status: 409 });
  }

  const updated = await prisma.$transaction(async (tx) => {
    const changed = await tx.paymentReconciliationCase.updateMany({
      where: { id: caseId, status: reconciliationCase.status },
      data: { status: "RESOLVED_MANUALLY", resolvedAt: new Date(), resolutionNote: note },
    });
    if (!changed.count) throw new Error("CASE_STATE_CHANGED");
    await tx.auditLog.create({
      data: {
        actorId: access.user.id,
        action: "PAYMENT_RECONCILIATION_RESOLVED_MANUALLY",
        entityType: "PaymentReconciliationCase",
        entityId: caseId,
        metadata: { orderReference: reconciliationCase.order.reference, previousStatus: reconciliationCase.status, note },
      },
    });
    return tx.paymentReconciliationCase.findUnique({ where: { id: caseId } });
  }).catch((error) => {
    if (error instanceof Error && error.message === "CASE_STATE_CHANGED") return null;
    throw error;
  });
  if (!updated) return NextResponse.json({ error: "Le dossier a été modifié par une autre opération. Rechargez la liste." }, { status: 409 });
  return NextResponse.json({ case: updated });
}
