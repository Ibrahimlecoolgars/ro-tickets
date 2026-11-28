import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeAdminPermission } from "@/lib/admin-permissions";
import { refundWaveCheckout } from "@/src/lib/payments/wave-refund.mjs";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const access = await authorizeAdminPermission("REFUNDS_MANAGE", request);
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
  const access = await authorizeAdminPermission("REFUNDS_MANAGE", request);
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
  if (!caseId || !["REFUND", "RESOLVE_MANUALLY"].includes(action)) {
    return NextResponse.json({ error: "Dossier ou action invalide." }, { status: 400 });
  }
  if (action === "RESOLVE_MANUALLY" && (note.length < 10 || note.length > 2000)) {
    return NextResponse.json({ error: "Une note de résolution de 10 à 2 000 caractères est obligatoire." }, { status: 400 });
  }

  const reconciliationCase = await prisma.paymentReconciliationCase.findUnique({
    where: { id: caseId },
    include: { payment: true, order: { select: { id: true, reference: true, status: true } } },
  });
  if (!reconciliationCase) {
    return NextResponse.json({ error: "Dossier de réconciliation introuvable." }, { status: 404 });
  }

  if (action === "RESOLVE_MANUALLY") {
    if (!["OPEN", "REFUND_FAILED"].includes(reconciliationCase.status)) {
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
          metadata: { orderReference: reconciliationCase.order.reference, note },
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

  if (reconciliationCase.status === "REFUNDED") {
    return NextResponse.json({ received: true, status: "REFUNDED", idempotent: true });
  }
  if (reconciliationCase.status === "RESOLVED_MANUALLY") {
    return NextResponse.json({ error: "Ce dossier a déjà été résolu manuellement." }, { status: 409 });
  }
  if (
    reconciliationCase.payment.provider !== "WAVE" ||
    reconciliationCase.payment.status !== "SUCCEEDED" ||
    !reconciliationCase.payment.providerReference
  ) {
    return NextResponse.json({ error: "Le paiement ne présente pas les références nécessaires à un remboursement Wave." }, { status: 409 });
  }

  const staleBefore = new Date(Date.now() - 2 * 60 * 1000);
  const claim = await prisma.paymentReconciliationCase.updateMany({
    where: {
      id: caseId,
      OR: [
        { status: { in: ["OPEN", "REFUND_FAILED"] } },
        { status: "REFUNDING", refundStartedAt: { lt: staleBefore } },
      ],
    },
    data: { status: "REFUNDING", refundStartedAt: new Date() },
  });
  if (!claim.count) {
    return NextResponse.json({ error: "Un remboursement est déjà en cours ou le dossier a changé d'état." }, { status: 409 });
  }

  try {
    await refundWaveCheckout(reconciliationCase.payment.providerReference, {
      apiKey: process.env.WAVE_API_KEY,
      signingSecret: process.env.WAVE_API_SIGNING_SECRET,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Erreur Wave inconnue.";
    await prisma.$transaction(async (tx) => {
      await tx.paymentReconciliationCase.updateMany({
        where: { id: caseId, status: "REFUNDING" },
        data: { status: "REFUND_FAILED", resolutionNote: message.slice(0, 2000) },
      });
      await tx.auditLog.create({
        data: {
          actorId: access.user.id,
          action: "WAVE_REFUND_FAILED",
          entityType: "PaymentReconciliationCase",
          entityId: caseId,
          metadata: { orderReference: reconciliationCase.order.reference, error: message.slice(0, 500) },
        },
      });
    });
    return NextResponse.json({ error: "Wave n'a pas confirmé le remboursement. Le dossier reste réessayable." }, { status: 502 });
  }

  const updated = await prisma.$transaction(async (tx) => {
    await tx.payment.update({
      where: { id: reconciliationCase.paymentId },
      data: { status: "REFUNDED" },
    });
    await tx.order.update({
      where: { id: reconciliationCase.orderId },
      data: { status: "REFUNDED" },
    });
    const saved = await tx.paymentReconciliationCase.update({
      where: { id: caseId },
      data: { status: "REFUNDED", resolvedAt: new Date(), resolutionNote: "Remboursement confirmé par l'API Wave." },
    });
    await tx.auditLog.create({
      data: {
        actorId: access.user.id,
        action: "WAVE_REFUND_CONFIRMED",
        entityType: "PaymentReconciliationCase",
        entityId: caseId,
        metadata: {
          orderReference: reconciliationCase.order.reference,
          providerReference: reconciliationCase.payment.providerReference,
          amount: reconciliationCase.amount,
          currency: reconciliationCase.currency,
        },
      },
    });
    return saved;
  });
  return NextResponse.json({ case: updated, refunded: true });
}
